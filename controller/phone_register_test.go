package controller

import (
	"bytes"
	"fmt"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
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
	"github.com/glebarez/sqlite"
	"github.com/go-redis/redis/v8"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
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
	require.NoError(t, i18n.Init())
	t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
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
	oldPhone, oldSubject, err := service.PhoneSubject("13800000001")
	require.NoError(t, err)
	newPhone, newSubject, err := service.PhoneSubject("13800000002")
	require.NoError(t, err)
	require.NoError(t, model.ClaimExternalIdentityWithTx(model.DB, service.PhoneBindingProvider, oldSubject, inviter.Id))

	match := model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister}
	newFlow := func() string {
		token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
			Purpose: match.Purpose, Intent: match.Intent, ExpiresAt: time.Now().Add(time.Minute),
		})
		require.NoError(t, err)
		return token
	}
	register := func(token, subject, phone string) error {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/verify", nil)
		return createPhoneRegistration(c, token, match, subject, phone, inviter.AffCode)
	}

	require.ErrorIs(t, register(newFlow(), oldSubject, oldPhone), model.ErrExternalIdentityAlreadyClaimed)
	first, second := newFlow(), newFlow()
	results := make(chan error, 2)
	go func() { results <- register(first, newSubject, newPhone) }()
	go func() { results <- register(second, newSubject, newPhone) }()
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
	require.NoError(t, model.DB.Where("provider = ? AND subject = ?", service.PhoneBindingProvider, newSubject).First(&claim).Error)
	require.Equal(t, newPhone, service.OpenPhoneContact(claim))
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

// Previous shape of the binding table, before encrypted contact data.
type legacyPhoneClaim struct {
	Id        int64  `gorm:"primaryKey"`
	Provider  string `gorm:"type:varchar(32);not null;uniqueIndex:idx_external_identity_subject,priority:1;uniqueIndex:idx_external_identity_user,priority:1"`
	Subject   string `gorm:"type:varchar(128);not null;uniqueIndex:idx_external_identity_subject,priority:2"`
	UserId    int    `gorm:"not null;index;uniqueIndex:idx_external_identity_user,priority:2"`
	CreatedAt time.Time
}

func (legacyPhoneClaim) TableName() string { return "external_identity_claims" }

func TestAdminUserPhoneVisibilityAndMigration(t *testing.T) {
	t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
	require.NoError(t, i18n.Init())
	phone, subject, err := service.PhoneSubject("13800001234")
	require.NoError(t, err)
	for _, engine := range []struct {
		name string
		env  string
		open func(string) gorm.Dialector
	}{
		{"sqlite", "", sqlite.Open},
		{"mysql", "EXAI_CONTACT_TEST_MYSQL_DSN", mysql.Open},
		{"postgres", "EXAI_CONTACT_TEST_POSTGRES_DSN", postgres.Open},
	} {
		t.Run(engine.name, func(t *testing.T) {
			dsn := ":memory:"
			if engine.env != "" {
				dsn = os.Getenv(engine.env)
				if dsn == "" {
					t.Skip(engine.env + " is not configured for an isolated test database")
				}
			}
			db, err := gorm.Open(engine.open(dsn), &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)
			t.Cleanup(func() { _ = sqlDB.Close() })
			previousDB := model.DB
			model.DB = db
			t.Cleanup(func() { model.DB = previousDB })
			require.NoError(t, db.AutoMigrate(&model.User{}, &model.ExternalIdentityClaim{}))
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.True(t, db.Migrator().HasColumn(&model.ExternalIdentityClaim{}, "phone_ciphertext"))

			// Recreate only our fixture table with the previous release's schema.
			require.NoError(t, db.Migrator().DropTable(&model.ExternalIdentityClaim{}))
			require.NoError(t, db.AutoMigrate(&legacyPhoneClaim{}))
			user := model.User{Username: "user_test12345678901", Role: common.RoleCommonUser, AffCode: "test1"}
			unbound := model.User{Username: "user_unbound", Role: common.RoleCommonUser, AffCode: "test2"}
			require.NoError(t, db.Create(&user).Error)
			require.NoError(t, db.Create(&unbound).Error)
			legacy := legacyPhoneClaim{Provider: service.PhoneBindingProvider, Subject: subject, UserId: user.Id}
			require.NoError(t, db.Create(&legacy).Error)
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.True(t, db.Migrator().HasIndex(&model.ExternalIdentityClaim{}, "idx_external_identity_subject"))
			require.True(t, db.Migrator().HasIndex(&model.ExternalIdentityClaim{}, "idx_external_identity_user"))

			read := func(handler gin.HandlerFunc, path string, id, role int) string {
				response := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(response)
				c.Request = httptest.NewRequest(http.MethodGet, path, nil)
				c.Params = gin.Params{{Key: "id", Value: fmt.Sprint(id)}}
				c.Set("role", role)
				handler(c)
				require.Equal(t, http.StatusOK, response.Code)
				return response.Body.String()
			}
			detail := read(GetUser, "/api/user/1", user.Id, common.RoleAdminUser)
			require.Contains(t, detail, `"phone_bound":true`)
			require.NotContains(t, detail, `"phone_number":`)
			unboundDetail := read(GetUser, "/api/user/2", unbound.Id, common.RoleAdminUser)
			require.Contains(t, unboundDetail, `"phone_bound":false`)

			require.ErrorIs(t, service.StoreVerifiedPhoneContact(db, user.Id, subject, "13800009999"), service.ErrPhoneSMSInvalid)
			require.NoError(t, service.StoreVerifiedPhoneContact(db, user.Id, subject, "+86"+phone))
			var claim model.ExternalIdentityClaim
			require.NoError(t, db.First(&claim, legacy.Id).Error)
			require.NotEmpty(t, claim.PhoneCiphertext)
			require.NotContains(t, claim.PhoneCiphertext, phone)
			for _, route := range []struct {
				handler gin.HandlerFunc
				path    string
			}{{GetAllUsers, "/api/user/"}, {SearchUsers, "/api/user/search?keyword=user_test"}} {
				result := read(route.handler, route.path, 0, common.RoleAdminUser)
				require.Contains(t, result, user.Username)
				require.Contains(t, result, `"phone_number":"138****1234"`)
				require.NotContains(t, result, phone)
			}
			detail = read(GetUser, "/api/user/1", user.Id, common.RoleAdminUser)
			require.Contains(t, detail, `"phone_number":"`+phone+`"`)
			require.NotContains(t, detail, claim.PhoneCiphertext)
			restricted := read(GetUser, "/api/user/1", user.Id, common.RoleCommonUser)
			require.NotContains(t, restricted, phone)
		})
	}
}
