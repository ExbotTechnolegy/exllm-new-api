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
	"github.com/QuantumNous/new-api/middleware"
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
	require.NoError(t, model.DB.AutoMigrate(&model.ExternalIdentityClaim{}, &model.Token{}, &model.Log{}, &model.TwoFA{}, &model.PasskeyCredential{}))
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
		_, err := createPhoneRegistration(c, token, match, subject, phone, inviter.AffCode)
		return err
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

	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/user/register/phone", nil)
	c.Set("login_method", model.LoginMethodPhoneSMS)
	setupLogin(&user, nil, c)
	require.Equal(t, http.StatusOK, response.Code)
	require.Contains(t, response.Body.String(), `"success":true`)
	require.Contains(t, response.Body.String(), `"login_method":"phone_sms"`)
	require.Contains(t, response.Body.String(), `"access_token":`)
	require.NotEmpty(t, response.Header().Values("Set-Cookie"))

	var token model.Token
	require.NoError(t, model.DB.Where("user_id = ?", user.Id).First(&token).Error)
	require.Equal(t, "auto", token.Group)
	var count int64
	require.NoError(t, model.DB.Model(&model.User{}).Count(&count).Error)
	require.EqualValues(t, 2, count)
}

func TestPhoneRegistrationReusesOnlyDeletedOwnerAfterNewChallenge(t *testing.T) {
	t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
	phone, subject, err := service.PhoneSubject("19900000021")
	require.NoError(t, err)
	for _, engine := range []struct {
		name, env string
		dbType    common.DatabaseType
		open      func(string) gorm.Dialector
	}{
		{"sqlite", "", common.DatabaseTypeSQLite, sqlite.Open},
		{"mysql", "EXAI_REUSE_MYSQL_DSN", common.DatabaseTypeMySQL, mysql.Open},
		{"postgres", "EXAI_REUSE_POSTGRES_DSN", common.DatabaseTypePostgreSQL, postgres.Open},
	} {
		t.Run(engine.name, func(t *testing.T) {
			dsn := ":memory:"
			if engine.env != "" {
				dsn = os.Getenv(engine.env)
				if dsn == "" {
					t.Skip("isolated database is not configured: " + engine.env)
				}
			}
			db, err := gorm.Open(engine.open(dsn), &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			if engine.name == "sqlite" {
				sqlDB.SetMaxOpenConns(1)
			}
			previousDB, previousLogDB := model.DB, model.LOG_DB
			previousType, previousRedis := common.MainDatabaseType(), common.RedisEnabled
			previousToken, previousQuota := constant.GenerateDefaultToken, common.QuotaForNewUser
			model.DB, model.LOG_DB = db, db
			common.SetMainDatabaseType(engine.dbType)
			common.RedisEnabled = false
			constant.GenerateDefaultToken, common.QuotaForNewUser = false, 2500
			t.Cleanup(func() {
				model.DB, model.LOG_DB = previousDB, previousLogDB
				common.SetMainDatabaseType(previousType)
				common.RedisEnabled = previousRedis
				constant.GenerateDefaultToken, common.QuotaForNewUser = previousToken, previousQuota
				_ = sqlDB.Close()
			})
			require.NoError(t, db.AutoMigrate(&model.User{}, &model.Token{}, &model.Log{}, &model.AuthFlow{}, &model.ExternalIdentityClaim{}))
			old := model.User{Username: "retired-phone-user", Quota: 75000, Role: common.RoleCommonUser, Status: common.UserStatusEnabled}
			require.NoError(t, db.Create(&old).Error)
			require.NoError(t, db.Create(&model.Token{UserId: old.Id, Name: "old token", Key: "synthetic-old-token"}).Error)
			require.NoError(t, db.Transaction(func(tx *gorm.DB) error {
				return model.ClaimExternalIdentityWithTx(tx, service.PhoneBindingProvider, subject, old.Id)
			}))

			match := model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister}
			newFlow := func(sentAt time.Time) string {
				t.Helper()
				token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
					Purpose: match.Purpose, Intent: match.Intent, ExpiresAt: sentAt.Add(service.PhoneSMSValidity),
				})
				require.NoError(t, err)
				return token
			}
			register := func(token, verifiedPhone string) (*model.User, error) {
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest(http.MethodPost, "/api/user/register/phone", nil)
				return createPhoneRegistration(c, token, match, subject, verifiedPhone, "")
			}

			_, err = register(newFlow(time.Now()), phone)
			require.ErrorIs(t, err, model.ErrExternalIdentityAlreadyClaimed)
			require.NoError(t, db.Model(&old).Update("status", common.UserStatusDisabled).Error)
			_, err = register(newFlow(time.Now()), phone)
			require.ErrorIs(t, err, model.ErrExternalIdentityAlreadyClaimed)
			claimed, deleted, err := model.PhoneIdentityRegistrationState(subject)
			require.NoError(t, err)
			require.True(t, claimed)
			require.False(t, deleted)

			deletedAt := time.Now().Add(-time.Minute).Truncate(time.Second)
			require.NoError(t, db.Model(&old).Update("deleted_at", deletedAt).Error)
			claimed, deleted, err = model.PhoneIdentityRegistrationState(subject)
			require.NoError(t, err)
			require.True(t, claimed)
			require.True(t, deleted)
			_, err = register(newFlow(deletedAt.Add(-time.Second)), phone)
			require.ErrorIs(t, err, model.ErrPhoneRegistrationCodeBeforeDeletion)

			_, err = register(newFlow(time.Now()), "19900000022")
			require.ErrorIs(t, err, service.ErrPhoneSMSInvalid)
			var claim model.ExternalIdentityClaim
			require.NoError(t, db.Where("provider = ? AND subject = ?", service.PhoneBindingProvider, subject).Take(&claim).Error)
			require.Equal(t, old.Id, claim.UserId)

			type attempt struct {
				account *model.User
				token   string
				err     error
			}
			results := make(chan attempt, 2)
			for range 2 {
				token := newFlow(time.Now())
				go func() {
					account, err := register(token, phone)
					results <- attempt{account, token, err}
				}()
			}
			var winner attempt
			for range 2 {
				result := <-results
				if result.err != nil {
					require.ErrorIs(t, result.err, model.ErrExternalIdentityAlreadyClaimed)
					continue
				}
				require.Nil(t, winner.account, "only one account may claim the number")
				winner = result
			}
			require.NotNil(t, winner.account)
			require.NotEqual(t, old.Id, winner.account.Id)
			require.Equal(t, 2500, winner.account.Quota)
			_, err = register(winner.token, phone)
			require.ErrorIs(t, err, model.ErrAuthFlowConsumed)

			require.NoError(t, db.First(&claim, claim.Id).Error)
			require.Equal(t, winner.account.Id, claim.UserId)
			require.Equal(t, phone, service.OpenPhoneContact(claim))
			var retired model.User
			require.NoError(t, db.Unscoped().First(&retired, old.Id).Error)
			require.True(t, retired.DeletedAt.Valid)
			require.Equal(t, 75000, retired.Quota)
			var keys []model.Token
			require.NoError(t, db.Find(&keys).Error)
			require.Len(t, keys, 1)
			require.Equal(t, old.Id, keys[0].UserId)
			var users int64
			require.NoError(t, db.Unscoped().Model(&model.User{}).Count(&users).Error)
			require.EqualValues(t, 2, users)
		})
	}
}

