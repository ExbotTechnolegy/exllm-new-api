package controller

import (
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// Schema from before verified payment was recorded. A success flag on its own
// was also set by manual completion and must never become a receipt on upgrade.
type preInvoiceTopUp struct {
	Id              int
	UserId          int `gorm:"index"`
	Amount          int64
	Money           float64
	TradeNo         string `gorm:"unique;type:varchar(255);index"`
	PaymentMethod   string `gorm:"type:varchar(50)"`
	PaymentProvider string `gorm:"type:varchar(50);default:''"`
	CreateTime      int64
	CompleteTime    int64
	Status          string
}

func (preInvoiceTopUp) TableName() string { return "top_ups" }

func TestRechargeInvoiceVerifiedPaymentAndState(t *testing.T) {
	previousDB, previousLog := model.DB, model.LOG_DB
	previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousRedis, previousQuota := common.RedisEnabled, common.QuotaPerUnit
	common.RedisEnabled, common.QuotaPerUnit = false, 500000
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLog
		common.SetDatabaseTypes(previousMainType, previousLogType)
		common.RedisEnabled, common.QuotaPerUnit = previousRedis, previousQuota
	})
	cases := []struct {
		name, dsnEnv string
		dbType       common.DatabaseType
	}{
		{"sqlite", "", common.DatabaseTypeSQLite},
		{"mysql", "AUDIT_MYSQL_DSN", common.DatabaseTypeMySQL},
		{"postgres", "AUDIT_POSTGRES_DSN", common.DatabaseTypePostgreSQL},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dsn := os.Getenv(tc.dsnEnv)
			if tc.dsnEnv != "" && dsn == "" {
				t.Skip("set " + tc.dsnEnv + " to a disposable loopback instance")
			}
			db, _ := newAuditTestDatabase(t, tc.name, dsn)
			model.DB, model.LOG_DB = db, db
			common.SetDatabaseTypes(tc.dbType, tc.dbType)
			require.NoError(t, db.AutoMigrate(&preInvoiceTopUp{}, &model.User{}, &model.Log{}))
			owner := &model.User{Username: "invoice-owner", AffCode: "owner"}
			require.NoError(t, db.Create(owner).Error)
			old := &preInvoiceTopUp{
				UserId: owner.Id, TradeNo: "old-success", Status: common.TopUpStatusSuccess,
				PaymentMethod: "wxpay", PaymentProvider: model.PaymentProviderEpay, Money: 4.20,
			}
			require.NoError(t, db.Create(old).Error)
			for range 2 {
				require.NoError(t, db.AutoMigrate(&model.TopUp{}, &model.RechargeInvoice{}))
			}
			var preserved model.TopUp
			require.NoError(t, db.First(&preserved, old.Id).Error)
			assert.Equal(t, old.TradeNo, preserved.TradeNo)
			assert.Equal(t, old.Money, preserved.Money)
			page := &common.PageInfo{Page: 1, PageSize: 10}
			history, _, err := model.SearchUserTopUps(owner.Id, old.TradeNo, page)
			require.NoError(t, err)
			require.Len(t, history, 1)
			assert.Equal(t, old.Id, history[0].Id)
			require.NoError(t, model.RequestRechargeInvoice(owner.Id, old.Id, "待核实", "TEST1"))
			var historicalInvoice model.RechargeInvoice
			require.NoError(t, db.Where("top_up_id = ?", old.Id).First(&historicalInvoice).Error)
			assert.Zero(t, historicalInvoice.PaidCents)
			pdf := []byte("%PDF-1.7\n%%EOF\n")
			require.ErrorIs(t, model.ReviewRechargeInvoice(historicalInvoice.Id, 1, 2, "", pdf, model.InvoicePaymentProof{}), model.ErrInvoiceUnverified)
			require.ErrorIs(t, model.ReviewRechargeInvoice(historicalInvoice.Id, 1, 2, "", pdf, model.InvoicePaymentProof{Amount: "0.01", Reference: "merchant-456"}), model.ErrInvoiceUnverified)
			require.NoError(t, model.ReviewRechargeInvoice(historicalInvoice.Id, 1, 2, "", pdf, model.InvoicePaymentProof{Amount: "4.20", Reference: "merchant-456"}))
			require.NoError(t, db.First(&historicalInvoice, historicalInvoice.Id).Error)
			assert.EqualValues(t, 420, historicalInvoice.PaidCents)
			assert.Equal(t, "merchant-456", historicalInvoice.PaymentReference)

			order := &model.TopUp{
				UserId: owner.Id, TradeNo: "invoice-wxpay", Status: common.TopUpStatusPending,
				PaymentMethod: "wxpay", PaymentProvider: model.PaymentProviderEpay, Amount: 100, Money: 9.90,
			}
			require.NoError(t, db.Create(order).Error)
			require.ErrorIs(t, model.RequestRechargeInvoice(owner.Id, order.Id, "样例", "TEST2"), model.ErrInvoiceIneligible)
			_, err = model.RechargeEpay(order.TradeNo, "wxpay", "0.01", "127.0.0.1")
			require.NoError(t, err)
			var unverified model.TopUp
			require.NoError(t, db.First(&unverified, order.Id).Error)
			assert.Zero(t, unverified.VerifiedPaidCents)
			_, err = model.RechargeEpay(order.TradeNo, "wxpay", "9.90", "127.0.0.1")
			require.NoError(t, err)
			require.ErrorIs(t, model.RequestRechargeInvoice(owner.Id+1, order.Id, "他人订单", "TEST3"), gorm.ErrRecordNotFound)
			require.NoError(t, model.RequestRechargeInvoice(owner.Id, order.Id, "样例", "TEST2"))
			require.ErrorIs(t, model.RequestRechargeInvoice(owner.Id, order.Id, "重复", "TEST4"), model.ErrInvoiceConflict)

			var invoice model.RechargeInvoice
			require.NoError(t, db.Where("top_up_id = ?", order.Id).First(&invoice).Error)
			assert.EqualValues(t, 990, invoice.PaidCents)
			require.NoError(t, model.ReviewRechargeInvoice(invoice.Id, invoice.Revision, 2, "请核对抬头", nil, model.InvoicePaymentProof{}))
			require.NoError(t, model.RequestRechargeInvoice(owner.Id, order.Id, "更正后的抬头", "TEST2"))
			require.ErrorIs(t, model.ReviewRechargeInvoice(invoice.Id, invoice.Revision, 2, "", pdf, model.InvoicePaymentProof{}), model.ErrInvoiceConflict)
			require.NoError(t, model.ReviewRechargeInvoice(invoice.Id, invoice.Revision+1, 2, "", pdf, model.InvoicePaymentProof{}))
			require.ErrorIs(t, model.RequestRechargeInvoice(owner.Id, order.Id, "已开票", "TEST2"), model.ErrInvoiceConflict)
			data, err := model.GetRechargeInvoicePDF(invoice.Id, owner.Id)
			require.NoError(t, err)
			assert.Equal(t, pdf, data)
			_, err = model.GetRechargeInvoicePDF(invoice.Id, owner.Id+1)
			require.ErrorIs(t, err, gorm.ErrRecordNotFound)
		})
	}
}

