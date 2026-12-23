package controller

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"golang.org/x/sync/singleflight"
	"gorm.io/gorm"
)

// Keep the raw upload below the default 1 MiB proxy limit.
const maxInvoicePDFBytes = 900 * 1024

var invoiceTaxNumber = regexp.MustCompile(`^[A-Z0-9]{15,20}$`)
var invoiceMerchantReference = regexp.MustCompile(`^[A-Za-z0-9_-]{6,64}$`)
var invoiceEmails singleflight.Group

func validInvoiceEmail(email string) bool {
	if len(email) > 254 || strings.ContainsAny(email, ";\r\n\x00") {
		return false
	}
	address, err := mail.ParseAddress(email)
	_, domain, _ := strings.Cut(email, "@")
	return err == nil && address.Address == email && strings.Contains(domain, ".")
}

func invoiceError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "未找到对应记录"})
	case errors.Is(err, model.ErrInvoiceConflict):
		c.JSON(http.StatusConflict, gin.H{"success": false, "message": err.Error()})
	case errors.Is(err, model.ErrInvoiceIneligible), errors.Is(err, model.ErrInvoiceUnverified):
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": err.Error()})
	default:
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": "开票服务暂不可用，请稍后重试"})
	}
}

func CreateRechargeInvoice(c *gin.Context) {
	var req struct {
		OrderID int `json:"order_id"`
		model.InvoiceApplicant
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if err := c.ShouldBindJSON(&req); err != nil || req.OrderID <= 0 {
		common.ApiErrorMsg(c, "请选择有效的充值订单")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	if req.Title == "" || utf8.RuneCountInString(req.Title) > 160 || strings.ContainsAny(req.Title, "\x00\r\n") {
		common.ApiErrorMsg(c, "请填写有效的发票抬头")
		return
	}
	req.RecipientEmail = strings.TrimSpace(req.RecipientEmail)
	if !validInvoiceEmail(req.RecipientEmail) {
		common.ApiErrorMsg(c, "请填写有效的接收邮箱")
		return
	}
	switch req.RecipientType {
	case model.InvoiceRecipientCompany:
		req.TaxNumber = strings.ToUpper(strings.TrimSpace(req.TaxNumber))
		if !invoiceTaxNumber.MatchString(req.TaxNumber) {
			common.ApiErrorMsg(c, "企业税号须为 15 至 20 位字母或数字")
			return
		}
	case model.InvoiceRecipientIndividual:
		req.TaxNumber = ""
	default:
		common.ApiErrorMsg(c, "请选择企业或个人抬头")
		return
	}
	if err := model.RequestRechargeInvoice(c.GetInt("id"), req.OrderID, req.InvoiceApplicant); err != nil {
		invoiceError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func ListRechargeInvoices(admin bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		page := common.GetPageQuery(c)
		invoices, total, err := model.ListRechargeInvoices(c.GetInt("id"), admin, c.Query("status") == model.InvoicePending, page)
		if err != nil {
			invoiceError(c, err)
			return
		}
		page.SetTotal(int(total))
		page.SetItems(invoices)
		common.ApiSuccess(c, page)
	}
}

func ListInvoiceOrders(c *gin.Context) {
	page := common.GetPageQuery(c)
	tradeNo := strings.TrimSpace(c.Query("trade_no"))
	if len(tradeNo) > 255 {
		common.ApiErrorMsg(c, "订单号过长")
		return
	}
	orders, total, err := model.ListInvoiceOrders(c.GetInt("id"), tradeNo, page)
	if err != nil {
		invoiceError(c, err)
		return
	}
	page.SetTotal(int(total))
	page.SetItems(orders)
	common.ApiSuccess(c, page)
}

func ReviewRechargeInvoice(issue bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, _ := strconv.Atoi(c.Param("invoice_id"))
		revision, _ := strconv.Atoi(c.Query("revision"))
		if id <= 0 || revision <= 0 {
			common.ApiErrorMsg(c, "无效的申请编号或版本")
			return
		}
		var pdf []byte
		var reason string
		var proof model.InvoicePaymentProof
		if issue {
			const maxFormBytes = maxInvoicePDFBytes + 8*1024
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxFormBytes)
			if err := c.Request.ParseMultipartForm(maxFormBytes); err != nil {
				common.ApiErrorMsg(c, "请上传不超过 900 KB 的 PDF 发票")
				return
			}
			defer c.Request.MultipartForm.RemoveAll()
			file, header, err := c.Request.FormFile("pdf")
			if err != nil {
				common.ApiErrorMsg(c, "请上传 PDF 发票")
				return
			}
			defer file.Close()
			contentType, _, _ := mime.ParseMediaType(header.Header.Get("Content-Type"))
			pdfBody, err := io.ReadAll(io.LimitReader(file, maxInvoicePDFBytes+1))
			if err != nil || len(pdfBody) > maxInvoicePDFBytes || contentType != "application/pdf" ||
				!bytes.HasPrefix(pdfBody, []byte("%PDF-")) || !bytes.HasSuffix(bytes.TrimSpace(pdfBody), []byte("%%EOF")) {
				common.ApiErrorMsg(c, "请上传不超过 900 KB 的 PDF 发票")
				return
			}
			pdf = pdfBody
			proof.Amount = strings.TrimSpace(c.Request.PostFormValue("paid_amount"))
			proof.Reference = strings.TrimSpace(c.Request.PostFormValue("payment_reference"))
			if proof.Reference != "" && !invoiceMerchantReference.MatchString(proof.Reference) {
				common.ApiErrorMsg(c, "请填写有效的商户交易号")
				return
			}
		} else {
			var req struct {
				Reason string `json:"reason"`
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
			if err := c.ShouldBindJSON(&req); err != nil {
				common.ApiErrorMsg(c, "请填写退回原因")
				return
			}
			reason = strings.TrimSpace(req.Reason)
			if reason == "" || strings.ContainsRune(reason, 0) || utf8.RuneCountInString(reason) > 300 {
				common.ApiErrorMsg(c, "退回原因须为 1 至 300 字")
				return
			}
		}
		if err := model.ReviewRechargeInvoice(id, revision, c.GetInt("id"), reason, pdf, proof); err != nil {
			invoiceError(c, err)
			return
		}
		if issue {
			// Issuance has committed. A mail failure can be retried without reissuing the PDF.
			err := sendRechargeInvoiceEmail(id, revision)
			if err != nil {
				common.SysError(common.LogText("Failed to email invoice %d", id))
			}
			common.ApiSuccess(c, gin.H{"email_sent": err == nil})
			return
		}
		common.ApiSuccess(c, nil)
	}
}

func sendRechargeInvoiceEmail(id, revision int) error {
	invoice, err := model.GetRechargeInvoiceForEmail(id, revision)
	if err != nil {
		return err
	}
	if !validInvoiceEmail(invoice.RecipientEmail) || len(invoice.PDF) == 0 {
		return errors.New("missing invoice PDF or invalid recipient")
	}
	_, err, _ = invoiceEmails.Do(fmt.Sprintf("%d:%d", id, revision), func() (any, error) {
		lang := model.GetUserLanguage(invoice.UserId)
		if lang == "" && common.DefaultLanguage == "" {
			lang = i18n.LangZhCN
		}
		subject := i18n.Translate(lang, i18n.MsgEmailInvoiceSubject, map[string]any{"SystemName": common.SystemName})
		content := i18n.Translate(lang, i18n.MsgEmailInvoiceBody)
		return nil, common.SendEmailWithPDF(subject, invoice.RecipientEmail, content, fmt.Sprintf("invoice-%d.pdf", id), invoice.PDF)
	})
	return err
}

func ResendRechargeInvoice(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("invoice_id"))
	revision, _ := strconv.Atoi(c.Query("revision"))
	if id <= 0 || revision <= 0 {
		common.ApiErrorT(c, "Invalid request")
		return
	}
	if err := sendRechargeInvoiceEmail(id, revision); err != nil {
		common.ApiErrorT(c, "Failed to email the invoice.")
		return
	}
	common.ApiSuccess(c, nil)
}

func DownloadRechargeInvoice(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("invoice_id"))
	pdf, err := model.GetRechargeInvoicePDF(id, c.GetInt("id"))
	if err != nil {
		invoiceError(c, err)
		return
	}
	if len(pdf) == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=invoice-%d.pdf", id))
	c.Data(http.StatusOK, "application/pdf", pdf)
}
