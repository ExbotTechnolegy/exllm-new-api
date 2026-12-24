package controller

import (
	"net/http/httptest"
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRechargeHistoryManualGifts(t *testing.T) {
	for _, tc := range []struct {
		kind, env string
		dbType    common.DatabaseType
	}{
		{"sqlite", "", common.DatabaseTypeSQLite},
		{"mysql", "AUDIT_MYSQL_DSN", common.DatabaseTypeMySQL},
		{"postgres", "AUDIT_POSTGRES_DSN", common.DatabaseTypePostgreSQL},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			dsn := os.Getenv(tc.env)
			if tc.env != "" && dsn == "" {
				t.Skip("set " + tc.env + " for local database tests")
			}
			oldDB, oldLog := model.DB, model.LOG_DB
			mainType, logType := common.MainDatabaseType(), common.LogDatabaseType()
			oldOptions := common.OptionMap
			t.Cleanup(func() {
				model.DB, model.LOG_DB = oldDB, oldLog
				common.SetDatabaseTypes(mainType, logType)
				common.OptionMap = oldOptions
			})
			model.DB, _ = newAuditTestDatabase(t, tc.kind, dsn)
			model.LOG_DB, _ = newAuditTestDatabase(t, tc.kind, dsn)
			common.SetDatabaseTypes(tc.dbType, tc.dbType)
			require.NoError(t, model.DB.AutoMigrate(&model.TopUp{}))
			require.NoError(t, model.LOG_DB.AutoMigrate(&model.Log{}))
			if tc.kind == "sqlite" {
				var version string
				require.NoError(t, model.DB.Raw("SELECT sqlite_version()").Scan(&version).Error)
				t.Log("SQLite", version)
			}

			now := common.GetTimestamp()
			require.NoError(t, model.DB.Create(&[]model.TopUp{
				{UserId: 7, TradeNo: "latest", CreateTime: now},
				{UserId: 7, TradeNo: "first", CreateTime: now - 4},
				{UserId: 7, TradeNo: "middle", CreateTime: now - 2},
			}).Error)
			const gift = `{"op":{"action":"user.quota_override","params":{"from":123,"to":1250123,"wallet_gift":true}}}`
			const legacy = `{"op":{"action":"user.quota_add","params":{"from":0,"to":500000}}}`
			common.OptionMap = map[string]string{"WalletGiftLogIDs": "2 4"}
			require.NoError(t, model.LOG_DB.Create(&[]model.Log{
				{Id: 1, UserId: 7, Type: model.LogTypeTopup, CreatedAt: now - 1, Other: gift},
				{Id: 2, UserId: 7, Type: model.LogTypeTopup, CreatedAt: now - 2, Other: legacy},
				{Id: 3, UserId: 7, Type: model.LogTypeTopup, CreatedAt: now, Other: legacy},
				{Id: 4, UserId: 7, Type: model.LogTypeTopup, CreatedAt: now, Other: `{"op":{"action":"user.quota_add","params":{"from":0,"to":10,"wallet_gift":false}}}`},
				{Id: 5, UserId: 7, Type: model.LogTypeTopup, CreatedAt: now, Other: `{"op":{"action":"user.quota_subtract","params":{"from":10,"to":0}}}`},
				{Id: 6, UserId: 8, Type: model.LogTypeTopup, CreatedAt: now - 3, Other: gift},
				{Id: 7, UserId: 7, Type: model.LogTypeTopup, CreatedAt: 1, Other: gift},
			}).Error)

			for _, page := range []struct {
				query string
				total int
				want  []string
				admin bool
			}{
				{"p=1&page_size=2", 5, []string{"latest", ""}, false},
				{"p=2&page_size=2", 5, []string{"middle", ""}, false},
				{"p=3&page_size=2", 5, []string{"first"}, false},
				{"p=4&page_size=2", 5, []string{}, false},
				{"keyword=middle", 1, []string{"middle"}, false},
				{"keyword=gift", 2, []string{"", ""}, false},
				{"p=1&page_size=10", 7, []string{"latest", "", "middle", "", "", "first", ""}, true},
			} {
				rec := httptest.NewRecorder()
				ctx, _ := gin.CreateTestContext(rec)
				ctx.Request = httptest.NewRequest("GET", "/?"+page.query, nil)
				ctx.Set("id", 7)
				if page.admin {
					GetAllTopUps(ctx)
				} else {
					GetUserTopUps(ctx)
				}
				var response struct {
					Success bool
					Data    struct {
						Total int
						Items []struct {
							TradeNo    string `json:"trade_no"`
							GiftQuota  int    `json:"gift_quota"`
							CreateTime int64  `json:"create_time"`
							UserID     int    `json:"user_id"`
						}
					}
				}
				require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &response))
				require.True(t, response.Success, rec.Body.String())
				assert.Equal(t, page.total, response.Data.Total, page.query)
				require.Len(t, response.Data.Items, len(page.want), page.query)
				for i, item := range response.Data.Items {
					assert.Equal(t, page.want[i], item.TradeNo)
					if !page.admin {
						assert.Equal(t, 7, item.UserID)
					}
					if item.TradeNo != "" {
						assert.Zero(t, item.GiftQuota)
						continue
					}
					if item.CreateTime == now-2 {
						assert.Equal(t, 500000, item.GiftQuota)
					} else {
						assert.Equal(t, 1250000, item.GiftQuota)
					}
				}
			}
		})
	}
}
