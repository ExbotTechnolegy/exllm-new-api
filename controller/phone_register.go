package controller

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type phoneRegistrationRequest struct {
	phoneSMSRequest
	AgreedToLegalTerms bool   `json:"agreed_to_legal_terms"`
	AffCode            string `json:"aff_code"`
}

func allowPhoneRegistration(c *gin.Context, agreed bool) bool {
	if !common.RegisterEnabled {
		common.ApiErrorT(c, "New user registration has been disabled by administrator")
		return false
	}
	if !service.PhoneRegistrationEnabled() {
		writePhoneSMSError(c, service.ErrPhoneSMSUnavailable)
		return false
	}
	if registrationConsentRequired() && !agreed {
		common.ApiErrorI18n(c, i18n.MsgUserConsentRequired)
		return false
	}
	return true
}

func PhoneRegisterSend(c *gin.Context) {
	var request phoneRegistrationRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if allowPhoneRegistration(c, request.AgreedToLegalTerms) {
		writePhoneSMSChallenge(c, request.Phone, model.AuthFlowIntentRegister, service.AuthIdentity{})
	}
}

func PhoneRegister(c *gin.Context) {
	var request phoneRegistrationRequest
	if common.DecodeJson(c.Request.Body, &request) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !allowPhoneRegistration(c, request.AgreedToLegalTerms) {
		return
	}
	match, proof, err := service.VerifyPhoneSMS(c.Request.Context(), request.Phone, request.Code, request.FlowToken,
		model.AuthFlowIntentRegister, service.AuthIdentity{})
	if err != nil {
		writePhoneSMSError(c, err)
		return
	}
	if !allowPhoneRegistration(c, request.AgreedToLegalTerms) {
		return
	}
	user, err := createPhoneRegistration(c, request.FlowToken, match, proof.Subject, request.Phone, request.AffCode)
	if err != nil {
		if errors.Is(err, model.ErrExternalIdentityAlreadyClaimed) {
			common.ApiErrorT(c, "This phone number is already linked. Sign in to your existing account.")
			return
		}
		if errors.Is(err, model.ErrPhoneRegistrationCodeBeforeDeletion) || errors.Is(err, model.ErrAuthFlowExpired) || errors.Is(err, model.ErrAuthFlowConsumed) || errors.Is(err, model.ErrAuthFlowInvalid) {
			writePhoneSMSError(c, err)
			return
		}
		common.ApiErrorT(c, "Failed to create account")
		return
	}
	c.Set("login_method", model.LoginMethodPhoneSMS)
	setupLogin(user, nil, c)
}

func createPhoneRegistration(c *gin.Context, token string, match model.AuthFlowMatch, subject, phone, affCode string) (*model.User, error) {
	inviterID, _ := model.GetUserIdByAffCode(affCode)
	username := "user_" + common.GetRandomString(15)
	user := model.User{
		Username: username, DisplayName: username, InviterId: inviterID, Role: common.RoleCommonUser,
	}
	_, err := model.ConsumeAuthFlowWithAction(token, match, func(tx *gorm.DB, flow *model.AuthFlow) error {
		if err := user.InsertWithTx(tx, inviterID); err != nil {
			return err
		}
		if err := model.ClaimPhoneIdentityForRegistrationWithTx(tx, subject, user.Id, flow.ExpiresAt.Add(-service.PhoneSMSValidity)); err != nil {
			return err
		}
		if err := service.StoreVerifiedPhoneContact(tx, user.Id, subject, phone); err != nil {
			return err
		}
		if constant.GenerateDefaultToken {
			token, err := newRegistrationToken(c, &user)
			if err != nil {
				return err
			}
			return tx.Create(token).Error
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	user.FinishInsert(inviterID)
	return &user, nil
}