func TestPhoneSMSCaptchaArithmetic(t *testing.T) {
	for _, sample := range []struct {
		operation, left, right int
		question, answer       string
	}{
		{0, 0, 0, "0+0=?", "0"},
		{0, 10, 10, "10+10=?", "20"},
		{1, 0, 10, "10-0=?", "10"},
		{2, 9, 8, "9x8=?", "72"},
		{2, 10, 10, "10x10=?", "100"},
	} {
		choice := (sample.operation*11+sample.left)*11 + sample.right
		question, answer := phoneCaptchaEquation(choice)
		require.Equal(t, sample.question, question)
		require.Equal(t, sample.answer, answer)
		require.True(t, phoneCaptchaCode.MatchString(answer))
	}
	require.False(t, phoneCaptchaCode.MatchString("101"))
	require.False(t, phoneCaptchaCode.MatchString("-1"))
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
	paths := []string{"/register/phone/send", "/login/phone/send", "/phone/send"}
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
	picture, err := png.Decode(bytes.NewReader(result.Data.Image))
	require.NoError(t, err)
	require.Equal(t, 132, picture.Bounds().Dx())
	require.Equal(t, 48, picture.Bounds().Dy())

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
		require.NoError(t, client.Set(t.Context(), "exai:phone-captcha:"+id, phoneCaptchaDigest(id, "100"), phoneCaptchaTTL).Err())
		return id
	}
	for _, path := range paths {
		t.Run(path, func(t *testing.T) {
			require.Equal(t, http.StatusOK, send(path, "", ""))
			id := seed()
			require.Equal(t, http.StatusOK, send(path, id, "99"))
			require.Equal(t, http.StatusOK, send(path, id, "100"), "a failed attempt also consumes the image")
			id = seed()
			server.FastForward(phoneCaptchaTTL)
			require.Equal(t, http.StatusOK, send(path, id, "100"))
			require.Equal(t, http.StatusAccepted, send(path, seed(), "100"))
			require.Equal(t, http.StatusAccepted, send(path, seed(), "100"))
		})
	}

	id := seed()
	statuses := make(chan int, len(paths))
	for _, path := range paths {
		go func() { statuses <- send(path, id, "100") }()
	}
	accepted := 0
	for range paths {
		if <-statuses == http.StatusAccepted {
			accepted++
		}
	}
	require.Equal(t, 1, accepted)
	require.Equal(t, http.StatusOK, send(paths[0], id, "100"))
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
	previousRedisEnabled := common.RedisEnabled
	common.RedisEnabled = false
	t.Cleanup(func() { common.RedisEnabled = previousRedisEnabled })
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
			require.NoError(t, db.AutoMigrate(&model.User{}, &model.ExternalIdentityClaim{}, &model.UserSession{}))
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.True(t, db.Migrator().HasColumn(&model.ExternalIdentityClaim{}, "phone_ciphertext"))

			// Recreate only our fixture table with the previous release's schema.
			require.NoError(t, db.Migrator().DropTable(&model.ExternalIdentityClaim{}))
			require.NoError(t, db.AutoMigrate(&legacyPhoneClaim{}))
			user := model.User{
				Username: "user_test12345678901", Role: common.RoleCommonUser,
				Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "test1",
			}
			unbound := model.User{Username: "user_unbound", Role: common.RoleCommonUser, AffCode: "test2"}
			admin := model.User{
				Username: "admin_test", Role: common.RoleAdminUser,
				Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "test3",
			}
			require.NoError(t, db.Create(&user).Error)
			require.NoError(t, db.Create(&unbound).Error)
			require.NoError(t, db.Create(&admin).Error)
			legacy := legacyPhoneClaim{Provider: service.PhoneBindingProvider, Subject: subject, UserId: user.Id}
			require.NoError(t, db.Create(&legacy).Error)
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.NoError(t, db.AutoMigrate(&model.ExternalIdentityClaim{}))
			require.True(t, db.Migrator().HasIndex(&model.ExternalIdentityClaim{}, "idx_external_identity_subject"))
			require.True(t, db.Migrator().HasIndex(&model.ExternalIdentityClaim{}, "idx_external_identity_user"))

			adminSession, err := service.CreateLoginSession(admin.Id, "password", "", "")
			require.NoError(t, err)
			userSession, err := service.CreateLoginSession(user.Id, "phone", "", "")
			require.NoError(t, err)
			router := gin.New()
			adminRoutes := router.Group("/api/user", middleware.AdminAuth(), middleware.DisableCache())
			adminRoutes.GET("/", GetAllUsers)
			adminRoutes.GET("/search", SearchUsers)
			adminRoutes.GET("/:id", GetUser)

			read := func(path string, session *service.AuthBundle, status int) string {
				response := httptest.NewRecorder()
				request := httptest.NewRequest(http.MethodGet, path, nil)
				request.Header.Set("Authorization", "Bearer "+session.AccessToken)
				router.ServeHTTP(response, request)
				require.Equal(t, status, response.Code)
				if status == http.StatusOK {
					require.Contains(t, response.Header().Get("Cache-Control"), "no-store")
				}
				return response.Body.String()
			}
			paths := []string{
				"/api/user/?p=1&page_size=1&sort_by=id&sort_order=asc",
				"/api/user/search?keyword=user_test",
				fmt.Sprintf("/api/user/%d", user.Id),
			}
			for _, path := range paths {
				legacyResult := read(path, adminSession, http.StatusOK)
				require.Contains(t, legacyResult, `"phone_bound":true`)
				require.NotContains(t, legacyResult, `"phone_number":`)
			}
			unboundDetail := read(fmt.Sprintf("/api/user/%d", unbound.Id), adminSession, http.StatusOK)
			require.Contains(t, unboundDetail, `"phone_bound":false`)

			require.ErrorIs(t, service.StoreVerifiedPhoneContact(db, user.Id, subject, "13800009999"), service.ErrPhoneSMSInvalid)
			require.NoError(t, service.StoreVerifiedPhoneContact(db, user.Id, subject, "+86"+phone))
			var claim model.ExternalIdentityClaim
			require.NoError(t, db.First(&claim, legacy.Id).Error)
			require.NotEmpty(t, claim.PhoneCiphertext)
			require.NotContains(t, claim.PhoneCiphertext, phone)
			for _, path := range paths {
				result := read(path, adminSession, http.StatusOK)
				require.Contains(t, result, user.Username)
				require.Contains(t, result, `"phone_number":"`+phone+`"`)
				require.NotContains(t, result, claim.PhoneCiphertext)
				restricted := read(path, userSession, http.StatusForbidden)
				require.NotContains(t, restricted, `"phone_number":`)
			}
			root := model.User{Username: "root_test", Role: common.RoleRootUser, Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "test4"}
			require.NoError(t, db.Create(&root).Error)
			rootSession, err := service.CreateLoginSession(root.Id, "password", "", "")
			require.NoError(t, err)
			require.NoError(t, db.Model(&user).Update("role", common.RoleAdminUser).Error)
			detail := fmt.Sprintf("/api/user/%d", user.Id)
			require.Contains(t, read(detail, rootSession, http.StatusOK), `"phone_number":"`+phone+`"`)
			require.NotContains(t, read(detail, adminSession, http.StatusOK), phone)
		})
	}
}

