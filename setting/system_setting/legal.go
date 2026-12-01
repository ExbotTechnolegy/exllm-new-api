package system_setting

import (
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

type LegalSettings struct {
	UserAgreement string `json:"user_agreement"`
	PrivacyPolicy string `json:"privacy_policy"`
}

var defaultLegalSettings LegalSettings

func init() {
	config.GlobalConfig.Register("legal", &defaultLegalSettings)
}

func GetLegalSettings() *LegalSettings {
	return &defaultLegalSettings
}

func (settings LegalSettings) RegistrationAgreementSections() []string {
	sections := []string{}
	for _, id := range []string{"terms", "usage-policy", "supported-regions", "service-specific-terms"} {
		if strings.Contains(settings.UserAgreement, `<a id="`+id+`"></a>`) {
			sections = append(sections, id)
		}
	}
	return sections
}

func (settings LegalSettings) RequiresRegistrationConsent() bool {
	return strings.TrimSpace(settings.UserAgreement) != "" ||
		strings.TrimSpace(settings.PrivacyPolicy) != ""
}
