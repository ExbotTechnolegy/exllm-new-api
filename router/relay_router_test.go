package router

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/plugins"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDeepSeekUserBalance(t *testing.T) {
	require.NoError(t, i18n.Init())
	setupRelayRouterTestDB(t)
	oldRate := operation_setting.USDExchangeRate
	t.Cleanup(func() { operation_setting.USDExchangeRate = oldRate })
	operation_setting.USDExchangeRate = 1
	user := model.User{Username: "balance", Status: common.UserStatusEnabled, Quota: int(common.QuotaPerUnit * 12.5)}
	require.NoError(t, model.DB.Create(&user).Error)
	token := model.Token{UserId: user.Id, Key: "balancekey", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&token).Error)
	other := model.User{Username: "limited", AffCode: "limited", Status: common.UserStatusEnabled, Quota: int(common.QuotaPerUnit * 100)}
	require.NoError(t, model.DB.Create(&other).Error)
	limited := model.Token{UserId: other.Id, Key: "limitedkey", Status: common.TokenStatusEnabled, ExpiredTime: -1, RemainQuota: int(common.QuotaPerUnit * 10)}
	require.NoError(t, model.DB.Create(&limited).Error)
	engine := gin.New()
	SetDashboardRouter(engine)
	for _, path := range []string{"/user/balance", "/v1/user/balance"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		denied := httptest.NewRecorder()
		engine.ServeHTTP(denied, req)
		require.Equal(t, http.StatusUnauthorized, denied.Code)

		req.Header.Set("Authorization", "Bearer sk-"+token.Key)
		res := httptest.NewRecorder()
		engine.ServeHTTP(res, req)
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		assert.JSONEq(t, `{"is_available":true,"balance_infos":[{"currency":"CNY","total_balance":"12.50","granted_balance":"0.00","topped_up_balance":"12.50"}]}`, res.Body.String())

		req = httptest.NewRequest(http.MethodGet, fmt.Sprintf("%s?user_id=%d", path, user.Id), nil)
		req.Header.Set("Authorization", "Bearer sk-"+limited.Key)
		res = httptest.NewRecorder()
		engine.ServeHTTP(res, req)
		require.Equal(t, http.StatusOK, res.Code, res.Body.String())
		assert.JSONEq(t, `{"is_available":true,"balance_infos":[{"currency":"CNY","total_balance":"100.00","granted_balance":"0.00","topped_up_balance":"100.00"}]}`, res.Body.String())
	}
}

