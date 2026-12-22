package service

import (
	"context"
	"errors"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	openapi "github.com/alibabacloud-go/darabonba-openapi/v2/utils"
	pnvs "github.com/alibabacloud-go/dypnsapi-20170525/v3/client"
	"github.com/alibabacloud-go/tea/dara"
	"github.com/alibabacloud-go/tea/tea"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	PhoneSMSValidity             = 5 * time.Minute
	phoneProviderIntervalSeconds = 1
	phoneSMSMaxAttempts          = 5
	PhoneBindingProvider         = model.ExternalIdentityProviderEXAIPhone
)

var (
	ErrPhoneSMSUnavailable        = errors.New("phone SMS is unavailable")
	ErrPhoneSMSProviderFrequency  = errors.New("SMS provider frequency limit")
	ErrPhoneSMSProviderDailyLimit = errors.New("SMS provider daily limit")
	ErrPhoneSMSInvalid            = errors.New("phone SMS verification failed")
	phonePattern                  = regexp.MustCompile(`^1[3-9][0-9]{9}$`)
	phoneCodePattern              = regexp.MustCompile(`^[0-9]{6}$`)
)

// The digest is stable for the life of the binding and contains no raw phone
// number. The key is independent of session-signing and Aliyun credentials.
func PhoneSubject(phone string) (string, string, error) {
	phone = strings.TrimPrefix(strings.TrimSpace(phone), "+86")
	if !phonePattern.MatchString(phone) {
		return "", "", ErrPhoneSMSInvalid
	}
	key := os.Getenv("EXAI_PHONE_BINDING_KEY")
	if len(key) < 32 {
		return "", "", ErrPhoneSMSUnavailable
	}
	return phone, common.GenerateHMACWithKey([]byte(key), "exai-phone-v1:+86"+phone), nil
}

