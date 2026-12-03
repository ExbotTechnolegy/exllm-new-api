package controller

import (
	"bytes"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestPhoneRegistrationEnforcesFlagAndLegalConsent(t *testing.T) {
	require.NoError(t, i18n.Init())
	oldRegistration, oldRedisEnabled, oldRedis := common.RegisterEnabled, common.RedisEnabled, common.RDB
	client := redis.NewClient(&redis.Options{})
	common.RedisEnabled, common.RDB = true, client
	legal := system_setting.GetLegalSettings()
	oldLegal := *legal
	legal.UserAgreement = "Example terms"
	t.Cleanup(func() {
		*legal = oldLegal
		common.RegisterEnabled, common.RedisEnabled, common.RDB = oldRegistration, oldRedisEnabled, oldRedis
		_ = client.Close()
	})
	t.Setenv("EXAI_PHONE_LOGIN_ENABLED", "true")
	t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
	t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_ID", "test")
	t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET", "test")

	router := gin.New()
	router.POST("/send", PhoneRegisterSend)
	router.POST("/verify", PhoneRegister)
	for _, test := range []struct {
		name, flag, message string
		registration        bool
	}{
		{"global registration disabled", "true", "New user registration has been disabled by administrator", false},
		{"phone registration disabled by default", "", "Please try again later.", true},
		{"agreement not accepted", "true", i18n.Translate(i18n.DefaultLang, i18n.MsgUserConsentRequired), true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("EXAI_PHONE_REGISTER_ENABLED", test.flag)
			common.RegisterEnabled = test.registration
			for _, path := range []string{"/send", "/verify"} {
				result := httptest.NewRecorder()
				router.ServeHTTP(result, httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{}`)))
				var body struct {
					Success bool   `json:"success"`
					Message string `json:"message"`
				}
				require.NoError(t, common.Unmarshal(result.Body.Bytes(), &body))
				require.False(t, body.Success)
				require.Equal(t, test.message, body.Message)
			}
		})
	}
}

func TestPhoneRegistrationCreatesOneAccountPerPhone(t *testing.T) {
	setupAuthFlowControllerTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.ExternalIdentityClaim{}, &model.Token{}, &model.Log{}))
	db, err := model.DB.DB()
	require.NoError(t, err)
	db.SetMaxOpenConns(1)

	oldDefaultToken, oldQuota, oldAutoGroup := constant.GenerateDefaultToken, common.QuotaForNewUser, setting.DefaultUseAutoGroup
	constant.GenerateDefaultToken, common.QuotaForNewUser, setting.DefaultUseAutoGroup = true, 2500, true
	t.Cleanup(func() {
		constant.GenerateDefaultToken, common.QuotaForNewUser, setting.DefaultUseAutoGroup = oldDefaultToken, oldQuota, oldAutoGroup
	})
	inviter := model.User{Username: "test-inviter", AffCode: "abcd", Role: common.RoleCommonUser}
	require.NoError(t, model.DB.Create(&inviter).Error)
	require.NoError(t, model.ClaimExternalIdentityWithTx(model.DB, service.PhoneBindingProvider, "old-phone", inviter.Id))

	match := model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister}
	newFlow := func() string {
		token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
			Purpose: match.Purpose, Intent: match.Intent, ExpiresAt: time.Now().Add(time.Minute),
		})
		require.NoError(t, err)
		return token
	}
	register := func(token, subject string) error {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/verify", nil)
		return createPhoneRegistration(c, token, match, subject, inviter.AffCode)
	}

	require.ErrorIs(t, register(newFlow(), "old-phone"), model.ErrExternalIdentityAlreadyClaimed)
	first, second := newFlow(), newFlow()
	results := make(chan error, 2)
	go func() { results <- register(first, "new-phone") }()
	go func() { results <- register(second, "new-phone") }()
	successes := 0
	for range 2 {
		if err := <-results; err == nil {
			successes++
		} else {
			require.ErrorIs(t, err, model.ErrExternalIdentityAlreadyClaimed)
		}
	}
	require.Equal(t, 1, successes)

	var claim model.ExternalIdentityClaim
	require.NoError(t, model.DB.Where("provider = ? AND subject = ?", service.PhoneBindingProvider, "new-phone").First(&claim).Error)
	var user model.User
	require.NoError(t, model.DB.First(&user, claim.UserId).Error)
	require.Equal(t, common.RoleCommonUser, user.Role)
	require.Equal(t, common.UserStatusEnabled, user.Status)
	require.Equal(t, inviter.Id, user.InviterId)
	require.Equal(t, "default", user.Group)
	require.Equal(t, 2500, user.Quota)
	require.Empty(t, user.Email)
	require.Empty(t, user.Password)
	var token model.Token
	require.NoError(t, model.DB.Where("user_id = ?", user.Id).First(&token).Error)
	require.Equal(t, "auto", token.Group)
	var count int64
	require.NoError(t, model.DB.Model(&model.User{}).Count(&count).Error)
	require.EqualValues(t, 2, count)
}

func TestPhoneSMSCaptchaGatesSending(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	oldRedisEnabled, oldRedis := common.RedisEnabled, common.RDB
	common.RedisEnabled, common.RDB = true, client
	t.Cleanup(func() {
		common.RedisEnabled, common.RDB = oldRedisEnabled, oldRedis
		_ = client.Close()
	})
	t.Setenv("EXAI_PHONE_LOGIN_ENABLED", "true")
	t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
	t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_ID", "test")
	t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET", "test")

	router := gin.New()
	router.GET("/phone/captcha", GetPhoneSMSCaptcha)
	paths := []string{"/register/phone/send", "/login/phone/send", "/self/phone/send"}
	for _, path := range paths {
		router.POST(path, RequirePhoneSMSCaptcha, func(c *gin.Context) {
			c.Status(http.StatusAccepted)
		})
	}
	challenge := httptest.NewRecorder()
	router.ServeHTTP(challenge, httptest.NewRequest(http.MethodGet, "/phone/captcha", nil))
	var result struct {
		Success bool
		Data    struct {
			ID    string
			Image []byte
		}
	}
	require.NoError(t, common.Unmarshal(challenge.Body.Bytes(), &result))
	require.True(t, result.Success)
	require.NotEmpty(t, result.Data.ID)
	_, err := png.Decode(bytes.NewReader(result.Data.Image))
	require.NoError(t, err)

	send := func(path, id, code string) int {
		request := httptest.NewRequest(http.MethodPost, path, nil)
		request.Header.Set("X-Phone-Captcha-Id", id)
		request.Header.Set("X-Phone-Captcha-Code", code)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		return response.Code
	}
	seed := func() string {
		id := uuid.NewString()
		require.NoError(t, client.Set(t.Context(), "exai:phone-captcha:"+id, phoneCaptchaDigest(id, "02345"), phoneCaptchaTTL).Err())
		return id
	}
	for _, path := range paths {
		t.Run(path, func(t *testing.T) {
			require.Equal(t, http.StatusOK, send(path, "", ""))
			id := seed()
			require.Equal(t, http.StatusOK, send(path, id, "54321"))
			require.Equal(t, http.StatusOK, send(path, id, "02345"), "a failed attempt also consumes the image")
			id = seed()
			server.FastForward(phoneCaptchaTTL)
			require.Equal(t, http.StatusOK, send(path, id, "02345"))
		})
	}

	id := seed()
	statuses := make(chan int, len(paths))
	for _, path := range paths {
		go func() { statuses <- send(path, id, "02345") }()
	}
	accepted := 0
	for range paths {
		if <-statuses == http.StatusAccepted {
			accepted++
		}
	}
	require.Equal(t, 1, accepted)
	require.Equal(t, http.StatusOK, send(paths[0], id, "02345"))
}