func TestTokenModelGroupBindings(t *testing.T) {
	t.Setenv("EXAI_PUBLISHED_GROUPS", "codex-plus,claude-max-code,deepseek")
	require.NoError(t, i18n.Init())
	setupRelayRouterTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Channel{}, &model.UserSession{}))
	oldGroups, oldRatios, oldPrices := setting.UserUsableGroups2JSONString(), ratio_setting.GroupRatio2JSONString(), ratio_setting.ModelPrice2JSONString()
	t.Cleanup(func() {
		_ = setting.UpdateUserUsableGroupsByJSONString(oldGroups)
		_ = ratio_setting.UpdateGroupRatioByJSONString(oldRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(oldPrices)
	})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"codex-plus":"Codex","claude-max-code":"Claude","deepseek":"DeepSeek"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"codex-plus":0.3,"claude-max-code":0.7,"deepseek":1,"gemini-image":0.8}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"codex-route":1,"claude-route":1,"fallback-route":1}`))
	for group, models := range map[string]string{
		"codex-plus": "codex-route", "claude-max-code": "claude-route", "deepseek": "codex-route,fallback-route",
	} {
		channel := model.Channel{Name: group, Group: group, Models: models, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled}
		require.NoError(t, channel.Insert())
	}
	user := model.User{Username: "model-binding-test", Group: "deepseek", Status: common.UserStatusEnabled, AuthVersion: 1, Quota: 100}
	require.NoError(t, model.DB.Create(&user).Error)
	session, err := service.CreateLoginSession(user.Id, "password", "", "")
	require.NoError(t, err)
	legacy := model.Token{UserId: user.Id, Key: "legacymodelgroupkey", Group: "deepseek", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&legacy).Error)
	engine := gin.New()
	SetApiRouter(engine)
	SetRelayRouter(engine)
	// Stop before an upstream call while exercising the same retry and billing context.
	engine.POST("/bindings-test", middleware.TokenAuth(), middleware.ModelRequestRateLimit(), middleware.Distribute(), func(c *gin.Context) {
		info := relaycommon.GenRelayInfoOpenAI(c, nil)
		ratio := helper.HandleGroupRatio(c, info)
		channel, _, err := service.CacheGetRandomSatisfiedChannel(&service.RetryParam{
			Ctx: c, TokenGroup: info.TokenGroup, ModelName: info.OriginModelName, Retry: common.GetPointer(1),
		})
		require.NoError(t, err)
		require.NotNil(t, channel)
		c.JSON(http.StatusOK, gin.H{"group": info.UsingGroup, "ratio": ratio.GroupRatio, "retry_channel_group": channel.Group, "channel": c.GetString("channel_name")})
	})
	call := func(method, path, token, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		response := httptest.NewRecorder()
		engine.ServeHTTP(response, req)
		return response
	}
	create := func(groups string) string {
		return call(http.MethodPost, "/api/token/", session.AccessToken, `{"name":"bindings","group":"deepseek","unlimited_quota":true,"model_groups":`+groups+`}`).Body.String()
	}
	require.Contains(t, create(`{"codex":"claude-max-code"}`), `"success":false`)
	require.Contains(t, create(`{"gemini-image":"gemini-image"}`), `"success":false`)
	require.Contains(t, create(`{"codex":"codex-plus","claude":"claude-max-code"}`), `"success":true`)
	var token model.Token
	require.NoError(t, model.DB.Where("name = ?", "bindings").First(&token).Error)
	options := call(http.MethodGet, "/api/user/self/groups?purpose=new_key", session.AccessToken, "").Body.String()
	require.Contains(t, options, `"model_family":"codex"`)
	require.Contains(t, options, `"model_family":"claude"`)
	models := call(http.MethodGet, "/v1/models", token.Key, "").Body.String()
	require.Contains(t, models, `"id":"codex-route"`)
	require.Contains(t, models, `"id":"claude-route"`)
	require.Contains(t, models, `"id":"fallback-route"`)

	oldLimitEnabled, oldLimits := setting.ModelRequestRateLimitEnabled, setting.ModelRequestRateLimitGroup2JSONString()
	t.Cleanup(func() {
		setting.ModelRequestRateLimitEnabled = oldLimitEnabled
		_ = setting.UpdateModelRequestRateLimitGroupByJSONString(oldLimits)
	})
	setting.ModelRequestRateLimitEnabled = true
	require.NoError(t, setting.UpdateModelRequestRateLimitGroupByJSONString(`{"claude-max-code":[1,0]}`))

	for _, tc := range []struct {
		key, model, group string
		ratio             float64
	}{
		{token.Key, "codex-route", "codex-plus", 0.3},
		{token.Key, "claude-route", "claude-max-code", 0.7},
		{token.Key, "fallback-route", "deepseek", 1},
		{legacy.Key, "codex-route", "deepseek", 1},
	} {
		response := call(http.MethodPost, "/bindings-test", tc.key, fmt.Sprintf(`{"model":%q}`, tc.model))
		require.Equal(t, http.StatusOK, response.Code, response.Body.String())
		assert.JSONEq(t, fmt.Sprintf(`{"group":%q,"ratio":%v,"retry_channel_group":%q,"channel":%q}`, tc.group, tc.ratio, tc.group, tc.group), response.Body.String())
	}
	limited := call(http.MethodPost, "/bindings-test", token.Key, `{"model":"claude-route"}`)
	assert.Equal(t, http.StatusTooManyRequests, limited.Code, limited.Body.String())
	update := fmt.Sprintf(`{"id":%d,"name":"bindings","group":"deepseek","unlimited_quota":true,"expired_time":-1`, token.Id)
	unchanged := call(http.MethodPut, "/api/token/", session.AccessToken, update+"}").Body.String()
	require.Contains(t, unchanged, `"model_groups":{"claude":"claude-max-code","codex":"codex-plus"}`)

	t.Setenv("EXAI_PUBLISHED_GROUPS", "claude-max-code,deepseek")
	kept := call(http.MethodPut, "/api/token/", session.AccessToken, update+`,"model_groups":{"codex":"codex-plus"}}`).Body.String()
	require.Contains(t, kept, `"model_groups":{"codex":"codex-plus"}`)
	require.Contains(t, create(`{"codex":"codex-plus"}`), `"success":false`)
	stillRouted := call(http.MethodPost, "/bindings-test", token.Key, `{"model":"codex-route"}`)
	require.Equal(t, http.StatusOK, stillRouted.Code, stillRouted.Body.String())
	assert.Contains(t, stillRouted.Body.String(), `"group":"codex-plus"`)

	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"claude-max-code":"Claude","deepseek":"DeepSeek"}`))
	revoked := call(http.MethodPost, "/bindings-test", token.Key, `{"model":"codex-route"}`)
	require.Equal(t, http.StatusOK, revoked.Code, revoked.Body.String())
	assert.Contains(t, revoked.Body.String(), `"group":"deepseek"`)
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"codex-plus":"Codex","claude-max-code":"Claude","deepseek":"DeepSeek"}`))

	cleared := call(http.MethodPut, "/api/token/", session.AccessToken, update+`,"model_groups":{}}`).Body.String()
	require.Contains(t, cleared, `"success":true`)
	require.NotContains(t, cleared, `"model_groups"`)
	readded := call(http.MethodPut, "/api/token/", session.AccessToken, update+`,"model_groups":{"codex":"codex-plus"}}`).Body.String()
	require.Contains(t, readded, `"success":false`)
	response := call(http.MethodPost, "/bindings-test", token.Key, `{"model":"codex-route"}`)
	assert.Contains(t, response.Body.String(), `"group":"deepseek"`)
}

func TestPublishedGroupsPreserveExistingTokens(t *testing.T) {
	t.Setenv("EXAI_PUBLISHED_GROUPS", "codex-plus")
	require.NoError(t, i18n.Init())
	setupRelayRouterTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Channel{}, &model.Model{}, &model.Vendor{}, &model.UserSession{}))
	oldGroups, oldRatios := setting.UserUsableGroups2JSONString(), ratio_setting.GroupRatio2JSONString()
	oldPrices := ratio_setting.ModelPrice2JSONString()
	t.Cleanup(func() {
		_ = setting.UpdateUserUsableGroupsByJSONString(oldGroups)
		_ = ratio_setting.UpdateGroupRatioByJSONString(oldRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(oldPrices)
		model.InvalidatePricingCache()
	})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"codex-plus":"Plus","grok":"Grok"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"codex-plus":0.2,"grok":0.1}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"gpt-4o":1,"grok-3":1}`))
	for group, name := range map[string]string{"codex-plus": "gpt-4o", "grok": "grok-3"} {
		channel := model.Channel{Name: group, Group: group, Models: name, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled}
		require.NoError(t, channel.Insert())
	}
	model.InvalidatePricingCache()
	user := model.User{Username: "publication-test", Group: "grok", Status: common.UserStatusEnabled, AuthVersion: 1, Quota: 100}
	require.NoError(t, model.DB.Create(&user).Error)
	session, err := service.CreateLoginSession(user.Id, "password", "", "")
	require.NoError(t, err)
	oldKey := model.Token{UserId: user.Id, Key: "grouppublicationtestkey", Group: "grok", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, model.DB.Create(&oldKey).Error)

	router := gin.New()
	SetApiRouter(router)
	SetRelayRouter(router)
	call := func(method, path, token, body string) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		require.Equal(t, http.StatusOK, response.Code, response.Body.String())
		return response.Body.String()
	}
	prices := call(http.MethodGet, "/api/pricing", "", "")
	require.Contains(t, prices, "codex-plus")
	require.NotContains(t, prices, `"grok"`)
	require.NotContains(t, prices, `"model_name":"grok-3"`)

	options := call(http.MethodGet, "/api/user/self/groups?purpose=new_key", session.AccessToken, "")
	require.Contains(t, options, "codex-plus")
	require.NotContains(t, options, `"grok"`)
	require.Contains(t, call(http.MethodGet, "/api/user/self/groups", session.AccessToken, ""), `"grok"`)
	require.Contains(t, call(http.MethodPost, "/api/token/", session.AccessToken, `{"name":"blocked","group":"grok","unlimited_quota":true}`), `"success":false`)
	require.Contains(t, call(http.MethodPost, "/api/token/", session.AccessToken, `{"name":"default blocked","unlimited_quota":true}`), `"success":false`)
	require.Contains(t, call(http.MethodPost, "/api/token/", session.AccessToken, `{"name":"published","group":"codex-plus","unlimited_quota":true}`), `"success":true`)
	require.Contains(t, call(http.MethodGet, "/v1/models", oldKey.Key, ""), `"id":"grok-3"`)
}

