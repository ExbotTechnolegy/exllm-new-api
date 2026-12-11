package controller

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	_ "golang.org/x/image/webp"
)

const (
	imageStudioTimeout     = 2 * time.Minute
	imageStudioMaxImage    = 16 << 20
	imageStudioMaxBase64   = (imageStudioMaxImage + 2) / 3 * 4
	imageStudioMaxRequest  = imageStudioMaxBase64 + (128 << 10)
	imageStudioMaxResponse = 24 << 20
)

var imageStudioModels = map[string][]string{
	"gpt-image-2":            {"chatgpt-image", "chatgpt-image-adobe"},
	"gpt-image-2.5-flare":    {"chatgpt-image", "chatgpt-image-adobe"},
	"gpt-image-2.5-sunburst": {"chatgpt-image", "chatgpt-image-adobe"},
	"gpt-image-2.6-flare":    {"chatgpt-image"},
	"gpt-image-2.6-sunburst": {"chatgpt-image"},
	"gemini-3.1-flash-image": {"gemini-image"},
	"gemini-3-pro-image":     {"gemini-image"},
	"gemini-nano-banana-2.1": {"gemini-image"},
}

type imageStudioOption struct {
	Model       string   `json:"model"`
	Group       string   `json:"group"`
	Label       string   `json:"group_label"`
	Quota       int      `json:"quota"`
	Free        bool     `json:"free"`
	Resolutions []string `json:"resolutions"`
}

func imageStudioResolutions(group string) []string {
	if group == "gemini-image" {
		return []string{"1K", "2K", "4K"}
	}
	return []string{"1K"}
}

func imageStudioOptions(userGroup string) []imageStudioOption {
	groups := service.GetUserUsableGroups(userGroup)
	options := make([]imageStudioOption, 0)
	for _, price := range model.GetPricing() {
		allowed := imageStudioModels[price.ModelName]
		if len(allowed) == 0 || price.QuotaType != 1 || price.BillingExpr != "" || price.BillingMode != "" {
			continue
		}
		for _, group := range allowed {
			label, permitted := groups[group]
			endpoint := constant.EndpointTypeImageGeneration
			if group == "gemini-image" {
				endpoint = constant.EndpointTypeGemini
			}
			if !permitted || !slices.Contains(price.EnableGroup, group) || !slices.Contains(price.SupportedEndpointTypes, endpoint) {
				continue
			}
			quota, err := common.QuotaFromFloatStrict(price.ModelPrice * common.QuotaPerUnit * service.GetUserGroupRatio(userGroup, group))
			if err != nil || quota <= 0 {
				continue
			}
			free := (price.ModelName == "gpt-image-2" && group == "chatgpt-image") ||
				(price.ModelName == "gemini-3.1-flash-image" && group == "gemini-image")
			options = append(options, imageStudioOption{price.ModelName, group, label, quota, free, imageStudioResolutions(group)})
		}
	}
	slices.SortFunc(options, func(a, b imageStudioOption) int {
		if a.Free != b.Free {
			if a.Free {
				return -1
			}
			return 1
		}
		if a.Model == b.Model {
			return strings.Compare(a.Group, b.Group)
		}
		return strings.Compare(b.Model, a.Model)
	})
	return options
}

func imageStudioError(c *gin.Context, status int, message string) {
	common.ApiErrorStatus(c, status, common.NewMessage(message))
	c.Abort()
}

func GetImageStudio(c *gin.Context) {
	identity, ok := middleware.GetAuthIdentity(c)
	if !ok || c.GetBool("use_access_token") {
		imageStudioError(c, http.StatusForbidden, "A dashboard login session is required")
		return
	}
	now := time.Now()
	remaining, err := model.ImageStudioRemaining(c.Request.Context(), identity.UserID, now)
	if err != nil {
		imageStudioError(c, http.StatusServiceUnavailable, "Image generation is temporarily unavailable")
		return
	}
	common.ApiSuccess(c, gin.H{
		"models": imageStudioOptions(c.GetString("group")), "remaining": remaining,
		"daily_limit":    model.ImageStudioFreeDailyLimit,
		"balance":        common.GetContextKeyInt(c, constant.ContextKeyUserQuota),
		"quota_per_unit": common.QuotaPerUnit,
	})
}

