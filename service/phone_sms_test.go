package service

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/require"
)

type testPhoneSMSProvider struct {
	pass   bool
	checks int
	sends  int
	outID  string
}

func (provider *testPhoneSMSProvider) send(_ context.Context, _, outID, _ string) error {
	provider.sends++
	provider.outID = outID
	return nil
}

func (provider *testPhoneSMSProvider) check(_ context.Context, _, outID, code string) bool {
	provider.checks++
	return provider.pass && outID == provider.outID && code == "000001"
}

func TestPhoneSMSLoginAfterPromotion(t *testing.T) {
	user := setupAuthSessionTestDB(t)
	t.Setenv("EXAI_PHONE_BINDING_KEY", "test-key-not-used-outside-this-test")
	const phone = "19900000000"
	_, subject, err := PhoneSubject(phone)
	require.NoError(t, err)
	require.NoError(t, model.DB.AutoMigrate(&model.ExternalIdentityClaim{}, &model.TwoFA{}, &model.PasskeyCredential{}))
	require.NoError(t, model.DB.Create(&model.ExternalIdentityClaim{
		Provider: PhoneBindingProvider, Subject: subject, UserId: user.Id,
	}).Error)

	provider := &testPhoneSMSProvider{pass: true}
	requestCode := func() PhoneSMSVerification {
		t.Helper()
		token, err := startPhoneSMS(t.Context(), provider, phone, model.AuthFlowIntentLogin, AuthIdentity{})
		require.NoError(t, err)
		match, proof, err := verifyPhoneSMS(t.Context(), provider, phone, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
		require.NoError(t, err)
		_, err = model.ConsumeAuthFlow(token, match)
		require.NoError(t, err)
		return proof
	}
	before := requestCode()
	require.True(t, before.MatchesLoginUser(user))
	user.Role = common.RoleAdminUser
	require.NoError(t, user.Update(false))
	require.False(t, before.MatchesLoginUser(user))

	after := requestCode()
	require.True(t, after.MatchesLoginUser(user))
	require.NoError(t, model.DB.Create(&model.TwoFA{UserId: user.Id, IsEnabled: true}).Error)
	challenge, err := StartLoginVerification(user, model.LoginMethodPhoneSMS, nil)
	require.NoError(t, err)
	require.NotNil(t, challenge)
	require.True(t, challenge.RequireVerification)

	user.Role = common.RoleRootUser
	require.NoError(t, user.Update(false))
	require.Zero(t, requestCode().LoginUserID)
}

func TestPhoneSMSFlowEnforcesPurposeExpiryAndOneTimeUse(t *testing.T) {
	setupAuthSessionTestDB(t)
	t.Setenv("EXAI_PHONE_BINDING_KEY", "test-key-not-used-outside-this-test")
	ctx := context.Background()
	// Synthetic test data. The provider is a local fake and sends no SMS.
	const number = "19900000000"
	_, subject, err := PhoneSubject(number)
	require.NoError(t, err)
	_, prefixedSubject, err := PhoneSubject("+86" + number)
	require.NoError(t, err)
	require.Equal(t, subject, prefixedSubject)
	require.NotContains(t, subject, number)

	newFlow := func() string {
		t.Helper()
		payload, err := common.Marshal(phoneSMSChallenge{
			PhoneSMSVerification: PhoneSMSVerification{Subject: subject, LoginUserID: 7, LoginAuthVersion: 2},
			OutID:                "test-reference",
		})
		require.NoError(t, err)
		token, _, err := model.CreateAuthFlow(model.AuthFlowCreate{
			Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentLogin,
			Payload: string(payload), ExpiresAt: time.Now().Add(PhoneSMSValidity),
		})
		require.NoError(t, err)
		return token
	}
	token := newFlow()
	provider := &testPhoneSMSProvider{pass: true, outID: "test-reference"}
	_, _, err = verifyPhoneSMS(ctx, provider, number, "000001", token, model.AuthFlowIntentBind, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Zero(t, provider.checks)

	for range phoneSMSMaxAttempts {
		_, _, err := verifyPhoneSMS(ctx, provider, number, "000000", token, model.AuthFlowIntentLogin, AuthIdentity{})
		require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	}
	_, _, err = verifyPhoneSMS(ctx, provider, number, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Equal(t, phoneSMSMaxAttempts, provider.checks)

	token = newFlow()
	match, proof, err := verifyPhoneSMS(ctx, provider, number, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
	require.NoError(t, err)
	require.Equal(t, 7, proof.LoginUserID)
	require.Equal(t, int64(2), proof.LoginAuthVersion)
	_, err = model.ConsumeAuthFlow(token, match)
	require.NoError(t, err)
	_, _, err = verifyPhoneSMS(ctx, provider, number, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)

	token = newFlow()
	flow, err := model.GetAuthFlow(token, model.AuthFlowMatch{Purpose: model.AuthFlowPurposePhoneSMS})
	require.NoError(t, err)
	require.NoError(t, model.DB.Model(flow).Update("expires_at", time.Now().Add(-time.Minute)).Error)
	_, _, err = verifyPhoneSMS(ctx, provider, number, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Equal(t, phoneSMSMaxAttempts+1, provider.checks)
}

func TestPhoneRegistrationSMSRejectsWrongExpiredAndUsedCodes(t *testing.T) {
	setupAuthSessionTestDB(t)
	t.Setenv("EXAI_PHONE_BINDING_KEY", "test-key-not-used-outside-this-test")
	const phone = "19900000000"
	_, subject, err := PhoneSubject(phone)
	require.NoError(t, err)
	payload, err := common.Marshal(phoneSMSChallenge{
		PhoneSMSVerification: PhoneSMSVerification{Subject: subject},
		OutID:                "test-reference",
	})
	require.NoError(t, err)
	token, flow, err := model.CreateAuthFlow(model.AuthFlowCreate{
		Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister,
		Payload: string(payload), ExpiresAt: time.Now().Add(PhoneSMSValidity),
	})
	require.NoError(t, err)
	provider := &testPhoneSMSProvider{pass: true, outID: "test-reference"}
	ctx := context.Background()

	_, _, err = verifyPhoneSMS(ctx, provider, phone, "000001", token, model.AuthFlowIntentLogin, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Zero(t, provider.checks)

	_, _, err = verifyPhoneSMS(ctx, provider, phone, "000000", token, model.AuthFlowIntentRegister, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Equal(t, 1, provider.checks)

	require.NoError(t, model.DB.Model(flow).Update("expires_at", time.Now().Add(-time.Minute)).Error)
	_, _, err = verifyPhoneSMS(ctx, provider, phone, "000001", token, model.AuthFlowIntentRegister, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Equal(t, 1, provider.checks)

	token, _, err = model.CreateAuthFlow(model.AuthFlowCreate{
		Purpose: model.AuthFlowPurposePhoneSMS, Intent: model.AuthFlowIntentRegister,
		Payload: string(payload), ExpiresAt: time.Now().Add(PhoneSMSValidity),
	})
	require.NoError(t, err)
	match, proof, err := verifyPhoneSMS(ctx, provider, phone, "000001", token, model.AuthFlowIntentRegister, AuthIdentity{})
	require.NoError(t, err)
	require.Equal(t, subject, proof.Subject)
	_, err = model.ConsumeAuthFlow(token, match)
	require.NoError(t, err)
	_, _, err = verifyPhoneSMS(ctx, provider, phone, "000001", token, model.AuthFlowIntentRegister, AuthIdentity{})
	require.ErrorIs(t, err, ErrPhoneSMSInvalid)
	require.Equal(t, 2, provider.checks)
}

func TestPhoneSMSSendAllowsConsecutiveVerifiedRequests(t *testing.T) {
	setupAuthSessionTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.ExternalIdentityClaim{}))
	t.Setenv("EXAI_PHONE_BINDING_KEY", "test-key-not-used-outside-this-test")
	provider := &testPhoneSMSProvider{}
	for _, intent := range []string{model.AuthFlowIntentRegister, model.AuthFlowIntentLogin, model.AuthFlowIntentBind} {
		var previous string
		for range 2 {
			token, err := startPhoneSMS(t.Context(), provider, "19900000000", intent, AuthIdentity{})
			require.NoError(t, err)
			require.NotEmpty(t, token)
			require.NotEqual(t, previous, token)
			previous = token
		}
	}
	require.Equal(t, 6, provider.sends)
}

func TestPhoneSMSProviderLimitsAreDistinguished(t *testing.T) {
	require.ErrorIs(t, phoneSMSSendError("FREQUENCY_FAIL"), ErrPhoneSMSProviderFrequency)
	require.ErrorIs(t, phoneSMSSendError("isv.BUSINESS_LIMIT_CONTROL"), ErrPhoneSMSProviderFrequency)
	require.ErrorIs(t, phoneSMSSendError("BUSINESS_LIMIT_CONTROL"), ErrPhoneSMSProviderDailyLimit)
	require.ErrorIs(t, phoneSMSSendError("INVALID_PARAMETERS"), ErrPhoneSMSUnavailable)
}
