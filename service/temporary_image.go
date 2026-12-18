package service

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gabriel-vasile/mimetype"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

const temporaryMediaTTL = time.Hour
const temporaryMediaPath = "/v1/temporary-media/"

type temporaryMedia struct {
	data    []byte
	expires time.Time
}

var temporaryMediaCache = struct {
	sync.Mutex
	items map[string]temporaryMedia
	bytes int
}{items: make(map[string]temporaryMedia)}

// StoreTemporaryImage returns an unguessable, expiring URL for a video provider.
func StoreTemporaryImage(ctx context.Context, encoded string) (string, error) {
	if strings.HasPrefix(encoded, "data:") {
		_, encoded, _ = strings.Cut(encoded, ";base64,")
	}
	if len(encoded) > 40<<20 {
		return "", errors.New("temporary image exceeds size limit")
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(data) >= 30<<20 || !strings.HasPrefix(mediaType(data), "image/") {
		return "", errors.New("invalid temporary image")
	}
	return storeTemporaryMedia(ctx, data)
}

func mediaType(data []byte) string {
	mime := mimetype.Detect(data).String()
	switch mime {
	case "image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/tiff", "image/heif", "image/heic",
		"video/mp4", "video/quicktime", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/aac", "audio/x-flac", "audio/flac", "audio/ogg":
		return mime
	}
	return ""
}

func storeTemporaryMedia(ctx context.Context, data []byte) (string, error) {
	base := strings.TrimSpace(system_setting.TaskPublicAddress)
	if base == "" {
		base = strings.TrimSpace(system_setting.ServerAddress)
	}
	if err := ValidateTaskArtifactBaseURL(base); err != nil {
		return "", err
	}
	id := rand.Text()
	if common.RedisEnabled && common.RDB != nil {
		if err := common.RDB.Set(ctx, "temporary-media:"+id, data, temporaryMediaTTL).Err(); err != nil {
			return "", err
		}
	} else {
		temporaryMediaCache.Lock()
		defer temporaryMediaCache.Unlock()
		if temporaryMediaCache.bytes+len(data) > 256<<20 || len(temporaryMediaCache.items) >= 4096 {
			return "", errors.New("temporary media cache full")
		}
		temporaryMediaCache.items[id] = temporaryMedia{data, time.Now().Add(temporaryMediaTTL)}
		temporaryMediaCache.bytes += len(data)
		time.AfterFunc(temporaryMediaTTL, func() {
			temporaryMediaCache.Lock()
			defer temporaryMediaCache.Unlock()
			temporaryMediaCache.bytes -= len(temporaryMediaCache.items[id].data)
			delete(temporaryMediaCache.items, id)
		})
	}
	return strings.TrimRight(base, "/") + temporaryMediaPath + id, nil
}

// UploadTemporaryMedia receives one file. Clients can reuse the URL across video tasks.
func UploadTemporaryMedia(c *gin.Context) {
	if c.ContentType() != "multipart/form-data" {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "expected multipart/form-data"})
		return
	}
	form, err := common.ParseMultipartFormReusable(c)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid multipart body or request too large"})
		return
	}
	defer form.RemoveAll()
	if len(form.File) != 1 || len(form.File["file"]) != 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "provide exactly one file in the file field"})
		return
	}
	header := form.File["file"][0]
	limit := constant.MaxFileDownloadMB
	if limit <= 0 {
		limit = 64
	}
	if header.Size > int64(limit)<<20 {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "file exceeds upload size limit"})
		return
	}
	f, err := header.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "cannot open upload"})
		return
	}
	defer f.Close()
	data, err := io.ReadAll(f)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "cannot read upload"})
		return
	}
	mime := mediaType(data)
	if mime == "" {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "unsupported image, audio or video format"})
		return
	}
	if strings.HasPrefix(mime, "image/") && len(data) >= 30<<20 {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "image must be smaller than 30 MB"})
		return
	}
	expires := time.Now().Add(temporaryMediaTTL).Unix()
	link, err := storeTemporaryMedia(c.Request.Context(), data)
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "temporary media storage unavailable"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"url": link, "mime_type": mime, "bytes": len(data), "expires_at": expires})
}

func ServeTemporaryMedia(c *gin.Context) {
	id := c.Param("id")
	var data []byte
	if common.RedisEnabled && common.RDB != nil {
		data, _ = common.RDB.Get(c.Request.Context(), "temporary-media:"+id).Bytes()
	} else {
		temporaryMediaCache.Lock()
		item := temporaryMediaCache.items[id]
		if time.Now().Before(item.expires) {
			data = item.data
		}
		temporaryMediaCache.Unlock()
	}
	c.Header("Cache-Control", "private, no-store")
	if len(data) == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Type", mediaType(data))
	http.ServeContent(c.Writer, c.Request, "", time.Time{}, bytes.NewReader(data))
}

// WithTemporaryImageURLs keeps the original image available if caching fails.
func WithTemporaryImageURLs(c *gin.Context, body []byte) []byte {
	if c.GetHeader("X-Temporary-Image-URL") != "1" {
		return body
	}
	add := func(path string, encoded gjson.Result) {
		if encoded.Str == "" {
			return
		}
		link, err := StoreTemporaryImage(c.Request.Context(), encoded.Str)
		if err != nil {
			return
		}
		if updated, err := sjson.SetBytes(body, path, link); err == nil {
			body = updated
		}
	}
	gjson.GetBytes(body, "data").ForEach(func(index, item gjson.Result) bool {
		if !item.IsObject() {
			return true
		}
		if item.Get("url").Str == "" {
			add("data."+index.String()+".url", item.Get("b64_json"))
		}
		return true
	})
	gjson.GetBytes(body, "candidates").ForEach(func(i, candidate gjson.Result) bool {
		candidate.Get("content.parts").ForEach(func(j, part gjson.Result) bool {
			add("candidates."+i.String()+".content.parts."+j.String()+".temporary_url", part.Get("inlineData.data"))
			return true
		})
		return true
	})
	return body
}
