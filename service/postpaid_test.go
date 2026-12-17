package service

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestPostpaidBilling(t *testing.T) {
	truncate(t)
	require.NoError(t, model.DB.AutoMigrate(&model.PostpaidEntry{}))
	t.Cleanup(func() { model.DB.Exec("DELETE FROM postpaid_entries") })
	const user = 171
	seedUser(t, user, 100)
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	ctx.Request = httptest.NewRequest("POST", "/", nil)
	start := func(amount int) *BillingSession {
		info := &relaycommon.RelayInfo{UserId: user, IsPlayground: true, RequestId: common.NewRequestId()}
		info.UserSetting.BillingPreference = "wallet_only"
		session, apiErr := NewBillingSession(ctx, info, amount)
		require.Nil(t, apiErr)
		return session
	}
	summary := func() model.PostpaidSummary {
		data, err := model.GetPostpaidSummary(user, time.Now())
		require.NoError(t, err)
		return data
	}
	require.Error(t, model.ManagePostpaid(user, 1, common.RoleCommonUser, "limit", 1000, ""))
	require.NoError(t, model.ManagePostpaid(user, 1, common.RoleRootUser, "limit", 1000, ""))
	first := start(200)
	require.NoError(t, first.ReserveBeforeSubmit(400))
	require.Equal(t, 300, summary().Held)
	require.Equal(t, 700, summary().Available)
	require.Error(t, first.ReserveBeforeSubmit(1101))
	require.NoError(t, first.Settle(400))
	require.NoError(t, first.Settle(400))
	require.Equal(t, model.PostpaidSummary{Limit: 1000, Debt: 300, Available: 700, ThisMonth: 300}, summary())
	require.Equal(t, 0, getUserQuota(t, user))
	second := start(700)
	require.NoError(t, second.funding.Refund())
	require.Equal(t, 700, summary().Available)
	require.NoError(t, model.IncreaseUserQuota(user, 10, true))
	require.Equal(t, 300, summary().Debt)
	require.NoError(t, model.ManagePostpaid(user, 1, common.RoleRootUser, "receipt", 100, "R1"))
	require.Error(t, model.ManagePostpaid(user, 1, common.RoleRootUser, "receipt", 100, "R1"))
	require.Error(t, model.ManagePostpaid(user, 1, common.RoleRootUser, "receipt", 201, "R2"))
	require.Equal(t, 200, summary().Debt)
	require.Equal(t, 800, summary().Available)
	require.Equal(t, 10, getUserQuota(t, user))
	now := time.Now().In(time.FixedZone("CST", 8*3600))
	nextMonth, err := model.GetPostpaidSummary(user, time.Date(now.Year(), now.Month()+1, 1, 0, 0, 0, 0, now.Location()))
	require.NoError(t, err)
	require.Equal(t, 300, nextMonth.LastMonth)
	require.Equal(t, 200, nextMonth.Debt)
	task := &model.Task{UserId: user, Quota: 400, PrivateData: model.TaskPrivateData{PostpaidRef: first.PostpaidReference()}}
	require.NoError(t, taskAdjustFunding(task, -400))
	require.Equal(t, 0, summary().Debt)
	require.Equal(t, 210, getUserQuota(t, user))
}
