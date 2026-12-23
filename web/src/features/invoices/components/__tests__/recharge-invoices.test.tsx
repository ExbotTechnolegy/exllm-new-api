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
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, assert, expect, test, vi } from 'vitest'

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

const invoice = {
  id: 3,
  revision: 2,
  paid_cents: 450,
  trade_no: 'RECHARGE-3',
  title: 'Example',
  recipient_email: 'finance@example.com',
  status: 'issued',
}

test('finance can retry a failed invoice email only after confirming its saved address', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        total: 2,
        items: [invoice, { ...invoice, id: 4, recipient_email: undefined }],
      },
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce({ data: { success: false } })
    .mockResolvedValueOnce({ data: { success: true } })
  renderInvoiceManagement(ROLE.ADMIN)
  await user.click(screen.getByRole('tab', { name: 'All invoice requests' }))
  await user.click(
    await screen.findByRole('button', { name: 'Resend invoice email' })
  )
  const dialog = screen.getByRole('alertdialog')
  expect(within(dialog).getByText(/finance@example.com/)).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
  const send = within(dialog).getByRole('button', { name: 'Send' })
  await user.click(send)
  await waitFor(() => expect(send).toBeEnabled())
  expect(post).toHaveBeenCalledWith(
    '/api/user/topup/invoices/3/resend?revision=2'
  )
  await user.click(send)
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
})

test('an email failure after upload tells finance the invoice was issued and can be resent', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { total: 1, items: [{ ...invoice, status: 'pending' }] },
    },
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: { email_sent: false } },
  })
  const warning = vi.spyOn(toast, 'warning')
  renderInvoiceManagement(ROLE.ADMIN)
  await user.click(
    await screen.findByRole('button', { name: 'Deliver invoice PDF' })
  )
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText(/finance@example.com/)).toBeTruthy()
  await user.upload(
    within(dialog).getByLabelText('Issued invoice PDF'),
    new File(['%PDF-1.7\n%%EOF'], 'test.pdf', { type: 'application/pdf' })
  )
  const submit = within(dialog).getByRole<HTMLButtonElement>('button', {
    name: 'Deliver invoice PDF',
  })
  expect(submit).toBeEnabled()
  // jsdom's native required check does not see files selected via userEvent.upload.
  assert.isNotNull(submit.form)
  fireEvent.submit(submit.form)
  await waitFor(() =>
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Invoice issued')
    )
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('customers can download an issued invoice without a resend action', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { total: 1, items: [invoice] } },
  })
  renderInvoiceManagement(ROLE.USER)
  expect(
    await screen.findByRole('button', { name: 'Download invoice PDF' })
  ).toBeTruthy()
  expect(
    screen.queryByRole('button', { name: 'Resend invoice email' })
  ).toBeNull()
})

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