func TestListModelsSupportsOpenAIAndGeminiAuthentication(t *testing.T) {
	setupRelayRouterTestDB(t)

	user := model.User{
		Username: "models-user",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		Quota:    100,
	}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&model.Token{
		UserId:         user.Id,
		Key:            "modelstestkey",
		Status:         common.TokenStatusEnabled,
		ExpiredTime:    -1,
		UnlimitedQuota: true,
	}).Error)

	engine := gin.New()
	SetRelayRouter(engine)

	tests := []struct {
		name           string
		path           string
		headerName     string
		expectedObject string
		expectedField  string
	}{
		{
			name:           "OpenAI bearer token",
			path:           "/v1/models",
			headerName:     "Authorization",
			expectedObject: "list",
			expectedField:  "data",
		},
		{
			name:          "Gemini API key header",
			path:          "/v1/models",
			headerName:    "x-goog-api-key",
			expectedField: "models",
		},
		{
			name:          "Gemini API key query",
			path:          "/v1/models?key=modelstestkey",
			expectedField: "models",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodGet, test.path, nil)
			if test.headerName != "" {
				value := "modelstestkey"
				if test.headerName == "Authorization" {
					value = "Bearer " + value
				}
				request.Header.Set(test.headerName, value)
			}

			engine.ServeHTTP(recorder, request)

			require.Equal(t, http.StatusOK, recorder.Code)
			var payload map[string]any
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &payload))
			assert.Contains(t, payload, test.expectedField)
			assert.NotContains(t, payload, "error")
			if test.expectedObject != "" {
				assert.Equal(t, test.expectedObject, payload["object"])
			}
		})
	}
}