func TestRechargeInvoicePDFRequiresOwnershipAndFinanceRole(t *testing.T) {
	admin, adminToken := setupAccessTokenAudit(t)
	require.NoError(t, model.DB.AutoMigrate(&model.TopUp{}, &model.RechargeInvoice{}))
	ownerToken, otherToken := "test-invoice-owner-token", "test-invoice-other-token"
	owner := &model.User{Username: "invoice-owner", AccessToken: &ownerToken, Role: common.RoleCommonUser,
		Status: common.UserStatusEnabled, AffCode: "invoice-owner"}
	other := &model.User{Username: "invoice-other", AccessToken: &otherToken, Role: common.RoleCommonUser,
		Status: common.UserStatusEnabled, AffCode: "invoice-other"}
	require.NoError(t, model.DB.Create(owner).Error)
	require.NoError(t, model.DB.Create(other).Error)
	order := &model.TopUp{
		UserId: owner.Id, TradeNo: "invoice-alipay", Status: common.TopUpStatusSuccess,
		PaymentMethod: "alipay", PaymentProvider: model.PaymentProviderEpay, VerifiedPaidCents: 450,
	}
	require.NoError(t, model.DB.Create(order).Error)
	router := gin.New()
	router.POST("/self/invoices", middleware.UserAuth(), CreateRechargeInvoice)
	router.GET("/self/invoices/:invoice_id/pdf", middleware.UserAuth(), middleware.DisableCache(), DownloadRechargeInvoice)
	router.POST("/invoices/:invoice_id/issue", middleware.AdminAuth(), ReviewRechargeInvoice(true))
	run := func(method, url, auth, contentType string, payload []byte) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, url, bytes.NewReader(payload))
		if auth != "" {
			req.Header.Set("Authorization", "Bearer "+auth)
		}
		req.Header.Set("Content-Type", contentType)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		return response
	}
	application := []byte(fmt.Sprintf(`{"order_id":%d,"title":"测试抬头","tax_number":"TEST5","paid_cents":50000}`, order.Id))
	require.Equal(t, http.StatusNotFound, run("POST", "/self/invoices", otherToken, "application/json", application).Code)
	require.Equal(t, http.StatusOK, run("POST", "/self/invoices", ownerToken, "application/json", application).Code)
	var invoice model.RechargeInvoice
	require.NoError(t, model.DB.First(&invoice).Error)
	require.EqualValues(t, 450, invoice.PaidCents)
	url := fmt.Sprintf("/self/invoices/%d/pdf", invoice.Id)
	issue := fmt.Sprintf("/invoices/%d/issue?revision=1", invoice.Id)
	pdf := []byte("%PDF-1.7\n%%EOF\n")
	publish := func(token string, file []byte) *httptest.ResponseRecorder {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		part, err := form.CreatePart(textproto.MIMEHeader{
			"Content-Disposition": {`form-data; name="pdf"; filename="invoice.pdf"`},
			"Content-Type":        {"application/pdf"},
		})
		require.NoError(t, err)
		_, err = part.Write(file)
		require.NoError(t, err)
		require.NoError(t, form.Close())
		return run("POST", issue, token, form.FormDataContentType(), body.Bytes())
	}
	require.Equal(t, http.StatusNotFound, run("GET", url, ownerToken, "", nil).Code)
	require.Equal(t, http.StatusForbidden, publish(otherToken, pdf).Code)
	bad := publish(adminToken, []byte("<html></html>"))
	require.Contains(t, bad.Body.String(), `"success":false`)
	require.Equal(t, http.StatusOK, publish(adminToken, pdf).Code)
	require.NoError(t, model.DB.First(&invoice, invoice.Id).Error)
	assert.Equal(t, admin.Id, invoice.ReviewedBy)
	require.Equal(t, http.StatusUnauthorized, run("GET", url, "", "", nil).Code)
	require.Equal(t, http.StatusNotFound, run("GET", url, otherToken, "", nil).Code)
	require.Equal(t, http.StatusNotFound, run("GET", url, adminToken, "", nil).Code)
	response := run("GET", url, ownerToken, "", nil)
	require.Equal(t, http.StatusOK, response.Code)
	assert.Equal(t, pdf, response.Body.Bytes())
	assert.True(t, strings.HasPrefix(response.Header().Get("Content-Disposition"), "attachment;"))
	assert.Contains(t, response.Header().Get("Cache-Control"), "no-store")
}