func PhoneSMSEnabled() bool {
	return os.Getenv("EXAI_PHONE_LOGIN_ENABLED") == "true" &&
		len(os.Getenv("EXAI_PHONE_BINDING_KEY")) >= 32 &&
		strings.TrimSpace(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_ID")) != "" &&
		strings.TrimSpace(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET")) != "" &&
		common.RedisEnabled && common.RDB != nil
}

func PhoneRegistrationEnabled() bool {
	return os.Getenv("EXAI_PHONE_REGISTER_ENABLED") == "true" && PhoneSMSEnabled()
}

type PhoneSMSVerification struct {
	Subject          string `json:"subject"`
	LoginUserID      int    `json:"login_user_id,omitempty"`
	LoginAuthVersion int64  `json:"login_auth_version,omitempty"`
}

func canLoginWithPhone(user *model.User) bool {
	return user.Status == common.UserStatusEnabled &&
		(user.Role == common.RoleCommonUser || user.Role == common.RoleAdminUser)
}

func (proof PhoneSMSVerification) MatchesLoginUser(user *model.User) bool {
	return user != nil && proof.LoginUserID > 0 && proof.LoginUserID == user.Id &&
		proof.LoginAuthVersion > 0 && proof.LoginAuthVersion == user.AuthVersion &&
		canLoginWithPhone(user)
}

type phoneSMSChallenge struct {
	PhoneSMSVerification
	OutID    string       `json:"out_id"`
	Attempts int          `json:"attempts"`
	Checking bool         `json:"checking"`
	Identity AuthIdentity `json:"identity"`
}

type phoneSMSProvider interface {
	send(context.Context, string, string, string) error
	check(context.Context, string, string, string) bool
}

type aliyunPhoneSMS struct{ client *pnvs.Client }

func newAliyunPhoneSMS() (aliyunPhoneSMS, error) {
	client, err := pnvs.NewClient(&openapi.Config{
		AccessKeyId:     dara.String(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_ID")),
		AccessKeySecret: dara.String(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET")),
		Endpoint:        dara.String("dypnsapi.aliyuncs.com"),
		Protocol:        dara.String("https"),
	})
	if err != nil {
		return aliyunPhoneSMS{}, ErrPhoneSMSUnavailable
	}
	return aliyunPhoneSMS{client: client}, nil
}

func (provider aliyunPhoneSMS) send(ctx context.Context, phone, outID, template string) error {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	res, err := provider.client.SendSmsVerifyCodeWithContext(ctx, &pnvs.SendSmsVerifyCodeRequest{
		PhoneNumber: dara.String(phone), CountryCode: dara.String("86"), OutId: dara.String(outID),
		SignName: dara.String("恒创联众"), TemplateCode: dara.String(template),
		TemplateParam: dara.String(`{"code":"##code##","min":"5"}`),
		CodeType:      dara.Int64(1), CodeLength: dara.Int64(6), ValidTime: dara.Int64(int64(PhoneSMSValidity / time.Second)),
		Interval: dara.Int64(phoneProviderIntervalSeconds), DuplicatePolicy: dara.Int64(1),
		ReturnVerifyCode: dara.Bool(false), AutoRetry: dara.Int64(0),
	}, &dara.RuntimeOptions{})
	if err != nil {
		var sdkErr *tea.SDKError
		var daraErr *dara.SDKError
		switch {
		case errors.As(err, &sdkErr):
			return phoneSMSSendError(dara.StringValue(sdkErr.Code))
		case errors.As(err, &daraErr):
			return phoneSMSSendError(dara.StringValue(daraErr.Code))
		default:
			return ErrPhoneSMSUnavailable
		}
	}
	if res == nil || res.Body == nil {
		return ErrPhoneSMSUnavailable
	}
	if !dara.BoolValue(res.Body.Success) || dara.StringValue(res.Body.Code) != "OK" {
		return phoneSMSSendError(dara.StringValue(res.Body.Code))
	}
	return nil
}

func phoneSMSSendError(code string) error {
	switch code {
	case "FREQUENCY_FAIL", "biz.FREQUENCY":
		return ErrPhoneSMSProviderFrequency
	case "BUSINESS_LIMIT_CONTROL":
		return ErrPhoneSMSProviderDailyLimit
	case "isv.BUSINESS_LIMIT_CONTROL", "LimitExceeded.SmsCode":
		return ErrPhoneSMSProviderFrequency
	default:
		return ErrPhoneSMSUnavailable
	}
}

func (provider aliyunPhoneSMS) check(ctx context.Context, phone, outID, code string) bool {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	res, err := provider.client.CheckSmsVerifyCodeWithContext(ctx, &pnvs.CheckSmsVerifyCodeRequest{
		PhoneNumber: dara.String(phone), CountryCode: dara.String("86"), OutId: dara.String(outID), VerifyCode: dara.String(code),
	}, &dara.RuntimeOptions{})
	return err == nil && res != nil && res.Body != nil && res.Body.Success != nil && *res.Body.Success &&
		res.Body.Code != nil && *res.Body.Code == "OK" && res.Body.Model != nil &&
		res.Body.Model.OutId != nil && *res.Body.Model.OutId == outID &&
		res.Body.Model.VerifyResult != nil && *res.Body.Model.VerifyResult == "PASS"
}

func StartPhoneSMS(ctx context.Context, rawPhone, intent string, identity AuthIdentity) (string, error) {
	if !PhoneSMSEnabled() {
		return "", ErrPhoneSMSUnavailable
	}
	provider, err := newAliyunPhoneSMS()
	if err != nil {
		return "", err
	}
	return startPhoneSMS(ctx, provider, rawPhone, intent, identity)
}

func startPhoneSMS(ctx context.Context, provider phoneSMSProvider, rawPhone, intent string, identity AuthIdentity) (string, error) {
	phone, subject, err := PhoneSubject(rawPhone)
	if err != nil {
		return "", err
	}
	template := "100001"
	verification := PhoneSMSVerification{Subject: subject}
	if intent == model.AuthFlowIntentBind {
		template = "100004"
	} else if intent == model.AuthFlowIntentLogin {
		var claim model.ExternalIdentityClaim
		err := model.DB.Where("provider = ? AND subject = ?", PhoneBindingProvider, subject).First(&claim).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return "", ErrPhoneSMSUnavailable
		}
		if err == nil {
			var user model.User
			err = model.DB.Select("id", "role", "status", "auth_version").First(&user, claim.UserId).Error
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return "", ErrPhoneSMSUnavailable
			}
			if err == nil && canLoginWithPhone(&user) {
				verification.LoginUserID, verification.LoginAuthVersion = user.Id, user.AuthVersion
			}
		}
	}
	expiresAt := time.Now().Add(PhoneSMSValidity)
	outID := uuid.NewString()
	if err := provider.send(ctx, phone, outID, template); err != nil {
		return "", err
	}
	payload, err := common.Marshal(phoneSMSChallenge{PhoneSMSVerification: verification, OutID: outID, Identity: identity})
	if err != nil {
		return "", ErrPhoneSMSUnavailable
	}
	token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
		Purpose: model.AuthFlowPurposePhoneSMS, Intent: intent, UserId: identity.UserID, SessionId: identity.SessionID,
		Payload: string(payload), ExpiresAt: expiresAt,
	})
	return token, err
}

