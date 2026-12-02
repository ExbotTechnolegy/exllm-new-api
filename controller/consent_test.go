package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRegistrationLegalConsent(t *testing.T) {
	require.NoError(t, i18n.Init())
	settings := system_setting.GetLegalSettings()
	savedSettings := *settings
	registerEnabled, passwordRegisterEnabled := common.RegisterEnabled, common.PasswordRegisterEnabled
	common.RegisterEnabled, common.PasswordRegisterEnabled = true, true
	t.Cleanup(func() {
		*settings = savedSettings
		common.RegisterEnabled, common.PasswordRegisterEnabled = registerEnabled, passwordRegisterEnabled
	})

	router := gin.New()
	router.POST("/api/user/register", Register)

	consentMessage := i18n.Translate(i18n.DefaultLang, i18n.MsgUserConsentRequired)
	for _, tc := range []struct {
		name        string
		agreement   string
		body        string
		wantMessage string
	}{
		{"configured agreement rejects missing consent", "Terms", "{}", consentMessage},
		{"configured agreement rejects false consent", "Terms", `{"agreed_to_legal_terms":false}`, consentMessage},
		{"checked consent reaches account validation", "Terms", `{"agreed_to_legal_terms":true}`, "Invalid parameters"},
		{"unconfigured agreement keeps existing registration validation", "", "{}", "Invalid parameters"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			*settings = system_setting.LegalSettings{UserAgreement: tc.agreement}
			res := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/api/user/register", strings.NewReader(tc.body))
			router.ServeHTTP(res, req)

			var response struct {
				Success bool   `json:"success"`
				Message string `json:"message"`
			}
			require.NoError(t, common.Unmarshal(res.Body.Bytes(), &response))
			assert.False(t, response.Success)
			assert.Equal(t, tc.wantMessage, response.Message)
		})
	}
}

func TestRechargeLegalConsent(t *testing.T) {
	oldMinTopup := operation_setting.MinTopUp
	operation_setting.MinTopUp = 1
	t.Cleanup(func() { operation_setting.MinTopUp = oldMinTopup })

	router := gin.New()
	router.POST("/api/user/pay", RequestEpay)
	for _, tc := range []struct {
		name string
		body string
		want string
	}{
		{"Alipay rejects missing consent", `{"payment_method":"alipay"}`, "请先阅读并同意充值服务协议"},
		{"WeChat rejects false consent", `{"payment_method":"wxpay","agreed_to_recharge_terms":false}`, "请先阅读并同意充值服务协议"},
		{"consent reaches amount validation without creating an order", `{"payment_method":"wxpay","agreed_to_recharge_terms":true}`, "Top-up amount cannot be less than"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/user/pay", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			var response struct {
				Message string `json:"message"`
				Data    string `json:"data"`
			}
			require.NoError(t, common.Unmarshal(res.Body.Bytes(), &response))
			assert.Equal(t, "error", response.Message)
			assert.Contains(t, response.Data, tc.want)
		})
	}
}