func TestInvoiceManagementListsSeparateCustomerAndFinance(t *testing.T) {
	admin, token := setupAccessTokenAudit(t)
	require.NoError(t, model.DB.AutoMigrate(&model.TopUp{}, &model.RechargeInvoice{}))
	customerToken := "invoice-list-owner-token"
	customer := model.User{Username: "invoice-list-owner", AccessToken: &customerToken,
		Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AffCode: "invoice-list-owner"}
	require.NoError(t, model.DB.Create(&customer).Error)
	orders := []model.TopUp{
		{UserId: customer.Id, TradeNo: "EXAI-ELIGIBLE", Status: common.TopUpStatusSuccess, PaymentMethod: "alipay", PaymentProvider: model.PaymentProviderEpay},
		{UserId: customer.Id, TradeNo: "EXAI-SUBMITTED", Status: common.TopUpStatusSuccess, PaymentMethod: "wxpay", PaymentProvider: model.PaymentProviderEpay},
		{UserId: customer.Id, TradeNo: "EXAI-UNPAID", Status: common.TopUpStatusPending, PaymentMethod: "alipay", PaymentProvider: model.PaymentProviderEpay},
		{UserId: admin.Id, TradeNo: "EXAI-OTHER", Status: common.TopUpStatusSuccess, PaymentMethod: "wxpay", PaymentProvider: model.PaymentProviderEpay},
	}
	require.NoError(t, model.DB.Create(&orders).Error)
	require.NoError(t, model.RequestRechargeInvoice(customer.Id, orders[1].Id, "Sample Company", "TEST1"))
	require.NoError(t, model.RequestRechargeInvoice(admin.Id, orders[3].Id, "Other Company", "TEST2"))
	var otherInvoice model.RechargeInvoice
	require.NoError(t, model.DB.Where("top_up_id = ?", orders[3].Id).Take(&otherInvoice).Error)
	require.NoError(t, model.ReviewRechargeInvoice(otherInvoice.Id, otherInvoice.Revision, admin.Id, "Please check the details", nil, model.InvoicePaymentProof{}))

	router := gin.New()
	router.GET("/self/invoice-orders", middleware.UserAuth(), ListInvoiceOrders)
	router.GET("/invoices", middleware.AdminAuth(), ListRechargeInvoices(true))
	picker := auditRequest(router, http.MethodGet, "/self/invoice-orders", customerToken)
	require.Equal(t, http.StatusOK, picker.Code)
	assert.Contains(t, picker.Body.String(), "EXAI-ELIGIBLE")
	assert.NotContains(t, picker.Body.String(), "EXAI-SUBMITTED")
	assert.NotContains(t, picker.Body.String(), "EXAI-UNPAID")
	assert.NotContains(t, picker.Body.String(), "EXAI-OTHER")

	require.Equal(t, http.StatusForbidden, auditRequest(router, http.MethodGet, "/invoices", customerToken).Code)
	pending := auditRequest(router, http.MethodGet, "/invoices?status=pending", token)
	require.Equal(t, http.StatusOK, pending.Code)
	assert.Contains(t, pending.Body.String(), "EXAI-SUBMITTED")
	assert.NotContains(t, pending.Body.String(), "EXAI-OTHER")
	all := auditRequest(router, http.MethodGet, "/invoices", token)
	require.Equal(t, http.StatusOK, all.Code)
	assert.Contains(t, all.Body.String(), "EXAI-OTHER")
}