func GetImageStudioLogs(c *gin.Context) {
	identity, ok := middleware.GetAuthIdentity(c)
	if !ok || c.GetBool("use_access_token") {
		imageStudioError(c, http.StatusForbidden, "A dashboard login session is required")
		return
	}
	page := common.GetPageQuery(c)
	if page.GetPage() < 1 || page.GetPage() > 10000 || page.GetPageSize() < 1 {
		imageStudioError(c, http.StatusBadRequest, "Invalid page")
		return
	}
	if err := model.ListImageStudioLogs(c.Request.Context(), identity.UserID, time.Now(), strings.TrimSpace(c.Query("task_id")), page); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, page)
}

type imageStudioRequest struct {
	ID         string                `json:"request_id"`
	Model      string                `json:"model"`
	Group      string                `json:"group"`
	Prompt     string                `json:"prompt"`
	Mode       string                `json:"mode"`
	Resolution string                `json:"resolution"`
	Quote      int                   `json:"confirmed_quota"`
	Reference  *imageStudioReference `json:"reference_image"`
}

type imageStudioReference struct {
	MIMEType string `json:"mime_type"`
	Data     string `json:"data"`
}

func (r imageStudioRequest) relayPayload() (path, contentType string, body []byte, err error) {
	if r.Resolution == "" {
		r.Resolution = "1K"
	}
	if !slices.Contains(imageStudioResolutions(r.Group), r.Resolution) {
		return "", "", nil, errors.New("unsupported image resolution")
	}
	var reference []byte
	if r.Reference != nil {
		if len(r.Reference.Data) > imageStudioMaxBase64 || strings.ContainsAny(r.Reference.Data, "\r\n") {
			return "", "", nil, errors.New("invalid reference image encoding")
		}
		reference, err = base64.StdEncoding.DecodeString(r.Reference.Data)
		if err != nil {
			return "", "", nil, err
		}
		referenceMIME, err := validateStudioImage(reference)
		if err != nil || referenceMIME != r.Reference.MIMEType {
			return "", "", nil, errors.New("invalid reference image")
		}
	}
	if r.Group == "gemini-image" {
		count := 1
		parts := []dto.GeminiPart{{Text: r.Prompt}}
		if r.Reference != nil {
			parts = append(parts, dto.GeminiPart{InlineData: &dto.GeminiInlineData{
				MimeType: r.Reference.MIMEType, Data: r.Reference.Data,
			}})
		}
		imageConfig, err := common.Marshal(gin.H{"imageSize": r.Resolution})
		if err != nil {
			return "", "", nil, err
		}
		body, err := common.Marshal(dto.GeminiChatRequest{
			Contents:         []dto.GeminiChatContent{{Role: "user", Parts: parts}},
			GenerationConfig: dto.GeminiChatGenerationConfig{CandidateCount: &count, ResponseModalities: []string{"IMAGE"}, ImageConfig: imageConfig},
		})
		return "/v1beta/models/" + r.Model + ":generateContent", "application/json", body, err
	}
	if r.Reference == nil {
		body, err := common.Marshal(gin.H{"model": r.Model, "prompt": r.Prompt, "n": 1, "size": "1024x1024"})
		return "/v1/images/generations", "application/json", body, err
	}

	var form bytes.Buffer
	writer := multipart.NewWriter(&form)
	for _, field := range []struct{ name, value string }{{"model", r.Model}, {"prompt", r.Prompt}, {"n", "1"}, {"size", "1024x1024"}} {
		if err := writer.WriteField(field.name, field.value); err != nil {
			return "", "", nil, err
		}
	}
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", mime.FormatMediaType("form-data", map[string]string{
		"name": "image", "filename": "reference." + strings.TrimPrefix(r.Reference.MIMEType, "image/"),
	}))
	header.Set("Content-Type", r.Reference.MIMEType)
	part, err := writer.CreatePart(header)
	if err != nil {
		return "", "", nil, err
	}
	if _, err := part.Write(reference); err != nil {
		return "", "", nil, err
	}
	if err := writer.Close(); err != nil {
		return "", "", nil, err
	}
	return "/v1/images/edits", writer.FormDataContentType(), form.Bytes(), nil
}

