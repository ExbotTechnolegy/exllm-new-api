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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { InvoiceManagement } from '../..'

function renderInvoiceManagement(role: number) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 8, username: 'invoice-test', role })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <InvoiceManagement />
    </QueryClientProvider>
  )
}

afterEach(() => useAuthStore.getState().auth.setUser(null))

test('a customer can switch an invoice application to personal without keeping a company tax number', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/invoice-orders')
        ? {
            total: 1,
            items: [
              {
                id: 38,
                trade_no: 'RECHARGE-38',
                payment_method: 'alipay',
                create_time: 1700000000,
              },
            ],
          }
        : { total: 0, items: [] },
    },
  }))
  const user = userEvent.setup()
  renderInvoiceManagement(ROLE.USER)

  expect(
    screen.getByRole('heading', { name: 'Invoice management' })
  ).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'My invoices' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Request invoice' }))
  expect(await screen.findByText('RECHARGE-38')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Select order' }))

  expect(
    await screen.findByRole('dialog', {
      name: 'Request invoice',
      description:
        'Finance will confirm the payment amount with the payment provider.',
    })
  ).toBeTruthy()
  expect(screen.getByRole('textbox', { name: 'Invoice title' })).toBeTruthy()
  await user.type(
    screen.getByRole('textbox', { name: 'Tax identification number' }),
    '186ABC123456789'
  )
  await user.click(screen.getByRole('radio', { name: 'Individual recipient' }))
  expect(
    screen.queryByRole('textbox', { name: 'Tax identification number' })
  ).toBeNull()
  await user.type(
    screen.getByRole('textbox', { name: 'Full name for invoice' }),
    'Sample User'
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Invoice recipient email' }),
    'recipient@example.com'
  )
  await user.click(
    screen.getByRole('button', { name: 'Submit invoice request' })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/api/user/topup/self/invoices', {
      order_id: 38,
      title: 'Sample User',
      tax_number: '',
      recipient_type: 'individual',
      recipient_email: 'recipient@example.com',
    })
  )
})

test('finance starts with pending applications and can switch to all applications', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { total: 0, items: [] } },
  })
  const user = userEvent.setup()
  renderInvoiceManagement(ROLE.ADMIN)

  expect(screen.queryByRole('button', { name: 'Request invoice' })).toBeNull()
  expect(
    screen.getByRole('tab', {
      name: 'Pending invoice requests',
      selected: true,
    })
  ).toBeTruthy()
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/api/user/topup/invoices', {
      params: { p: 1, page_size: 10, status: 'pending' },
    })
  )
  await user.click(screen.getByRole('tab', { name: 'All invoice requests' }))
  expect(
    screen.getByRole('tab', { name: 'All invoice requests', selected: true })
  ).toBeTruthy()
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/api/user/topup/invoices', {
      params: { p: 1, page_size: 10, status: undefined },
    })
  )
})
