/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { TFunction } from 'i18next'

import type { SystemStatus } from '../types'

export function getRegistrationLegalDocuments(
  status: SystemStatus | null,
  t: TFunction
) {
  const agreementSections = status?.registration_agreement_sections ?? []
  const legalDocuments: { href: string; label: string }[] = []
  if (status?.user_agreement_enabled) {
    const termsHref = agreementSections.includes('terms')
      ? '/user-agreement#terms'
      : '/user-agreement'
    legalDocuments.push({ href: termsHref, label: t('Terms of Service') })
    for (const section of [
      { id: 'usage-policy', label: t('Usage Policy') },
      { id: 'supported-regions', label: t('Supported Countries and Regions') },
      { id: 'service-specific-terms', label: t('Service-Specific Terms') },
    ]) {
      if (agreementSections.includes(section.id)) {
        legalDocuments.push({
          href: `/user-agreement#${section.id}`,
          label: section.label,
        })
      }
    }
  }
  if (status?.privacy_policy_enabled) {
    legalDocuments.push({ href: '/privacy-policy', label: t('Privacy Policy') })
  }
  return legalDocuments
}
