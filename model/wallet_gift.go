package model

import (
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// A gift is already in users.quota. Track its unspent share without a second
// debit or a write on the request path.
type walletGiftEvent struct {
	at    int64
	gift  int
	spend int
}

// Replay events chronologically so spending before a grant cannot consume it.
// A reversal can restore only the gift portion of a prior charge.
func remainingGift(events []walletGiftEvent, balance int) int {
	sort.SliceStable(events, func(i, j int) bool { return events[i].at < events[j].at })
	remaining, reversible := 0, 0
	for _, event := range events {
		if event.gift != 0 {
			remaining = max(0, min(common.MaxWalletQuota, remaining+event.gift))
		} else if event.spend > 0 {
			used := min(event.spend, remaining)
			remaining -= used
			reversible += used
		} else if event.spend < 0 {
			restored := min(reversible, -event.spend)
			remaining += restored
			reversible -= restored
		}
	}
	return min(max(0, balance), remaining)
}

func RemainingWalletGift(userID, balance int) (int, error) {
	if balance <= 0 {
		return 0, nil
	}
	var bonuses []TopUp
	if err := DB.Select("complete_time", "bonus_quota").Where("user_id = ? AND status = ? AND bonus_quota > 0", userID, common.TopUpStatusSuccess).Find(&bonuses).Error; err != nil {
		return 0, err
	}
	events := make([]walletGiftEvent, 0, len(bonuses))
	for _, order := range bonuses {
		events = append(events, walletGiftEvent{at: order.CompleteTime, gift: order.BonusQuota})
	}
	confirmed := confirmedGiftLogIDs()
	var adjustments []Log
	if err := LOG_DB.Select("id", "created_at", "other").Where("user_id = ? AND type = ?", userID, LogTypeTopup).Order("id").Find(&adjustments).Error; err != nil {
		return 0, err
	}
	for _, entry := range adjustments {
		if delta := manualGiftDelta(entry, confirmed); delta != 0 {
			events = append(events, walletGiftEvent{at: entry.CreatedAt, gift: delta})
		}
	}
	if len(events) == 0 {
		return 0, nil
	}
	start := events[0].at
	for _, event := range events {
		start = min(start, event.at)
	}
	var usage []Log
	err := LOG_DB.Select("type", "created_at", "quota").
		Where("user_id = ? AND created_at >= ? AND type IN ? AND quota > 0", userID, start, []int{LogTypeConsume, LogTypeRefund}).
		Where("(other IS NULL OR other NOT LIKE ?)", `%"billing_source":"subscription"%`).
		Order("id").Find(&usage).Error
	if err != nil {
		return 0, err
	}
	for _, entry := range usage {
		amount := entry.Quota
		if entry.Type == LogTypeRefund {
			amount = -amount
		}
		events = append(events, walletGiftEvent{at: entry.CreatedAt, spend: amount})
	}
	return remainingGift(events, balance), nil
}

// Old manual adjustments also included advances. Only count confirmed
// historic gifts. New adjustments carry an explicit wallet_gift marker.
func confirmedGiftLogIDs() []string {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	return strings.Fields(common.OptionMap["WalletGiftLogIDs"])
}

func manualGiftDelta(entry Log, confirmed []string) int {
	var meta struct {
		Op struct {
			Action string `json:"action"`
			Params struct {
				From *int  `json:"from"`
				To   *int  `json:"to"`
				Gift *bool `json:"wallet_gift"`
			} `json:"params"`
		} `json:"op"`
	}
	if common.Unmarshal([]byte(entry.Other), &meta) != nil {
		return 0
	}
	switch meta.Op.Action {
	case "user.quota_add", "user.quota_override", "user.quota_subtract":
		p := meta.Op.Params
		if p.From == nil || p.To == nil {
			return 0
		}
		delta := *p.To - *p.From
		if delta > 0 {
			if p.Gift == nil && !slices.Contains(confirmed, strconv.Itoa(entry.Id)) {
				return 0
			}
			if p.Gift != nil && !*p.Gift {
				return 0
			}
		}
		return delta
	}
	return 0
}
