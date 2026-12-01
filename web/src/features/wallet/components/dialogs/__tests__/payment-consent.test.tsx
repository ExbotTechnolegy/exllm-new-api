import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { PAYMENT_TYPES } from '../../../constants'
import { PaymentConfirmDialog } from '../payment-confirm-dialog'

test.each([PAYMENT_TYPES.ALIPAY, PAYMENT_TYPES.WECHAT])(
  'requires fresh consent before confirming %s recharge',
  async (type) => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const props = {
      onOpenChange: vi.fn(),
      onConfirm,
      topupAmount: 10,
      paymentAmount: 10,
      paymentMethod: { name: type, type },
      calculating: false,
      processing: false,
    }
    const { rerender } = render(<PaymentConfirmDialog open {...props} />)
    const checkbox = screen.getByRole('checkbox', {
      name: /Recharge Service Agreement/i,
    })
    const confirmButton = screen.getByRole('button', {
      name: 'Confirm Payment',
    })
    expect(checkbox).not.toBeChecked()
    expect(confirmButton).toBeDisabled()

    const link = screen.getByRole('link', {
      name: 'Recharge Service Agreement',
    })
    expect(link).toHaveAttribute('href', '/recharge-agreement.html')
    link.addEventListener('click', (event) => event.preventDefault(), {
      once: true,
    })
    await user.click(link)
    expect(checkbox).not.toBeChecked()
    expect(onConfirm).not.toHaveBeenCalled()

    await user.click(checkbox)
    await user.click(confirmButton)
    expect(onConfirm).toHaveBeenCalledWith(true)

    rerender(<PaymentConfirmDialog open={false} {...props} />)
    rerender(<PaymentConfirmDialog open {...props} />)
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(
      screen.getByRole('button', { name: 'Confirm Payment' })
    ).toBeDisabled()
  }
)
