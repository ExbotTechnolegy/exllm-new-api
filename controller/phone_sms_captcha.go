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
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/google/uuid"
	"github.com/mojocn/base64Captcha"
)

const (
	phoneCaptchaTTL          = 2 * time.Minute
	phoneCaptchaOperandCount = 11
)

var (
	phoneCaptchaCode     = regexp.MustCompile(`^(0|[1-9][0-9]?|100)$`)
	phoneCaptchaRenderer = base64Captcha.NewDriverMath(48, 132, 0, base64Captcha.OptionShowSlimeLine, nil, nil, []string{"chromohv.ttf"})
	takePhoneCaptcha     = redis.NewScript(`
		local digest = redis.call('GET', KEYS[1])
		if digest then redis.call('DEL', KEYS[1]) end
		return digest
	`)
)

func phoneCaptchaDigest(id, code string) string {
	return common.GenerateHMACWithKey([]byte(os.Getenv("EXAI_PHONE_BINDING_KEY")), "exai-phone-captcha:"+id+":"+code)
}

// phoneCaptchaEquation decodes a uniformly drawn choice into an operation and
// two operands. Subtraction always displays the larger operand first.
func phoneCaptchaEquation(choice int) (question, answer string) {
	left := choice / phoneCaptchaOperandCount % phoneCaptchaOperandCount
	right := choice % phoneCaptchaOperandCount
	switch choice / (phoneCaptchaOperandCount * phoneCaptchaOperandCount) {
	case 0:
		return fmt.Sprintf("%d+%d=?", left, right), fmt.Sprint(left + right)
	case 1:
		high, low := max(left, right), min(left, right)
		return fmt.Sprintf("%d-%d=?", high, low), fmt.Sprint(high - low)
	default:
		return fmt.Sprintf("%dx%d=?", left, right), fmt.Sprint(left * right)
	}
}

func GetPhoneSMSCaptcha(c *gin.Context) {
	if !service.PhoneSMSEnabled() {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	choice, err := rand.Int(rand.Reader, big.NewInt(3*phoneCaptchaOperandCount*phoneCaptchaOperandCount))
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	question, answer := phoneCaptchaEquation(int(choice.Int64()))
	id, err := uuid.NewRandom()
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	image, err := phoneCaptchaRenderer.DrawCaptcha(question)
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	var picture bytes.Buffer
	if _, err := image.WriteTo(&picture); err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	key := "exai:phone-captcha:" + id.String()
	if err := common.RDB.Set(c.Request.Context(), key, phoneCaptchaDigest(id.String(), answer), phoneCaptchaTTL).Err(); err != nil {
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