// PrepareImageStudio invokes the normal distributor and relay with a
// server-built body. Nothing in the browser request can opt into relay billing
// modes or select an upstream directly.
func PrepareImageStudio(c *gin.Context) {
	identity, ok := middleware.GetAuthIdentity(c)
	if !ok || c.GetBool("use_access_token") {
		imageStudioError(c, http.StatusForbidden, "A dashboard login session is required")
		return
	}
	var request imageStudioRequest
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, imageStudioMaxRequest), &request); err != nil {
		imageStudioError(c, http.StatusBadRequest, "Invalid image generation request")
		return
	}
	id, err := uuid.Parse(request.ID)
	request.Prompt = strings.TrimSpace(request.Prompt)
	if err != nil || id.Version() != 4 || id.String() != request.ID || request.Prompt == "" || len(request.Prompt) > 16000 {
		imageStudioError(c, http.StatusBadRequest, "Invalid image generation request")
		return
	}
	options := imageStudioOptions(c.GetString("group"))
	index := slices.IndexFunc(options, func(option imageStudioOption) bool {
		return option.Model == request.Model && option.Group == request.Group
	})
	if index < 0 {
		imageStudioError(c, http.StatusForbidden, "This image model is unavailable")
		return
	}
	option := options[index]
	free := request.Mode == "free"
	if (free && (!option.Free || request.Quote != 0)) ||
		(!free && (request.Mode != "paid" || request.Quote != option.Quota)) {
		imageStudioError(c, http.StatusConflict, "Review the current price before generating")
		return
	}
	path, contentType, body, err := request.relayPayload()
	if err != nil {
		imageStudioError(c, http.StatusBadRequest, "Invalid image generation request")
		return
	}

	now := time.Now()
	attempt := model.ImageStudioAttempt{
		UserID: identity.UserID, ID: request.ID, Start: now, Free: free,
		ModelName: option.Model, Quote: request.Quote,
	}
	requestContext, cancel := context.WithTimeout(c.Request.Context(), imageStudioTimeout)
	defer cancel()
	reserved, err := attempt.Reserve(requestContext)
	if err != nil {
		imageStudioError(c, http.StatusServiceUnavailable, "Image generation is temporarily unavailable")
		return
	}
	switch reserved {
	case model.ImageStudioDuplicate:
		imageStudioError(c, http.StatusConflict, "This image request was already submitted")
		return
	case model.ImageStudioFreeExhausted:
		imageStudioError(c, http.StatusConflict, "No free generations left today")
		return
	}
	finish := func(success bool) (bool, error) {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(requestContext), 5*time.Second)
		defer cancel()
		return attempt.Finish(ctx, success, time.Now())
	}
	completed := false
	defer func() {
		if !completed {
			_, _ = finish(false)
		}
	}()

	c.Set("token_name", "image-studio")
	common.SetContextKey(c, constant.ContextKeyTokenGroup, request.Group)
	common.SetContextKey(c, constant.ContextKeyUsingGroup, request.Group)
	ctx := relaycommon.WithImageStudioCharge(requestContext, relaycommon.ImageStudioCharge{
		Free: free, MaxQuota: request.Quote,
	})
	original := c.Request
	common.CleanupBodyStorage(c)
	c.Set(common.KeyRequestBody, nil)
	c.Request = original.Clone(ctx)
	c.Request.URL.Path, c.Request.URL.RawPath, c.Request.URL.RawQuery = path, "", ""
	c.Request.RequestURI = path
	c.Request.Header = http.Header{"Content-Type": {contentType}}
	c.Request.Body = io.NopCloser(bytes.NewReader(body))
	c.Request.ContentLength = int64(len(body))
	orgWriter := c.Writer
	capture := &imageStudioWriter{ResponseWriter: orgWriter, headers: make(http.Header), status: http.StatusOK}
	c.Writer = capture
	defer func() {
		if form := c.Request.MultipartForm; form != nil {
			_ = form.RemoveAll()
		}
		c.Writer = orgWriter
		c.Request = original
	}()
	c.Next()
	c.Writer = orgWriter
	if capture.status >= 400 || capture.overflow || ctx.Err() != nil {
		status := capture.status
		message := "Image generation failed. Try again."
		switch status {
		case http.StatusForbidden, http.StatusPaymentRequired:
			message = "Image generation was declined. Check your balance and model access."
		case http.StatusConflict:
			message = "Review the current price before generating"
		case http.StatusTooManyRequests:
			message = "Too many requests. Please try again later."
		case http.StatusOK:
			status = http.StatusBadGateway
		}
		imageStudioError(c, status, message)
		return
	}
	data, mime, err := studioImage(ctx, capture.body.Bytes(), request.Group == "gemini-image")
	if err != nil || ctx.Err() != nil {
		imageStudioError(c, http.StatusBadGateway, "No usable image was returned")
		return
	}
	if saved, err := finish(true); err != nil || !saved {
		imageStudioError(c, http.StatusServiceUnavailable, "Image generation is temporarily unavailable")
		return
	}
	completed = true
	c.Data(http.StatusOK, mime, data)
}

