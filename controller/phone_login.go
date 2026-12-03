package controller

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type phoneSMSRequest struct {
	Phone     string `json:"phone"`
	Code      string `json:"code"`
	FlowToken string `json:"flow_token"`
}

func writePhoneSMSError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, service.ErrPhoneSMSLimited):
		c.JSON(http.StatusTooManyRequests, gin.H{"success": false, "message": "Too many requests"})
	case errors.Is(err, service.ErrPhoneSMSUnavailable):
		common.ApiErrorT(c, "Please try again later.")
	default:
		common.ApiErrorT(c, "Verification code is incorrect or has expired")
	}
}

func PhoneLoginSend(c *gin.Context) {
	var request phoneSMSRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	writePhoneSMSChallenge(c, request.Phone, model.AuthFlowIntentLogin, service.AuthIdentity{})
}

func PhoneLogin(c *gin.Context) {
	var request phoneSMSRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	match, proof, err := service.VerifyPhoneSMS(c.Request.Context(), request.Phone, request.Code, request.FlowToken,
		model.AuthFlowIntentLogin, service.AuthIdentity{})
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	if _, err := model.ConsumeAuthFlow(request.FlowToken, match); err != nil {
		writePhoneSMSError(c, err)
		return
	}
	if proof.LoginUserID <= 0 || proof.LoginAuthVersion <= 0 {
		if common.RegisterEnabled && service.PhoneRegistrationEnabled() {
			var count int64
			err := model.DB.Model(&model.ExternalIdentityClaim{}).
				Where("provider = ? AND subject = ?", service.PhoneBindingProvider, proof.Subject).Count(&count).Error
			if err == nil && count == 0 {
				common.ApiErrorT(c, "This phone number is not registered. Sign up first.")
				return
			}
		}
		writePhoneSMSError(c, service.ErrPhoneSMSInvalid)
		return
	}
	user, err := model.GetSelfUserById(proof.LoginUserID)
	if err != nil || user.Status != common.UserStatusEnabled || user.Role != common.RoleCommonUser || user.AuthVersion != proof.LoginAuthVersion {
		writePhoneSMSError(c, service.ErrPhoneSMSInvalid)
		return
	}
	// Legacy bindings gain a contact number only after a fresh SMS proof.
	if err := service.StoreVerifiedPhoneContact(model.DB.WithContext(c.Request.Context()), user.Id, proof.Subject, request.Phone); err != nil {
		common.SysLog("Could not update the verified phone contact")
	}
	c.Set("login_method", "phone_sms")
	setupLogin(user, nil, c)
}

func PhoneBindingStatus(c *gin.Context) {
	identity, ok := phoneBindingIdentity(c)
	if !ok {
		return
	}
	var count int64
	if err := model.DB.Model(&model.ExternalIdentityClaim{}).
		Where("provider = ? AND user_id = ?", service.PhoneBindingProvider, identity.UserID).Count(&count).Error; err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	common.ApiSuccess(c, gin.H{"bound": count != 0})
}

func PhoneBindingSend(c *gin.Context) {
	identity, ok := phoneBindingIdentity(c)
	if !ok {
		return
	}
	var request phoneSMSRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	phone, _, err := service.PhoneSubject(request.Phone)
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	context, err := common.Marshal(service.AccountBindingContext{Provider: service.PhoneBindingProvider, Phone: phone})
	if err != nil {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return
	}
	if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAccountBind, Context: context}) == nil {
		return
	}
	writePhoneSMSChallenge(c, phone, model.AuthFlowIntentBind, identity)
}

func PhoneBind(c *gin.Context) {
	identity, ok := phoneBindingIdentity(c)
	if !ok {
		return
	}
	var request phoneSMSRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	match, proof, err := service.VerifyPhoneSMS(c.Request.Context(), request.Phone, request.Code, request.FlowToken,
		model.AuthFlowIntentBind, identity)
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	_, err = model.ConsumeAuthFlowWithAction(request.FlowToken, match, func(tx *gorm.DB, _ *model.AuthFlow) error {
		if err := model.ValidateAuthSessionWithTx(tx, identity); err != nil {
			return err
		}
		var user model.User
		if err := tx.Select("role").First(&user, identity.UserID).Error; err != nil {
			return err
		}
		if user.Role != common.RoleCommonUser {
			return service.ErrVerificationForbidden
		}
		if err := model.ClaimExternalIdentityWithTx(tx, service.PhoneBindingProvider, proof.Subject, identity.UserID); err != nil {
			return err
		}
		return service.StoreVerifiedPhoneContact(tx, identity.UserID, proof.Subject, request.Phone)
	})
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	recordUserSecurityAudit(c, identity.UserID, "user.binding_bind", map[string]any{"provider": service.PhoneBindingProvider, "success": true})
	common.ApiSuccess(c, gin.H{"bound": true})
}

func phoneBindingIdentity(c *gin.Context) (service.AuthIdentity, bool) {
	identity, ok := middleware.GetSessionAuthIdentity(c)
	if !ok || c.GetInt("role") != common.RoleCommonUser {
		writeSecurityOperationError(c, service.ErrVerificationForbidden)
		return service.AuthIdentity{}, false
	}
	if !service.PhoneSMSEnabled() {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return service.AuthIdentity{}, false
	}
	return identity, true
}

func writePhoneSMSChallenge(c *gin.Context, phone, intent string, identity service.AuthIdentity) {
	token, err := service.StartPhoneSMS(c.Request.Context(), phone, intent, c.ClientIP(), identity)
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"flow_token": token, "resend_after": service.PhoneSMSResendSeconds})
}