func VerifyPhoneSMS(ctx context.Context, rawPhone, code, token, intent string, identity AuthIdentity) (model.AuthFlowMatch, PhoneSMSVerification, error) {
	if !PhoneSMSEnabled() {
		return model.AuthFlowMatch{}, PhoneSMSVerification{}, ErrPhoneSMSUnavailable
	}
	provider, err := newAliyunPhoneSMS()
	if err != nil {
		return model.AuthFlowMatch{}, PhoneSMSVerification{}, err
	}
	return verifyPhoneSMS(ctx, provider, rawPhone, code, token, intent, identity)
}

func verifyPhoneSMS(ctx context.Context, provider phoneSMSProvider, rawPhone, code, token, intent string, identity AuthIdentity) (model.AuthFlowMatch, PhoneSMSVerification, error) {
	match := model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS, Intent: intent, UserId: identity.UserID, SessionId: identity.SessionID}
	phone, subject, err := PhoneSubject(rawPhone)
	if err != nil || !phoneCodePattern.MatchString(code) || len(token) != 43 {
		return match, PhoneSMSVerification{}, ErrPhoneSMSInvalid
	}
	flow, err := model.GetAuthFlow(token, match)
	if err != nil {
		return match, PhoneSMSVerification{}, ErrPhoneSMSInvalid
	}
	var challenge phoneSMSChallenge
	if common.UnmarshalJsonStr(flow.Payload, &challenge) != nil || challenge.Subject != subject ||
		challenge.Identity != identity || challenge.Checking || challenge.Attempts >= phoneSMSMaxAttempts {
		return match, PhoneSMSVerification{}, ErrPhoneSMSInvalid
	}
	challenge.Attempts++
	challenge.Checking = true
	busy, err := common.Marshal(challenge)
	if err != nil {
		return match, PhoneSMSVerification{}, ErrPhoneSMSUnavailable
	}
	acquired, err := model.UpdateAuthFlowPayload(token, match, flow.Payload, string(busy))
	if err != nil || !acquired {
		return match, PhoneSMSVerification{}, ErrPhoneSMSInvalid
	}
	if !provider.check(ctx, phone, challenge.OutID, code) {
		challenge.Checking = false
		retry, err := common.Marshal(challenge)
		if err != nil {
			return match, PhoneSMSVerification{}, ErrPhoneSMSUnavailable
		}
		_, _ = model.UpdateAuthFlowPayload(token, match, string(busy), string(retry))
		return match, PhoneSMSVerification{}, ErrPhoneSMSInvalid
	}
	return match, challenge.PhoneSMSVerification, nil
}
