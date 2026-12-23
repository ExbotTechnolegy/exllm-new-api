package model

import (
	"errors"
	"math"
	"slices"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	InvoicePending  = "pending"
	InvoiceReturned = "returned"
	InvoiceIssued   = "issued"

	InvoiceRecipientCompany    = "company"
	InvoiceRecipientIndividual = "individual"
)

var (
	ErrInvoiceIneligible = errors.New("只有本人已成功的微信或支付宝充值订单可以申请")
	ErrInvoiceUnverified = errors.New("请先在商户后台核对实付金额，并填写相符的实付金额和商户交易号")
	ErrInvoiceConflict   = errors.New("该申请的状态已变化，请刷新后重试")
)

type InvoiceApplicant struct {
	Title          string `json:"title" gorm:"size:160;not null"`
	TaxNumber      string `json:"tax_number" gorm:"size:32;not null"`
	RecipientType  string `json:"recipient_type,omitempty" gorm:"size:16"`
	RecipientEmail string `json:"recipient_email,omitempty" gorm:"size:254"`
}

type RechargeInvoice struct {
	Id        int    `json:"id"`
	TopUpId   int    `json:"top_up_id" gorm:"uniqueIndex;not null"`
	UserId    int    `json:"user_id" gorm:"index;not null"`
	TradeNo   string `json:"trade_no" gorm:"size:255;not null"`
	PaidCents int64  `json:"paid_cents" gorm:"not null"`
	InvoiceApplicant
	OrderCount       int    `json:"order_count" gorm:"-"`
	Status           string `json:"status" gorm:"size:16;index;not null"`
	Reason           string `json:"reason" gorm:"size:300"`
	Revision         int    `json:"revision" gorm:"not null"`
	RequestedAt      int64  `json:"requested_at" gorm:"not null"`
	ReviewedAt       int64  `json:"reviewed_at"`
	ReviewedBy       int    `json:"-"`
	PaymentReference string `json:"-" gorm:"size:64"`
	PDF              []byte `json:"-"`
}

func (order *TopUp) CanRequestInvoice() bool {
	return order.Status == common.TopUpStatusSuccess &&
		(order.PaymentProvider == PaymentProviderEpay || order.PaymentProvider == "") &&
		isInvoicePaymentMethod(order.PaymentMethod)
}

var invoicePaymentMethods = []string{"wxpay", "alipay"}

func isInvoicePaymentMethod(method string) bool {
	return slices.Contains(invoicePaymentMethods, method)
}

// Returned requests can be corrected from the application list. The picker
// shows only orders that have not been submitted yet.
func ListInvoiceOrders(userID int, tradeNo string, page *common.PageInfo) ([]TopUp, int64, error) {
	query := DB.Model(&TopUp{}).
		Where("user_id = ? AND status = ? AND payment_method IN ?", userID, common.TopUpStatusSuccess, invoicePaymentMethods).
		Where("(payment_provider IN ? OR payment_provider IS NULL)", []string{PaymentProviderEpay, ""}).
		Where("id NOT IN (?)", DB.Model(&RechargeInvoice{}).Select("top_up_id").Where("user_id = ?", userID))
	if tradeNo != "" {
		query = query.Where("trade_no = ?", tradeNo)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	orders := []TopUp{}
	err := query.Order("id desc").Limit(page.GetPageSize()).Offset(page.GetStartIdx()).Find(&orders).Error
	return orders, total, err
}

// CNY proof must match the original charge, independent of credited quota.
func invoiceCentsMatchingOrder(order *TopUp, amount string) int64 {
	if len(amount) > 32 || math.IsNaN(order.Money) || math.IsInf(order.Money, 0) {
		return 0
	}
	paid, err := decimal.NewFromString(amount)
	if err != nil || paid.Exponent() < -2 || paid.Exponent() > 2 ||
		!paid.IsPositive() || !paid.Equal(decimal.NewFromFloat(order.Money).Round(2)) {
		return 0
	}
	cents := paid.Shift(2)
	if cents.GreaterThan(decimal.NewFromInt(9_007_199_254_740_991)) {
		return 0
	}
	return cents.IntPart()
}

func RequestRechargeInvoice(userID, orderID int, applicant InvoiceApplicant) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var order TopUp
		err := lockForUpdate(tx).Where("id = ? AND user_id = ?", orderID, userID).First(&order).Error
		if err != nil {
			return err
		}
		if !order.CanRequestInvoice() {
			return ErrInvoiceIneligible
		}
		now := common.GetTimestamp()
		result := tx.Model(&RechargeInvoice{}).
			Where("top_up_id = ? AND user_id = ? AND status = ?", orderID, userID, InvoiceReturned).
			Updates(map[string]any{
				"title": applicant.Title, "tax_number": applicant.TaxNumber,
				"recipient_type": applicant.RecipientType, "recipient_email": applicant.RecipientEmail,
				"status": InvoicePending, "reason": "",
				"requested_at": now, "reviewed_at": 0, "reviewed_by": 0, "revision": gorm.Expr("revision + 1"),
				"paid_cents": order.VerifiedPaidCents,
			})
		if result.Error != nil || result.RowsAffected == 1 {
			return result.Error
		}

		invoice := RechargeInvoice{
			TopUpId: order.Id, UserId: userID, TradeNo: order.TradeNo, PaidCents: order.VerifiedPaidCents,
			InvoiceApplicant: applicant, Status: InvoicePending, Revision: 1, RequestedAt: now,
		}
		result = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "top_up_id"}}, DoNothing: true}).Create(&invoice)
		if result.Error == nil && result.RowsAffected == 0 {
			return ErrInvoiceConflict
		}
		return result.Error
	})
}

