package controller

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"math/big"
	noise "math/rand/v2"
	"os"
	"regexp"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/google/uuid"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gomediumitalic"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

const phoneCaptchaTTL = 2 * time.Minute

var (
	phoneCaptchaCode = regexp.MustCompile(`^[0-9]{5}$`)
	phoneCaptchaFont = sync.OnceValues(func() (*opentype.Font, error) {
		return opentype.Parse(gomediumitalic.TTF)
	})
	takePhoneCaptcha = redis.NewScript(`
		local digest = redis.call('GET', KEYS[1])
		if digest then redis.call('DEL', KEYS[1]) end
		return digest
	`)
)

func phoneCaptchaDigest(id, code string) string {
	return common.GenerateHMACWithKey([]byte(os.Getenv("EXAI_PHONE_BINDING_KEY")), "exai-phone-captcha:"+id+":"+code)
}

func GetPhoneSMSCaptcha(c *gin.Context) {
	if !service.PhoneSMSEnabled() {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	number, err := rand.Int(rand.Reader, big.NewInt(100_000))
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	code := fmt.Sprintf("%05d", number.Int64())
	picture, err := renderPhoneCaptcha(code)
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	id, err := uuid.NewRandom()
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	key := "exai:phone-captcha:" + id.String()
	if err := common.RDB.Set(c.Request.Context(), key, phoneCaptchaDigest(id.String(), code), phoneCaptchaTTL).Err(); err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	common.ApiSuccess(c, gin.H{"id": id.String(), "image": picture})
}

// RequirePhoneSMSCaptcha gates send and resend before the SMS provider can be called.
func RequirePhoneSMSCaptcha(c *gin.Context) {
	const invalid = "Image verification code is incorrect or expired. Try a new image."
	if !service.PhoneSMSEnabled() {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		c.Abort()
		return
	}
	rawID, code := c.GetHeader("X-Phone-Captcha-Id"), c.GetHeader("X-Phone-Captcha-Code")
	id, err := uuid.Parse(rawID)
	if err != nil || rawID != id.String() || !phoneCaptchaCode.MatchString(code) {
		common.ApiErrorT(c, invalid)
		c.Abort()
		return
	}
	digest, err := takePhoneCaptcha.Run(c.Request.Context(), common.RDB, []string{"exai:phone-captcha:" + rawID}).Text()
	if err != nil && !errors.Is(err, redis.Nil) {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		c.Abort()
		return
	}
	if !hmac.Equal([]byte(digest), []byte(phoneCaptchaDigest(rawID, code))) {
		common.ApiErrorT(c, invalid)
		c.Abort()
		return
	}
	c.Next()
}

func renderPhoneCaptcha(code string) (string, error) {
	parsed, err := phoneCaptchaFont()
	if err != nil {
		return "", err
	}
	face, err := opentype.NewFace(parsed, &opentype.FaceOptions{Size: 28, DPI: 72})
	if err != nil {
		return "", err
	}
	defer face.Close()

	picture := image.NewRGBA(image.Rect(0, 0, 132, 48))
	draw.Draw(picture, picture.Bounds(), image.NewUniform(color.RGBA{246, 245, 243, 255}), image.Point{}, draw.Src)
	for range 180 {
		picture.Set(noise.IntN(132), noise.IntN(48), color.RGBA{152, 163, 175, 255})
	}
	for i, digit := range code {
		drawer := font.Drawer{
			Dst: picture, Face: face,
			Src: image.NewUniform(color.RGBA{25, 39, uint8(55 + noise.IntN(65)), 255}),
			Dot: fixed.P(12+i*22+noise.IntN(5), 29+noise.IntN(11)),
		}
		drawer.DrawString(string(digit))
	}
	for range 2 {
		offset, phase := 16+noise.IntN(16), noise.Float64()*2*math.Pi
		for x := range 132 {
			y := offset + int(6*math.Sin(float64(x)/12+phase))
			picture.Set(x, y, color.RGBA{105, 124, 144, 255})
		}
	}
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, picture); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(buffer.Bytes()), nil
}
