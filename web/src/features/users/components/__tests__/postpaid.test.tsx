import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { it, expect, vi, afterEach } from 'vitest'

import { api } from '@/lib/api'

import { PostpaidPanel } from '../postpaid-panel'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('shows only available credit, outstanding debt and current month usage in the customer wallet', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: { en: { translation: {} } } })
  const client = new QueryClient()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        limit: 5000000,
        debt: 1000000,
        held: 500000,
        available: 3500000,
        this_month: 1500000,
        last_month: 500000,
      },
    },
  })
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <PostpaidPanel selfId={23} />
      </QueryClientProvider>
    </I18nextProvider>
  )
  const labels = await screen.findAllByRole('term')
  expect(labels.map((label) => label.textContent)).toEqual([
    'Available credit',
    'Outstanding balance',
    'Postpaid this month',
  ])
  expect(
    screen.getAllByRole('definition').map((item) => item.textContent)
  ).toEqual(['$7', '$2', '$3'])
  expect(screen.queryByRole('button')).toBeNull()
  client.clear()
})

it('blocks excess payments and records the partial receipt against the selected account', async () => {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: {} } },
    initAsync: false,
  })
  const client = new QueryClient()
  const account = {
    limit: 5000000,
    debt: 1000000,
    held: 0,
    available: 4000000,
    this_month: 1000000,
    last_month: 0,
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: account },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <PostpaidPanel userId={23} />
      </QueryClientProvider>
    </I18nextProvider>
  )
  await user.click(
    await screen.findByRole('button', { name: 'Record payment' })
  )
  const amount = await screen.findByRole('spinbutton')
  await user.type(amount, '3')
  await user.type(screen.getByLabelText('Payment reference'), 'R123')
  await user.click(screen.getByRole('button', { name: 'Confirm' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
  await user.clear(amount)
  await user.type(amount, '1')
  await user.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/api/user/23/postpaid', {
      action: 'receipt',
      amount: 500000,
      reference: 'R123',
    })
  )
  client.clear()
})