func ListRechargeInvoices(userID int, admin, pendingOnly bool, page *common.PageInfo) ([]RechargeInvoice, int64, error) {
	query := DB.Model(&RechargeInvoice{})
	if !admin {
		query = query.Where("user_id = ?", userID)
	}
	if admin && pendingOnly {
		query = query.Where("status = ?", InvoicePending)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	invoices := []RechargeInvoice{}
	err := query.Omit("pdf").Order("requested_at desc, id desc").
		Limit(page.GetPageSize()).Offset(page.GetStartIdx()).Find(&invoices).Error
	for i := range invoices {
		invoices[i].OrderCount = 1
	}
	return invoices, total, err
}

type InvoicePaymentProof struct {
	Amount    string
	Reference string
}

func ReviewRechargeInvoice(id, revision, reviewerID int, reason string, pdf []byte, proof InvoicePaymentProof) error {
	query := DB.Model(&RechargeInvoice{}).Where("id = ? AND revision = ? AND status = ?", id, revision, InvoicePending)
	changes := map[string]any{
		"status": InvoiceReturned, "reason": reason,
		"reviewed_by": reviewerID, "reviewed_at": common.GetTimestamp(),
	}
	if len(pdf) > 0 {
		var invoice RechargeInvoice
		if err := query.Session(&gorm.Session{}).Select("top_up_id", "user_id", "paid_cents").Take(&invoice).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrInvoiceConflict
			}
			return err
		}
		if invoice.PaidCents <= 0 {
			var order TopUp
			if err := DB.Where("id = ? AND user_id = ?", invoice.TopUpId, invoice.UserId).First(&order).Error; err != nil {
				return err
			}
			if !order.CanRequestInvoice() {
				return ErrInvoiceIneligible
			}
			paidCents := order.VerifiedPaidCents
			if paidCents <= 0 {
				paidCents = invoiceCentsMatchingOrder(&order, proof.Amount)
				if paidCents == 0 || proof.Reference == "" {
					return ErrInvoiceUnverified
				}
				changes["payment_reference"] = proof.Reference
			}
			changes["paid_cents"] = paidCents
		}
		changes["status"] = InvoiceIssued
		changes["pdf"] = pdf
	}
	result := query.Updates(changes)
	if result.Error == nil && result.RowsAffected == 0 {
		return ErrInvoiceConflict
	}
	return result.Error
}

func GetRechargeInvoicePDF(id, userID int) ([]byte, error) {
	var invoice RechargeInvoice
	err := DB.Select("pdf").Where("id = ? AND user_id = ? AND status = ?", id, userID, InvoiceIssued).First(&invoice).Error
	return invoice.PDF, err
}

// The recipient and PDF must come from the same issued application.
func GetRechargeInvoiceForEmail(id, revision int) (RechargeInvoice, error) {
	var invoice RechargeInvoice
	err := DB.Select("id", "user_id", "recipient_email", "pdf").
		Where("id = ? AND revision = ? AND status = ?", id, revision, InvoiceIssued).
		Take(&invoice).Error
	return invoice, err
}