func TestGeminiRelayHandsLongRunningPredictionToPluginRoute(t *testing.T) {
	setupRelayRouterTestDB(t)
	require.NoError(t, i18n.Init())
	user := model.User{Username: "veo-user", Status: common.UserStatusEnabled, Group: "default", Quota: 100}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&model.Token{UserId: user.Id, Key: "veotestkey", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}).Error)

	engine := gin.New()
	SetRelayRouter(engine)
	source, err := plugins.Source("google")
	require.NoError(t, err)
	registry := jsplugin.NewRegistry()
	_, err = registry.RegisterFactory(source, jsplugin.Options{Key: "google"})
	require.NoError(t, err)
	// The plugin route authenticates as in production, then names itself.
	handlers := func(generation *jsplugin.RoutingGeneration, group jsplugin.RouteGroup) []gin.HandlerFunc {
		production := productionPluginRouteHandlers(generation, group)
		return []gin.HandlerFunc{production[0], production[1], production[2], func(c *gin.Context) {
			c.String(http.StatusOK, "plugin %s for user %d", group.Bindings[0].Plugin.Meta.Key, c.GetInt("id"))
		}}
	}
	require.NoError(t, registry.SetGenerationPreparer(newPluginGenerationBuilder(engine.Routes(), nil, handlers).prepare))
	require.Empty(t, registry.RoutingErrors())
	previousRegistry := defaultPluginDispatcher.registry
	defaultPluginDispatcher.registry = registry
	t.Cleanup(func() { defaultPluginDispatcher.registry = previousRegistry })
	engine.NoRoute(defaultPluginDispatcher.dispatch)

	for _, testCase := range []struct {
		method   string
		path     string
		toPlugin bool
	}{
		{method: http.MethodPost, path: "/v1beta/models/veo-3.1-generate-preview:predictLongRunning", toPlugin: true},
		{method: http.MethodGet, path: "/v1beta/models/veo-3.1-generate-preview/operations/task_sample", toPlugin: true},
		{method: http.MethodPost, path: "/v1beta/models/gemini-2.5-flash:generateContent"},
	} {
		t.Run(testCase.path, func(t *testing.T) {
			request := httptest.NewRequest(testCase.method, testCase.path, strings.NewReader(`{}`))
			request.Header.Set("x-goog-api-key", "veotestkey")
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)

			if testCase.toPlugin {
				assert.Equal(t, fmt.Sprintf("plugin google for user %d", user.Id), recorder.Body.String())
				return
			}
			// The relay looks for a Gemini channel serving the model; there is none.
			assert.Equal(t, http.StatusServiceUnavailable, recorder.Code)
			assert.Contains(t, recorder.Body.String(), `"code":"model_not_found"`)
		})
	}
}

func setupRelayRouterTestDB(t *testing.T) {
	t.Helper()

	gin.SetMode(gin.TestMode)
	originalIsMasterNode := common.IsMasterNode
	originalRedisEnabled := common.RedisEnabled
	originalSQLitePath := common.SQLitePath
	originalMainDatabaseType := common.MainDatabaseType()
	originalLogDatabaseType := common.LogDatabaseType()
	originalSQLDSN, hadSQLDSN := os.LookupEnv("SQL_DSN")

	common.IsMasterNode = false
	common.RedisEnabled = false
	common.SQLitePath = fmt.Sprintf("file:%s?mode=memory&cache=shared", strings.ReplaceAll(t.Name(), "/", "_"))
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	require.NoError(t, os.Setenv("SQL_DSN", "local"))
	require.NoError(t, model.InitDB())
	model.LOG_DB = model.DB
	require.NoError(t, model.DB.AutoMigrate(&model.User{}, &model.Token{}, &model.Ability{}))

	t.Cleanup(func() {
		if sqlDB, err := model.DB.DB(); err == nil {
			_ = sqlDB.Close()
		}
		common.IsMasterNode = originalIsMasterNode
		common.RedisEnabled = originalRedisEnabled
		common.SQLitePath = originalSQLitePath
		common.SetDatabaseTypes(originalMainDatabaseType, originalLogDatabaseType)
		if hadSQLDSN {
			require.NoError(t, os.Setenv("SQL_DSN", originalSQLDSN))
		} else {
			require.NoError(t, os.Unsetenv("SQL_DSN"))
		}
	})
}
