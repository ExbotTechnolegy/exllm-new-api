package model

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

var ErrPostpaidInsufficient = errors.New("insufficient postpaid credit")

// One row per request, receipt or limit change. Only settled usage contributes
// to the monthly statement. All amounts are integer wallet quota units.
type PostpaidEntry struct {
	ID         int64  `gorm:"primaryKey"`
	UserID     int    `gorm:"uniqueIndex:ux_postpaid_ref;index:idx_postpaid_month"`
	Ref        string `gorm:"size:128;uniqueIndex:ux_postpaid_ref"`
	Kind       string `gorm:"size:16"`
	Wallet     int    `gorm:"type:bigint"`
	Credit     int    `gorm:"type:bigint"`
	OperatorID int
	CreatedAt  int64 `gorm:"index:idx_postpaid_month"`
}

type PostpaidSummary struct {
	Limit     int `json:"limit"`
	Debt      int `json:"debt"`
	Held      int `json:"held"`
	Available int `json:"available"`
	ThisMonth int `json:"this_month"`
	LastMonth int `json:"last_month"`
}

func (u *User) availableCredit() int {
	return max(0, u.PostpaidLimit-u.PostpaidDebt-u.PostpaidHeld)
}

func BillingBalance(id int) (balance int, postpaid bool, err error) {
	var u User
	err = DB.Select("quota", "postpaid_limit", "postpaid_debt", "postpaid_held").First(&u, id).Error
	if err != nil {
		return 0, false, err
	}
	if u.PostpaidLimit == 0 && common.RedisEnabled {
		balance, err = GetUserQuota(id, false)
		return balance, false, err
	}
	return min(common.MaxWalletQuota, u.Quota+u.availableCredit()), u.PostpaidLimit > 0, nil
}

func GetPostpaidSummary(id int, now time.Time) (PostpaidSummary, error) {
	var u User
	if err := DB.Select("postpaid_limit", "postpaid_debt", "postpaid_held").First(&u, id).Error; err != nil {
		return PostpaidSummary{}, err
	}
	result := PostpaidSummary{Limit: u.PostpaidLimit, Debt: u.PostpaidDebt, Held: u.PostpaidHeld, Available: u.availableCredit()}
	local := now.In(time.FixedZone("CST", 8*3600))
	start := time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, local.Location())
	var totals struct {
		CurrentUsage  int
		PreviousUsage int
	}
	err := DB.Model(&PostpaidEntry{}).
		Select("COALESCE(SUM(CASE WHEN created_at >= ? THEN credit ELSE 0 END),0) AS current_usage, COALESCE(SUM(CASE WHEN created_at < ? THEN credit ELSE 0 END),0) AS previous_usage", start.Unix(), start.Unix()).
		Where("user_id = ? AND kind = ? AND created_at >= ? AND created_at < ?", id, "usage", start.AddDate(0, -1, 0).Unix(), start.AddDate(0, 1, 0).Unix()).Scan(&totals).Error
	result.ThisMonth = totals.CurrentUsage
	result.LastMonth = totals.PreviousUsage
	return result, err
}

// Serialize all keys of an account on the same user row. The credit fields
// are read-only to generic GORM user saves and only written here.
func changePostpaid(id int, apply func(*gorm.DB, *User) error) error {
	var walletDelta int
	err := DB.Transaction(func(tx *gorm.DB) error {
		var u User
		if err := lockForUpdate(tx).Select("id", "role", "quota", "postpaid_limit", "postpaid_debt", "postpaid_held").First(&u, id).Error; err != nil {
			return err
		}
		before := u.Quota
		if err := apply(tx, &u); err != nil {
			return err
		}
		if u.Quota > common.MaxWalletQuota || u.Quota < -common.MaxWalletQuota || u.PostpaidDebt < 0 || u.PostpaidDebt > common.MaxWalletQuota || u.PostpaidHeld < 0 || u.PostpaidHeld > common.MaxWalletQuota {
			return ErrWalletQuotaLimitExceeded
		}
		walletDelta = u.Quota - before
		return tx.Table("users").Where("id = ?", id).UpdateColumns(map[string]any{
			"quota": u.Quota, "postpaid_limit": u.PostpaidLimit, "postpaid_debt": u.PostpaidDebt, "postpaid_held": u.PostpaidHeld,
		}).Error
	})
	if err == nil && walletDelta != 0 {
		if cacheErr := cacheIncrUserQuota(id, int64(walletDelta)); cacheErr != nil {
			common.SysError(common.LogText("postpaid wallet cache sync failed for %d: %s", id, cacheErr))
		}
	}
	return err
}