func RelayImageStudio(c *gin.Context) {
	if strings.HasPrefix(c.Request.URL.Path, "/v1beta/") {
		Relay(c, types.RelayFormatGemini)
		return
	}
	Relay(c, types.RelayFormatOpenAIImage)
}

type imageStudioWriter struct {
	gin.ResponseWriter
	body     bytes.Buffer
	headers  http.Header
	status   int
	written  bool
	overflow bool
}

func (w *imageStudioWriter) Header() http.Header { return w.headers }
func (w *imageStudioWriter) WriteHeader(status int) {
	if !w.written {
		w.status = status
	}
}
func (w *imageStudioWriter) WriteHeaderNow()                   { w.written = true }
func (w *imageStudioWriter) Written() bool                     { return w.written }
func (w *imageStudioWriter) Status() int                       { return w.status }
func (w *imageStudioWriter) Size() int                         { return w.body.Len() }
func (w *imageStudioWriter) Flush()                            { w.WriteHeaderNow() }
func (w *imageStudioWriter) WriteString(s string) (int, error) { return w.Write([]byte(s)) }
func (w *imageStudioWriter) Write(p []byte) (int, error) {
	w.WriteHeaderNow()
	if w.overflow || len(p) > imageStudioMaxResponse-w.body.Len() {
		w.overflow = true
		return 0, errors.New("image response exceeds the preview limit")
	}
	return w.body.Write(p)
}

// Keep previews private and in memory. A provider's JSON, text, or refusal
// does not count as an image. URL results must use the protected fetch client.
func studioImage(ctx context.Context, payload []byte, gemini bool) ([]byte, string, error) {
	var encoded, imageURL string
	if gemini {
		var response dto.GeminiChatResponse
		if err := common.Unmarshal(payload, &response); err != nil {
			return nil, "", err
		}
		for _, candidate := range response.Candidates {
			for _, part := range candidate.Content.Parts {
				if part.InlineData != nil && strings.HasPrefix(part.InlineData.MimeType, "image/") {
					encoded = part.InlineData.Data
					break
				}
			}
			if encoded != "" {
				break
			}
		}
	} else {
		var response dto.ImageResponse
		if err := common.Unmarshal(payload, &response); err != nil {
			return nil, "", err
		}
		if len(response.Data) != 0 {
			encoded, imageURL = response.Data[0].B64Json, response.Data[0].Url
		}
	}
	var data []byte
	var err error
	if encoded != "" {
		if len(encoded) > base64.StdEncoding.EncodedLen(imageStudioMaxImage) {
			return nil, "", errors.New("image exceeds preview size")
		}
		data, err = base64.StdEncoding.DecodeString(encoded)
	} else if imageURL != "" {
		data, err = fetchImageStudioURL(ctx, imageURL)
	}
	if err != nil {
		return nil, "", errors.New("missing or invalid image")
	}
	mime, err := validateStudioImage(data)
	return data, mime, err
}

func validateStudioImage(data []byte) (string, error) {
	if len(data) == 0 || len(data) > imageStudioMaxImage {
		return "", errors.New("missing or invalid image")
	}
	config, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width <= 0 || config.Height <= 0 || config.Width > 4096 || config.Height > 4096 ||
		!slices.Contains([]string{"png", "jpeg", "webp"}, format) {
		return "", errors.New("unsupported image")
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		return "", err
	}
	return "image/" + format, nil
}

func fetchImageStudioURL(ctx context.Context, location string) ([]byte, error) {
	target, err := url.Parse(location)
	setting := system_setting.GetFetchSetting()
	if err != nil || target.Scheme != "https" || target.User != nil || !setting.EnableSSRFProtection || setting.AllowPrivateIp {
		return nil, errors.New("unsafe image URL")
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return nil, err
	}
	response, err := service.GetSSRFProtectedHTTPClient().Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, errors.New("image download failed")
	}
	return io.ReadAll(io.LimitReader(response.Body, imageStudioMaxImage+1))
}
