package router

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestImageStudioSharesDailyAttempts(t *testing.T) {
	for _, engine := range []struct {
		name, env string
		open      func(string) gorm.Dialector
	}{
		{"sqlite", "", sqlite.Open},
		{"postgres", "EXAI_STUDIO_TEST_POSTGRES_DSN", postgres.Open},
		{"mysql", "EXAI_STUDIO_TEST_MYSQL_DSN", mysql.Open},
	} {
		t.Run(engine.name, func(t *testing.T) {
			dsn := ":memory:"
			if engine.env != "" {
				dsn = os.Getenv(engine.env)
				if dsn == "" {
					t.Skip("isolated database is not configured")
				}
			}
			db, err := gorm.Open(engine.open(dsn), &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			t.Cleanup(func() { _ = sqlDB.Close() })
			if engine.name == "sqlite" {
				sqlDB.SetMaxOpenConns(1)
			}
			previousDB := model.DB
			model.DB = db
			t.Cleanup(func() { model.DB = previousDB })
			require.NoError(t, db.AutoMigrate(&model.User{}, &model.ImageStudioAttempt{}))
			require.NoError(t, db.AutoMigrate(&model.ImageStudioAttempt{}))
			user := model.User{Username: "studio_" + uuid.NewString()[:8], AffCode: uuid.NewString()[:8]}
			require.NoError(t, db.Create(&user).Error)
			verifyImageStudioAttempts(t, user.Id)
		})
	}
}

func verifyImageStudioAttempts(t *testing.T, userID int) {
	t.Helper()
	ctx := context.Background()
	start := time.Date(2026, 12, 4, 15, 59, 0, 0, time.UTC)
	var reserved atomic.Int32
	var group sync.WaitGroup
	attempts := make([]model.ImageStudioAttempt, 9)
	for i := range attempts {
		attempts[i] = model.ImageStudioAttempt{UserID: userID, ID: uuid.NewString(), Start: start, Free: true}
		group.Go(func() {
			reservation, err := attempts[i].Reserve(ctx)
			if err != nil {
				t.Errorf("reserve: %v", err)
				return
			}
			if reservation == model.ImageStudioReserved {
				reserved.Add(1)
			}
		})
	}
	group.Wait()
	require.EqualValues(t, 5, reserved.Load())
	remaining, err := model.ImageStudioRemaining(ctx, userID, start)
	require.NoError(t, err)
	require.Zero(t, remaining)
	for _, attempt := range attempts {
		_, err = attempt.Finish(ctx, false, start)
		require.NoError(t, err)
	}
	remaining, err = model.ImageStudioRemaining(ctx, userID, start)
	require.NoError(t, err)
	require.Equal(t, 5, remaining)

	attempt := model.ImageStudioAttempt{UserID: userID, ID: uuid.NewString(), Start: start, Free: true}
	reservation, err := attempt.Reserve(ctx)
	require.NoError(t, err)
	require.Equal(t, model.ImageStudioReserved, reservation)
	nextDay := start.Add(65 * time.Second)
	duplicate := model.ImageStudioAttempt{UserID: userID, ID: attempt.ID, Start: nextDay, Free: true}
	reservation, err = duplicate.Reserve(ctx)
	require.NoError(t, err)
	require.Equal(t, model.ImageStudioDuplicate, reservation)
	finished, err := attempt.Finish(ctx, true, nextDay)
	require.NoError(t, err)
	require.True(t, finished)
	logPage := common.PageInfo{Page: 1, PageSize: 1}
	require.NoError(t, model.ListImageStudioLogs(ctx, userID, start.AddDate(0, 0, 6), attempt.ID, &logPage))
	require.Equal(t, 1, logPage.Total)
	require.NoError(t, model.ListImageStudioLogs(ctx, userID, start.AddDate(0, 0, 7), attempt.ID, &logPage))
	require.Zero(t, logPage.Total)
	remaining, err = model.ImageStudioRemaining(ctx, userID, nextDay)
	require.NoError(t, err)
	require.Equal(t, 5, remaining)
	remaining, err = model.ImageStudioRemaining(ctx, userID, start)
	require.NoError(t, err)
	require.Equal(t, 4, remaining)

	timeout := model.ImageStudioAttempt{UserID: userID, ID: uuid.NewString(), Start: nextDay, Free: true}
	reservation, err = timeout.Reserve(ctx)
	require.NoError(t, err)
	require.Equal(t, model.ImageStudioReserved, reservation)
	remaining, err = model.ImageStudioRemaining(ctx, userID, nextDay.Add(3*time.Minute))
	require.NoError(t, err)
	require.Equal(t, 5, remaining)
	finished, err = timeout.Finish(ctx, true, nextDay.Add(3*time.Minute))
	require.NoError(t, err)
	require.False(t, finished)
}

func TestImageStudioRelaysWithConsentAndQuota(t *testing.T) {
	require.NoError(t, i18n.Init())
	setupRelayRouterTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.UserSession{}, &model.Channel{}, &model.Model{}, &model.Vendor{}, &model.Log{}, &model.UserSubscription{}, &model.ImageStudioAttempt{}))
	baseGroups, baseRatios, basePrices := setting.UserUsableGroups2JSONString(), ratio_setting.GroupRatio2JSONString(), ratio_setting.ModelPrice2JSONString()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"chatgpt-image":"ChatGPT Image","gemini-image":"Gemini"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"chatgpt-image":0.2,"gemini-image":0.2}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"gpt-image-2":0.7,"gemini-3.1-flash-lite-image":1.54,"gemini-3.1-flash-image":1.75,"gemini-3-pro-image":2.45,"gemini-nano-banana-2.1":3}`))
	t.Cleanup(func() {
		_ = setting.UpdateUserUsableGroupsByJSONString(baseGroups)
		_ = ratio_setting.UpdateGroupRatioByJSONString(baseRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(basePrices)
		model.InvalidatePricingCache()
	})
	service.InitHttpClient()
	image := image.NewRGBA(image.Rect(0, 0, 2, 2))
	image.Set(0, 0, color.White)
	var pngBytes bytes.Buffer
	require.NoError(t, png.Encode(&pngBytes, image))
	encoded := base64.StdEncoding.EncodeToString(pngBytes.Bytes())
	var openaiCalls, openaiEdits, geminiCalls, geminiEdits atomic.Int32
	var invalidImage atomic.Bool
	var failEdit atomic.Bool
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/images/generations":
			openaiCalls.Add(1)
			var body struct {
				Model string
				N     int
				Size  string
			}
			if err := common.DecodeJson(r.Body, &body); err != nil || body.N != 1 || body.Size != "1024x1024" || body.Model != "gpt-image-2" || r.Header.Get("Authorization") != "Bearer mock-openai" {
				t.Errorf("incorrect OpenAI image request")
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if invalidImage.Load() {
				_, _ = w.Write([]byte(`{"data":[{"b64_json":"YWJj"}]}`))
				return
			}
			_, _ = fmt.Fprintf(w, `{"data":[{"b64_json":%q}]}`, encoded)
		case "/v1/images/edits":
			openaiEdits.Add(1)
			if err := r.ParseMultipartForm(1 << 20); err != nil {
				t.Errorf("cannot parse upstream image edit: %v", err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			defer r.MultipartForm.RemoveAll()
			file, header, err := r.FormFile("image")
			if err != nil {
				t.Errorf("missing upstream reference image: %v", err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			defer file.Close()
			data, err := io.ReadAll(file)
			if err != nil || !bytes.Equal(data, pngBytes.Bytes()) ||
				header.Header.Get("Content-Type") != "image/png" || len(r.MultipartForm.File["image"]) != 1 ||
				r.FormValue("model") != "gpt-image-2" || r.FormValue("prompt") != "mock picture" ||
				r.FormValue("n") != "1" || r.FormValue("size") != "1024x1024" || r.Header.Get("Authorization") != "Bearer mock-openai" {
				t.Error("incorrect OpenAI image edit request")
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if failEdit.Load() {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"error":{"message":"mock edit refused","type":"invalid_request_error"}}`))
				return
			}
			_, _ = fmt.Fprintf(w, `{"data":[{"b64_json":%q}]}`, encoded)
		case "/v1beta/models/gemini-3.1-flash-image:generateContent":
			geminiCalls.Add(1)
			var body struct {
				Contents []struct {
					Parts []struct {
						Text       string
						InlineData *struct {
							MIMEType string `json:"mimeType"`
							Data     string
						}
					}
				}
				GenerationConfig struct {
					CandidateCount     int
					ResponseModalities []string
					ImageConfig        struct{ ImageSize string }
				}
			}
			if err := common.DecodeJson(r.Body, &body); err != nil ||
				body.GenerationConfig.CandidateCount != 1 || len(body.GenerationConfig.ResponseModalities) != 1 ||
				body.GenerationConfig.ResponseModalities[0] != "IMAGE" || r.Header.Get("x-goog-api-key") != "mock-gemini" {
				t.Errorf("incorrect Gemini image request")
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if len(body.Contents) != 1 || len(body.Contents[0].Parts) == 0 || body.Contents[0].Parts[0].Text != "mock picture" {
				t.Error("incorrect Gemini image prompt")
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			wantSize := "1K"
			if len(body.Contents[0].Parts) > 1 {
				wantSize = "2K"
			}
			if body.GenerationConfig.ImageConfig.ImageSize != wantSize {
				t.Errorf("Gemini image size = %q, want %q", body.GenerationConfig.ImageConfig.ImageSize, wantSize)
			}
			if parts := body.Contents[0].Parts; len(parts) > 1 {
				if len(parts) != 2 || parts[1].InlineData == nil ||
					parts[1].InlineData.MIMEType != "image/png" || parts[1].InlineData.Data != encoded {
					t.Error("incorrect Gemini reference image")
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				geminiEdits.Add(1)
			}
			_, _ = fmt.Fprintf(w, `{"candidates":[{"content":{"role":"model","parts":[{"inlineData":{"mimeType":"image/png","data":%q}}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":16,"totalTokenCount":21}}`, encoded)
		default:
			t.Errorf("unexpected upstream route: %s", r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer upstream.Close()
	for _, channel := range []model.Channel{
		{Type: constant.ChannelTypeOpenAI, Name: "mock-openai", Key: "mock-openai", BaseURL: &upstream.URL, Models: "gpt-image-2", Group: "chatgpt-image", Status: common.ChannelStatusEnabled},
		{Type: constant.ChannelTypeGemini, Name: "mock-gemini", Key: "mock-gemini", BaseURL: &upstream.URL, Models: "gemini-3.1-flash-lite-image,gemini-3.1-flash-image,gemini-3-pro-image,gemini-nano-banana-2.1", Group: "gemini-image", Status: common.ChannelStatusEnabled},
	} {
		require.NoError(t, channel.Insert())
	}
	model.InvalidatePricingCache()
	user := model.User{Username: "studio-test", Group: "default", Status: common.UserStatusEnabled, AuthVersion: 1, Quota: 1_000_000}
	require.NoError(t, model.DB.Create(&user).Error)
	session, err := service.CreateLoginSession(user.Id, "password", "", "")
	require.NoError(t, err)
	engine := gin.New()
	SetApiRouter(engine)
	post := func(availableToken string, id string, gemini bool, mode string, quote int, references ...gin.H) *httptest.ResponseRecorder {
		t.Helper()
		modelName, modelGroup := "gpt-image-2", "chatgpt-image"
		if gemini {
			modelName, modelGroup = "gemini-3.1-flash-image", "gemini-image"
		}
		payload := gin.H{"request_id": id, "prompt": "mock picture", "model": modelName, "group": modelGroup, "mode": mode, "confirmed_quota": quote}
		if len(references) > 0 {
			payload["reference_image"] = references[0]
		}
		if len(references) > 1 {
			payload["resolution"] = references[1]["resolution"]
		}
		body, err := common.Marshal(payload)
		require.NoError(t, err)
		req := httptest.NewRequest(http.MethodPost, "/api/image-studio/generate", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if availableToken != "" {
			req.Header.Set("Authorization", "Bearer "+availableToken)
		}
		result := httptest.NewRecorder()
		engine.ServeHTTP(result, req)
		return result
	}
	remaining := func() int {
		req := httptest.NewRequest(http.MethodGet, "/api/image-studio", nil)
		req.Header.Set("Authorization", "Bearer "+session.AccessToken)
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var result struct {
			Data struct {
				Remaining int
				Models    []struct {
					Model string
					Free  bool
				}
			}
		}
		require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &result))
		flags := make(map[string]bool, len(result.Data.Models))
		for _, option := range result.Data.Models {
			flags[option.Model] = option.Free
		}
		require.Equal(t, map[string]bool{
			"gpt-image-2": true, "gemini-3.1-flash-image": true,
			"gemini-3-pro-image": false, "gemini-nano-banana-2.1": false,
		}, flags)
		return result.Data.Remaining
	}
	expectImage := func(result *httptest.ResponseRecorder) {
		t.Helper()
		require.Equal(t, http.StatusOK, result.Code, result.Body.String())
		require.Equal(t, "image/png", result.Header().Get("Content-Type"))
		require.Contains(t, result.Header().Get("Cache-Control"), "no-store")
		require.Equal(t, pngBytes.Bytes(), result.Body.Bytes())
	}
	require.Equal(t, 5, remaining())
	require.Equal(t, http.StatusUnauthorized, post("", uuid.NewString(), false, "free", 0).Code)
	require.Equal(t, http.StatusConflict, post(session.AccessToken, uuid.NewString(), false, "paid", 0).Code)
	require.Zero(t, openaiCalls.Load())
	invalidImage.Store(true)
	require.Equal(t, http.StatusBadGateway, post(session.AccessToken, uuid.NewString(), false, "free", 0).Code)
	require.Equal(t, 5, remaining())
	invalidImage.Store(false)

	reference := gin.H{"mime_type": "image/png", "data": encoded}
	mismatched := gin.H{"mime_type": "image/jpeg", "data": encoded}
	require.Equal(t, http.StatusBadRequest, post(session.AccessToken, uuid.NewString(), false, "free", 0, mismatched).Code)
	require.Zero(t, openaiEdits.Load())
	failEdit.Store(true)
	require.Equal(t, http.StatusBadRequest, post(session.AccessToken, uuid.NewString(), false, "free", 0, reference).Code)
	require.Equal(t, 5, remaining())
	failEdit.Store(false)

	id := uuid.NewString()
	expectImage(post(session.AccessToken, id, false, "free", 0, reference))
	require.Equal(t, http.StatusConflict, post(session.AccessToken, id, false, "free", 0, reference).Code)
	require.Equal(t, http.StatusBadRequest, post(session.AccessToken, uuid.NewString(), true, "free", 0, reference, gin.H{"resolution": "8K"}).Code)
	expectImage(post(session.AccessToken, uuid.NewString(), true, "free", 0, reference, gin.H{"resolution": "2K"}))
	for range 3 {
		expectImage(post(session.AccessToken, uuid.NewString(), true, "free", 0))
	}
	require.Zero(t, remaining())
	require.Equal(t, http.StatusConflict, post(session.AccessToken, uuid.NewString(), false, "free", 0).Code)
	quota, err := model.GetUserQuota(user.Id, true)
	require.NoError(t, err)
	require.Equal(t, user.Quota, quota)

	again := uuid.NewString()
	expectImage(post(session.AccessToken, again, false, "paid", 70_000))
	require.Equal(t, http.StatusConflict, post(session.AccessToken, again, false, "paid", 70_000).Code)
	quota, err = model.GetUserQuota(user.Id, true)
	require.NoError(t, err)
	require.Equal(t, user.Quota-70_000, quota)
	require.EqualValues(t, 2, openaiCalls.Load())
	require.EqualValues(t, 2, openaiEdits.Load())
	require.EqualValues(t, 4, geminiCalls.Load())
	require.EqualValues(t, 1, geminiEdits.Load())

	otherUser := model.User{Username: "other-studio-user", AffCode: "studioB", Status: common.UserStatusEnabled, Group: "default", Role: common.RoleCommonUser, AuthVersion: 1}
	require.NoError(t, model.DB.Create(&otherUser).Error)
	otherSession, err := service.CreateLoginSession(otherUser.Id, "test", "", "")
	require.NoError(t, err)
	getLog := func(accessToken string) []model.ImageStudioLog {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/image-studio/logs?task_id="+again, nil)
		req.Header.Set("Authorization", "Bearer "+accessToken)
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, rec.Body.String(), "mock picture")
		var result struct {
			Data struct {
				Items []model.ImageStudioLog
			}
		}
		require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &result))
		return result.Data.Items
	}
	items := getLog(session.AccessToken)
	require.Len(t, items, 1)
	require.Equal(t, again, items[0].ID)
	require.Equal(t, "gpt-image-2", items[0].Model)
	require.Equal(t, "success", items[0].Status)
	require.NotNil(t, items[0].Quote)
	require.Equal(t, 70_000, *items[0].Quote)
	require.Empty(t, getLog(otherSession.AccessToken))
}