func ManagePostpaid(id, operatorID, operatorRole int, action string, amount int, reference string) error {
	if id <= 0 || operatorID <= 0 || operatorRole < common.RoleAdminUser || amount < 0 || amount > common.MaxWalletQuota {
		return ErrInvalidUserQuotaAdjustment
	}
	return changePostpaid(id, func(tx *gorm.DB, u *User) error {
		if operatorRole != common.RoleRootUser && operatorRole <= u.Role {
			return ErrUserQuotaPermission
		}
		entry := PostpaidEntry{UserID: id, Kind: action, OperatorID: operatorID, Credit: amount}
		switch action {
		case "limit":
			if amount < u.PostpaidDebt+u.PostpaidHeld && amount > 0 {
				return errors.New("limit below outstanding and reserved credit")
			}
			u.PostpaidLimit = amount
			entry.Ref = "limit:" + common.NewRequestId()
		case "receipt":
			reference = strings.TrimSpace(reference)
			if reference == "" || len(reference) > 96 || amount == 0 || amount > u.PostpaidDebt {
				return ErrInvalidUserQuotaAdjustment
			}
			entry.Ref = "receipt:" + reference
			var count int64
			if err := tx.Model(&PostpaidEntry{}).Where("user_id = ? AND ref = ?", id, entry.Ref).Count(&count).Error; err != nil {
				return err
			}
			if count > 0 {
				return errors.New("duplicate receipt reference")
			}
			u.PostpaidDebt -= amount
		default:
			return ErrInvalidUserQuotaAdjustment
		}
		return tx.Create(&entry).Error
	})
}

// Resize a reservation or settle it to an absolute total. A retry never
// applies a second delta. Refunds release credit first, then wallet funds.
func SetPostpaidUsage(id int, requestID string, total int, settle bool) error {
	if requestID == "" || len(requestID) > 120 || total < 0 || total > common.MaxWalletQuota {
		return ErrInvalidUserQuotaAdjustment
	}
	return changePostpaid(id, func(tx *gorm.DB, u *User) error {
		var entry PostpaidEntry
		ref := "use:" + requestID
		result := tx.Where("user_id = ? AND ref = ?", id, ref).Limit(1).Find(&entry)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			entry = PostpaidEntry{UserID: id, Ref: ref, Kind: "hold"}
		} else if entry.Kind == "usage" && !settle {
			return errors.New("request already settled")
		}
		previous := entry.Wallet + entry.Credit
		if entry.Kind == "usage" && previous == total {
			return nil
		}
		if !settle && total > previous && total-previous > u.Quota+u.availableCredit() {
			return ErrPostpaidInsufficient
		}
		if entry.Kind == "hold" {
			u.PostpaidHeld -= entry.Credit
		}
		wallet := min(total, entry.Wallet+min(max(0, total-previous), max(0, u.Quota)))
		credit := total - wallet
		u.Quota += entry.Wallet - wallet
		if entry.Kind == "usage" {
			// A late task reversal after payment returns any paid excess to the wallet.
			u.PostpaidDebt += credit - entry.Credit
			if u.PostpaidDebt < 0 {
				u.Quota -= u.PostpaidDebt
				u.PostpaidDebt = 0
			}
		} else if settle {
			entry.Kind = "usage"
			entry.CreatedAt = common.GetTimestamp()
			u.PostpaidDebt += credit
		} else {
			u.PostpaidHeld += credit
		}
		entry.Wallet = wallet
		entry.Credit = credit
		if entry.ID == 0 {
			return tx.Create(&entry).Error
		}
		return tx.Save(&entry).Error
	})
}
