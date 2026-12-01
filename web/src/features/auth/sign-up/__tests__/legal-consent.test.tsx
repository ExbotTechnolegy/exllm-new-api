import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SignUpForm } from '../components/sign-up-form'

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({
    status: {
      user_agreement_enabled: true,
      privacy_policy_enabled: true,
      registration_agreement_sections: [
        'terms',
        'usage-policy',
        'supported-regions',
        'service-specific-terms',
      ],
    },
  }),
}))

test('opens each agreement section and only submits after the user checks consent', async () => {
  const user = userEvent.setup()
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: false } })
  render(<SignUpForm />)

  const checkbox = screen.getByRole('checkbox', {
    name: /I have read and agree/i,
  })
  const button = screen.getByRole('button', { name: 'Create account' })
  expect(checkbox).not.toBeChecked()
  expect(button).toBeDisabled()

  for (const [name, href] of [
    ['Terms of Service', '/user-agreement#terms'],
    ['Usage Policy', '/user-agreement#usage-policy'],
    ['Supported Countries and Regions', '/user-agreement#supported-regions'],
    ['Service-Specific Terms', '/user-agreement#service-specific-terms'],
    ['Privacy Policy', '/privacy-policy'],
  ]) {
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', href)
    // Keep the jsdom test on this page while exercising click propagation.
    link.addEventListener('click', (event) => event.preventDefault(), {
      once: true,
    })
    await user.click(link)
    expect(checkbox).not.toBeChecked()
  }

  await user.type(screen.getByLabelText('Username'), 'test-user')
  await user.type(
    screen.getByLabelText('Password', { exact: true }),
    'local-test-only'
  )
  await user.type(
    screen.getByLabelText('Confirm password', { exact: true }),
    'local-test-only'
  )
  const form = button.closest('form')
  if (!form) throw new Error('Registration button must belong to a form')
  fireEvent.submit(form)
  expect(post).not.toHaveBeenCalled()

  checkbox.focus()
  await user.keyboard(' ')
  expect(checkbox).toBeChecked()
  await user.click(button)
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/register',
      expect.objectContaining({ agreed_to_legal_terms: true }),
      expect.anything()
    )
  )
})
