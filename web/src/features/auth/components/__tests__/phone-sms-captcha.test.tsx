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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { PhoneSMSForm } from '../phone-sms-form'

const requests = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))

vi.mock('@/lib/api', () => ({ api: requests }))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: null }) }))
vi.mock('@/features/security/hooks/use-account-security', () => ({
  useAccountSecurity: () => ({
    pending: false,
    verify: async () => 'test-proof',
    run: (action: (signal: AbortSignal) => Promise<unknown>) =>
      action(new AbortController().signal),
  }),
}))
vi.mock('../../hooks/use-auth-redirect', () => ({
  useAuthRedirect: () => ({}),
}))
vi.mock(
  '../../secure-verification/components/secure-verification-dialog',
  () => ({ SecureVerificationDialog: () => null })
)

it.each([
  { props: {}, url: '/api/user/login/phone/send' },
  { props: { registration: true }, url: '/api/user/register/phone/send' },
  { props: { binding: true }, url: '/api/user/phone/send' },
])(
  'requires a fresh image for $url and allows immediate resend',
  async ({ props, url }) => {
    requests.get
      .mockResolvedValueOnce({
        data: { success: true, data: { id: 'first', image: 'aW1hZ2U=' } },
      })
      .mockResolvedValue({
        data: { success: true, data: { id: 'next', image: 'bmV3' } },
      })
    requests.post.mockResolvedValue({
      data: { success: true, data: { flow_token: 'flow', resend_after: 60 } },
    })
    render(<PhoneSMSForm {...props} />)
    const send = screen.getByRole('button', { name: 'Send code' })
    fireEvent.change(screen.getByRole('textbox', { name: /phone number/i }), {
      target: { value: '13800000000' },
    })
    await screen.findByRole('img', { name: 'Image verification code' })
    expect(send).toBeDisabled()
    const refresh = screen.getByRole('button', {
      name: 'Refresh verification image',
    })
    for (const action of [send, refresh]) {
      expect(action).toHaveClass('h-12', 'w-[132px]', 'max-w-[45%]')
    }
    const answer = screen.getByRole('textbox', {
      name: 'Image verification code',
    })
    fireEvent.change(answer, { target: { value: '12345' } })
    expect(send).toBeEnabled()

    fireEvent.click(refresh)
    await screen.findByRole('img', { name: 'Image verification code' })
    expect(answer).toHaveValue('')
    expect(send).toBeDisabled()
    expect(requests.post).not.toHaveBeenCalled()

    fireEvent.change(answer, { target: { value: '01234' } })
    fireEvent.click(send)
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Verification code' })
      ).toBeEnabled()
    )
    expect(requests.post).toHaveBeenCalledExactlyOnceWith(
      url,
      expect.objectContaining({ phone: '13800000000' }),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Phone-Captcha-Id': 'next',
          'X-Phone-Captcha-Code': '01234',
        }),
      })
    )
    await screen.findByRole('img', { name: 'Image verification code' })
    expect(send).toBeDisabled()
    fireEvent.change(answer, { target: { value: '45678' } })
    expect(send).toBeEnabled()
    fireEvent.click(send)
    fireEvent.click(send)
    await waitFor(() => expect(requests.post).toHaveBeenCalledTimes(2))
  }
)
