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
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'

import { SignIn } from '../index'

const mockStatus = vi.hoisted(() => ({ phoneEnabled: true }))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
  useSearch: () => ({}),
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({
    status: { phone_login_enabled: mockStatus.phoneEnabled },
  }),
}))

vi.mock('../../auth-layout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => children,
}))

vi.mock('../../components/terms-footer', () => ({ TermsFooter: () => null }))
vi.mock('../../components/phone-sms-form', () => ({
  PhoneSMSForm: () => <input aria-label='Phone number' />,
}))
vi.mock('../components/user-auth-form', () => ({
  UserAuthForm: () => <input aria-label='Username' />,
}))

it('opens phone sign-in first and lets users switch back to it', () => {
  mockStatus.phoneEnabled = true
  render(<SignIn />)
  expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: 'Other sign-in methods' }))
  expect(screen.getByRole('textbox', { name: 'Username' })).toBeVisible()

  fireEvent.click(
    screen.getByRole('button', { name: 'Sign in with phone number' })
  )
  expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeVisible()
})

it('opens the regular form when phone sign-in is disabled', () => {
  mockStatus.phoneEnabled = false
  render(<SignIn />)
  expect(screen.getByRole('textbox', { name: 'Username' })).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Sign in with phone number' })
  ).not.toBeInTheDocument()
})
