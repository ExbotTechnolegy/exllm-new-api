package model

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestRemainingWalletGift(t *testing.T) {
	truncateTables(t)
	const unit = 500000
	const user = 91
	require.NoError(t, DB.Create(&TopUp{UserId: user, TradeNo: "paid", Amount: 100, BonusQuota: 20 * unit, CompleteTime: 20, Status: common.TopUpStatusSuccess}).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: user, TradeNo: "unpaid", BonusQuota: 50 * unit, CompleteTime: 20, Status: "pending"}).Error)
	require.NoError(t, DB.Create(&[]Log{
		{UserId: user, Type: LogTypeConsume, CreatedAt: 10, Quota: 30 * unit},
		{UserId: user, Type: LogTypeConsume, CreatedAt: 30, Quota: 5 * unit},
		{UserId: user, Type: LogTypeTopup, CreatedAt: 31, Other: `{"op":{"action":"user.quota_add","params":{"from":0,"to":550000000}}}`},
	}).Error)
	gift, err := RemainingWalletGift(user, 115*unit)
	require.NoError(t, err)
	require.Equal(t, 15*unit, gift)
	require.NoError(t, DB.Create(&Log{UserId: user, Type: LogTypeConsume, CreatedAt: 40, Quota: 18 * unit}).Error)
	require.NoError(t, DB.Create(&Log{UserId: user, Type: LogTypeTopup, CreatedAt: 50, Other: `{"op":{"action":"user.quota_add","params":{"from":48500000,"to":49500000,"wallet_gift":true}}}`}).Error)
	gift, err = RemainingWalletGift(user, 99*unit)
	require.NoError(t, err)
	require.Equal(t, 2*unit, gift)
}
