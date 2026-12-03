package service

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"os"

	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

func phoneContactCipher() (cipher.AEAD, error) {
	key := os.Getenv("EXAI_PHONE_BINDING_KEY")
	if len(key) < 32 {
		return nil, ErrPhoneSMSUnavailable
	}
	derive := hmac.New(sha256.New, []byte(key))
	derive.Write([]byte("exai-phone-contact-encryption-v1"))
	block, err := aes.NewCipher(derive.Sum(nil))
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

// StoreVerifiedPhoneContact adds the number to its verified binding, without
// changing the subject used for account lookup or updating an existing number.
func StoreVerifiedPhoneContact(tx *gorm.DB, userID int, subject, rawPhone string) error {
	phone, phoneSubject, err := PhoneSubject(rawPhone)
	if err != nil {
		return err
	}
	if phoneSubject != subject {
		return ErrPhoneSMSInvalid
	}
	aead, err := phoneContactCipher()
	if err != nil {
		return err
	}
	sealed := aead.Seal(nil, nil, []byte(phone), []byte(subject))
	return tx.Model(&model.ExternalIdentityClaim{}).
		Where("provider = ? AND user_id = ? AND subject = ?", PhoneBindingProvider, userID, subject).
		Where("(phone_ciphertext IS NULL OR phone_ciphertext = '')").
		Update("phone_ciphertext", base64.RawURLEncoding.EncodeToString(sealed)).Error
}

// OpenPhoneContact is used by the admin user views after checking permissions.
func OpenPhoneContact(claim model.ExternalIdentityClaim) string {
	if claim.PhoneCiphertext == "" {
		return ""
	}
	aead, err := phoneContactCipher()
	if err != nil {
		return ""
	}
	sealed, err := base64.RawURLEncoding.DecodeString(claim.PhoneCiphertext)
	if err != nil {
		return ""
	}
	phone, err := aead.Open(nil, nil, sealed, []byte(claim.Subject))
	if err != nil || !phonePattern.Match(phone) {
		return ""
	}
	return string(phone)
}

func HasPhoneBinding(userID int) (bool, error) {
	var count int64
	err := model.DB.Model(&model.ExternalIdentityClaim{}).
		Where("provider = ? AND user_id = ?", PhoneBindingProvider, userID).Count(&count).Error
	return count != 0, err
}
