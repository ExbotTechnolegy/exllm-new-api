package controller

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"os"
	"regexp"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/dchest/captcha"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/google/uuid"
)

const phoneCaptchaTTL = 2 * time.Minute

var (
	phoneCaptchaCode = regexp.MustCompile(`^[0-9]{5}$`)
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
	id, err := uuid.NewRandom()
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	digits := make([]byte, len(code))
	for i := range digits {
		digits[i] = code[i] - '0'
	}
	var picture bytes.Buffer
	if _, err := captcha.NewImage(id.String(), digits, 132, 48).WriteTo(&picture); err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	key := "exai:phone-captcha:" + id.String()
	if err := common.RDB.Set(c.Request.Context(), key, phoneCaptchaDigest(id.String(), code), phoneCaptchaTTL).Err(); err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	common.ApiSuccess(c, gin.H{"id": id.String(), "image": picture.Bytes()})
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
