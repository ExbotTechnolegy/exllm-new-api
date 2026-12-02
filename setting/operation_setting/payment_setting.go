package operation_setting

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

type PaymentSetting struct {
	AmountOptions  []int           `json:"amount_options"`
	AmountDiscount map[int]float64 `json:"amount_discount"` // 充值金额对应的折扣，例如 100 元 0.9 表示 100 元充值享受 9 折优惠

	ComplianceConfirmed    bool   `json:"compliance_confirmed"`
	ComplianceTermsVersion string `json:"compliance_terms_version"`
	ComplianceConfirmedAt  int64  `json:"compliance_confirmed_at"`
	ComplianceConfirmedBy  int    `json:"compliance_confirmed_by"`
	ComplianceConfirmedIP  string `json:"compliance_confirmed_ip"`
}

const CurrentComplianceTermsVersion = "v1"

// 默认配置
var paymentSetting = PaymentSetting{
	AmountOptions:  []int{10, 20, 50, 100, 200, 500},
	AmountDiscount: map[int]float64{},
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("payment_setting", &paymentSetting)
}

func GetPaymentSetting() *PaymentSetting {
	return &paymentSetting
}

func IsPaymentComplianceConfirmed() bool {
	return paymentSetting.ComplianceConfirmed &&
		paymentSetting.ComplianceTermsVersion == CurrentComplianceTermsVersion
}

const RechargeBonusOptionKey = "payment_setting.recharge_bonus"

type RechargeBonus struct {
	Enabled     bool  `json:"enabled"`
	MinimumYuan int64 `json:"minimum_yuan"`
	Percent     int64 `json:"percent"`
}

func ParseRechargeBonus(value string) (RechargeBonus, error) {
	var bonus RechargeBonus
	if err := common.Unmarshal([]byte(value), &bonus); err != nil ||
		bonus.MinimumYuan < 1 || bonus.MinimumYuan > 100_000_000 ||
		bonus.Percent < 1 || bonus.Percent > 100 {
		return RechargeBonus{}, errors.New("起赠金额须为 1 至 100000000 元，赠送比例须为 1 至 100 的整数")
	}
	return bonus, nil
}

func GetRechargeBonus() RechargeBonus {
	common.OptionMapRWMutex.RLock()
	value, exists := common.OptionMap[RechargeBonusOptionKey]
	common.OptionMapRWMutex.RUnlock()
	if !exists {
		return RechargeBonus{Enabled: true, MinimumYuan: 100, Percent: 10}
	}
	bonus, _ := ParseRechargeBonus(value)
	return bonus
}
