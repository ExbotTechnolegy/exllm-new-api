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
import { expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { InvoiceRequestDialog } from '../recharge-invoices'

test('a historical order can request an invoice for finance verification', async () => {
  const submit = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const close = vi.fn()
  const client = new QueryClient()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <InvoiceRequestDialog order={{ id: 38, paidCents: 0 }} close={close} />
    </QueryClientProvider>
  )

  expect(
    screen.getByRole('dialog', {
      name: 'Request invoice',
      description:
        'Finance will confirm the payment amount with the payment provider.',
    })
  ).toBeTruthy()
  await user.type(
    screen.getByRole('textbox', { name: 'Invoice title' }),
    'Example Company'
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Tax identification number' }),
    'TEST123'
  )
  await user.click(
    screen.getByRole('button', { name: 'Submit invoice request' })
  )

  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(submit).toHaveBeenCalledWith('/api/user/topup/self/invoices', {
    order_id: 38,
    title: 'Example Company',
    tax_number: 'TEST123',
  })
})
