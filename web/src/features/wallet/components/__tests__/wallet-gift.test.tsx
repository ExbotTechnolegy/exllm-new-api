import { render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { expect, it } from 'vitest'

import { WalletStatsCard } from '../wallet-stats-card'

it('shows the remaining gift within the total balance after spending', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: { en: { translation: {} } } })
  render(
    <I18nextProvider i18n={i18n}>
      <WalletStatsCard
        user={{
          id: 91,
          username: 'demo',
          group: 'default',
          quota: 57500000,
          remaining_gift_quota: 7500000,
          used_quota: 2500000,
          request_count: 1,
          aff_count: 0,
          aff_quota: 0,
          aff_history_quota: 0,
        }}
      />
    </I18nextProvider>
  )
  expect(screen.getByText('$115')).toBeTruthy()
  expect(screen.getByText('Gift balance included').textContent).toContain('$15')
})