func TestPhoneAccountCanCompleteAndMaintainLoginCredentials(t *testing.T) {
	for _, kind := range []string{"new registration", "existing phone account"} {
		t.Run(kind, func(t *testing.T) {
			user, _ := setupSecurityEnrollmentTest(t)
			require.NoError(t, model.DB.AutoMigrate(&model.ExternalIdentityClaim{}))
			t.Setenv("EXAI_PHONE_LOGIN_ENABLED", "true")
			t.Setenv("EXAI_PHONE_BINDING_KEY", "local-test-binding-key-32-bytes-long")
			t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_ID", "test")
			t.Setenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET", "test")
			phone, subject, err := service.PhoneSubject("13800000001")
			require.NoError(t, err)
			if kind == "new registration" {
				oldDefaultToken := constant.GenerateDefaultToken
				constant.GenerateDefaultToken = false
				t.Cleanup(func() { constant.GenerateDefaultToken = oldDefaultToken })
				match := model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister}
				token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
					Purpose: match.Purpose, Intent: match.Intent, ExpiresAt: time.Now().Add(time.Minute),
				})
				require.NoError(t, err)
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest(http.MethodPost, "/api/user/register/phone", nil)
				user, err = createPhoneRegistration(c, token, match, subject, phone, "")
				require.NoError(t, err)
				require.True(t, strings.HasPrefix(user.Username, "user_"))
			} else {
				require.NoError(t, model.DB.Model(user).Updates(map[string]any{"username": "user_legacy", "password": ""}).Error)
				require.NoError(t, model.ClaimExternalIdentityWithTx(model.DB, service.PhoneBindingProvider, subject, user.Id))
			}
			require.NoError(t, model.DB.Model(user).Update("quota", 42).Error)
			require.NoError(t, model.PublishUserAuthCache(user.Id))
			newIdentity := func(accountID int, method string, expired bool) service.AuthIdentity {
				redisEnabled := common.RedisEnabled
				common.RedisEnabled = false
				defer func() { common.RedisEnabled = redisEnabled }()
				bundle, err := service.CreateLoginSession(accountID, method, "", "")
				require.NoError(t, err)
				identity, err := service.ParseAccessToken(bundle.AccessToken)
				require.NoError(t, err)
				if expired {
					require.NoError(t, model.DB.Model(&model.UserSession{}).Where("sid = ?", identity.SessionID).
						Update("created_at", time.Now().Add(-service.PhoneSMSValidity-time.Second).Unix()).Error)
				}
				return identity
			}
			cache := miniredis.RunT(t)
			client := redis.NewClient(&redis.Options{Addr: cache.Addr()})
			previousRedis := common.RDB
			common.RedisEnabled, common.RDB = true, client
			t.Cleanup(func() { common.RedisEnabled, common.RDB = false, previousRedis; _ = client.Close() })
			previousPasswordLogin := common.PasswordLoginEnabled
			common.PasswordLoginEnabled = true
			t.Cleanup(func() { common.PasswordLoginEnabled = previousPasswordLogin })
			other := model.User{Username: "taken-name", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AffCode: "other-acct"}
			require.NoError(t, model.DB.Create(&other).Error)
			verify := func(identity service.AuthIdentity, scope, method, password string) (*service.SecurityProof, error) {
				return service.VerifySecurityInput(identity, service.VerificationInput{Scope: scope, Method: method, Password: password})
			}
			_, err = verify(newIdentity(user.Id, model.LoginMethodPhoneSMS, true), service.VerificationScopePasswordSet, service.VerificationMethodSession, "")
			require.Error(t, err)
			_, err = verify(newIdentity(other.Id, model.LoginMethodPhoneSMS, false), service.VerificationScopePasswordSet, service.VerificationMethodSession, "")
			require.Error(t, err)
			identity := newIdentity(user.Id, model.LoginMethodPhoneSMS, false)
			require.NoError(t, model.DB.Create(&model.TwoFA{UserId: user.Id, Secret: "JBSWY3DPEHPK3PXP", IsEnabled: true}).Error)
			_, err = verify(identity, service.VerificationScopePasswordSet, service.VerificationMethodSession, "")
			require.Error(t, err, "recent SMS cannot replace an enrolled second factor")
			require.NoError(t, model.DB.Unscoped().Where("user_id = ?", user.Id).Delete(&model.TwoFA{}).Error)

			change := func(body string, proof *service.SecurityProof, identity service.AuthIdentity) string {
				token := ""
				if proof != nil {
					token = proof.ProofToken
				}
				return securityEnrollmentRequest(http.MethodPut, "/api/user/self", body, token, identity, UpdateSelf).Body.String()
			}
			require.Contains(t, change(`{"username":"plain-change"}`, nil, identity), `"success":false`)
			proof, err := verify(identity, service.VerificationScopePasswordSet, service.VerificationMethodSession, "")
			require.NoError(t, err)
			require.Contains(t, change(`{"username":"taken-name","password":"password-example!42"}`, proof, identity), "Username is already in use")
			proof, err = verify(identity, service.VerificationScopePasswordSet, service.VerificationMethodSession, "")
			require.NoError(t, err)
			configured := change(`{"username":"my-exai-login","password":"password-example!42"}`, proof, identity)
			require.Contains(t, configured, `"success":true`)
			require.Contains(t, configured, `"username":"my-exai-login"`)
			login := model.User{Username: "my-exai-login", Password: "password-example!42"}
			require.NoError(t, login.ValidateAndFill())
			require.Equal(t, user.Id, login.Id)
			require.Equal(t, 42, login.Quota)

			identity = newIdentity(user.Id, "password", false)
			proof, err = verify(identity, service.VerificationScopePasswordChange, service.VerificationMethodPassword, "password-example!42")
			require.NoError(t, err)
			require.Contains(t, change(`{"original_password":"password-example!42","password":"another-example!42"}`, proof, identity), `"success":true`)
			identity = newIdentity(user.Id, "password", false)
			require.Contains(t, change(`{"username":"renamed-exai-login"}`, nil, identity), `"success":false`)
			proof, err = verify(identity, service.VerificationScopeUsernameChange, service.VerificationMethodPassword, "another-example!42")
			require.NoError(t, err)
			displayName := "Studio nickname"
			wantDisplayName := displayName
			if kind == "new registration" {
				displayName = "my-exai-login"
				wantDisplayName = "renamed-exai-login"
			}
			require.NoError(t, model.DB.Model(user).Update("display_name", displayName).Error)
			renamed := change(`{"username":"renamed-exai-login"}`, proof, identity)
			require.Contains(t, renamed, `"success":true`)
			require.Contains(t, renamed, `"username":"renamed-exai-login"`)
			require.Contains(t, renamed, `"display_name":"`+wantDisplayName+`"`)
			login = model.User{Username: "renamed-exai-login", Password: "another-example!42"}
			require.NoError(t, login.ValidateAndFill())
			require.Equal(t, wantDisplayName, login.DisplayName)
			require.Equal(t, user.Id, login.Id)
		})
	}
}
