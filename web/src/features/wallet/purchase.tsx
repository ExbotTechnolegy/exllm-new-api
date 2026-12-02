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
import { useQueries, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowUpRight, WalletCards } from 'lucide-react'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { getSelf } from '@/lib/api'
import { formatQuota } from '@/lib/format'

import { CreemConfirmDialog } from './components/dialogs/creem-confirm-dialog'
import { PaymentConfirmDialog } from './components/dialogs/payment-confirm-dialog'
import { RechargeFormCard } from './components/recharge-form-card'
import { DEFAULT_DISCOUNT_RATE, PAYMENT_TYPES } from './constants'
import {
  useTopupInfo,
  usePayment,
  useRedemption,
  useCreemPayment,
  useWaffoPayment,
  useWaffoPancakePayment,
} from './hooks'
import { requestPaymentQuote } from './hooks/use-payment'
import {
  getDefaultPaymentType,
  getMinTopupAmount,
  dispatchSelectedPayment,
} from './lib'
import type {
  PaymentMethod,
  PresetAmount,
  CreemProduct,
  WaffoPayMethod,
} from './types'

export function Purchase() {
  const { t } = useTranslation()
  const [topupAmount, setTopupAmount] = useState(0)
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null)
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PaymentMethod>()
  const [selectedWaffoMethodIndex, setSelectedWaffoMethodIndex] = useState<
    number | null
  >(null)
  const [paymentLoading, setPaymentLoading] = useState<string | null>(null)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false)
  const [redemptionCode, setRedemptionCode] = useState('')
  const [creemDialogOpen, setCreemDialogOpen] = useState(false)
  const [selectedCreemProduct, setSelectedCreemProduct] =
    useState<CreemProduct | null>(null)

  const { data: balance, refetch: refreshBalance } = useQuery({
    queryKey: ['purchase-balance'],
    queryFn: async () => {
      const result = await getSelf()
      return result.success ? (result.data?.quota ?? null) : null
    },
  })
  const { status } = useStatus()
  const { currency } = useSystemConfig()
  const { topupInfo, presetAmounts, loading: topupLoading } = useTopupInfo()

  const activity = topupInfo?.recharge_bonus
  const showActivity = activity?.enabled && topupInfo?.enable_online_topup &&
    topupInfo.pay_methods.some(({ type }) => type === PAYMENT_TYPES.ALIPAY || type === PAYMENT_TYPES.WECHAT)

  // Calculate effective exchange rate - when display type is USD, use rate of 1
  const effectiveUsdExchangeRate = useMemo(() => {
    return currency?.quotaDisplayType === 'USD'
      ? 1
      : currency?.usdExchangeRate || 1
  }, [currency?.quotaDisplayType, currency?.usdExchangeRate])
  const {
    amount: paymentAmount,
    quote,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
  } = usePayment()
  const { redeeming, redeemCode } = useRedemption()
  const { processing: creemProcessing, processCreemPayment } = useCreemPayment()
  const { processing: waffoProcessing, processWaffoPayment } = useWaffoPayment()
  const { processing: pancakeProcessing, processWaffoPancakePayment } =
    useWaffoPancakePayment()

  // Initialize topup amount when topup info is loaded
  const topupAmountInitializedRef = useRef(false)
  useEffect(() => {
    if (topupInfo && !topupAmountInitializedRef.current) {
      topupAmountInitializedRef.current = true
      const minTopup = getMinTopupAmount(topupInfo)
      setTopupAmount(minTopup)

      // Calculate initial payment amount with default payment type
      const defaultPaymentType = getDefaultPaymentType(topupInfo)
      calculatePaymentAmount(minTopup, defaultPaymentType)
    }
  }, [topupInfo, calculatePaymentAmount])

  // Get current payment type (selected or default)
  const getCurrentPaymentType = useCallback(() => {
    return selectedPaymentMethod?.type || getDefaultPaymentType(topupInfo)
  }, [selectedPaymentMethod, topupInfo])

  const paymentType = getCurrentPaymentType()
  const supportsArrival =
    topupInfo?.enable_online_topup &&
    (paymentType === PAYMENT_TYPES.ALIPAY ||
      paymentType === PAYMENT_TYPES.WECHAT)
  const methodMinimum = Math.max(
    getMinTopupAmount(topupInfo),
    topupInfo?.pay_methods.find((method) => method.type === paymentType)
      ?.min_topup || 0
  )
  const presetQuotes = useQueries({
    queries: presetAmounts.map(({ value }) => ({
      queryKey: [
        'purchase-preset-quote',
        paymentType,
        value,
        topupInfo?.recharge_bonus,
        topupInfo?.discount?.[value],
      ],
      queryFn: () => requestPaymentQuote(value, paymentType),
      enabled: Boolean(supportsArrival) && value >= methodMinimum,
      retry: false,
      staleTime: 30_000,
    })),
  })

  // Handle preset selection
  const handleSelectPreset = (preset: PresetAmount) => {
    setTopupAmount(preset.value)
    setSelectedPreset(preset.value)
    calculatePaymentAmount(preset.value, getCurrentPaymentType())
  }

  // Handle topup amount change
  const handleTopupAmountChange = (amount: number) => {
    setTopupAmount(amount)
    setSelectedPreset(null)
    calculatePaymentAmount(amount, getCurrentPaymentType())
  }

  // Handle payment method selection
  const handlePaymentMethodSelect = async (method: PaymentMethod) => {
    setSelectedPaymentMethod(method)
    setSelectedWaffoMethodIndex(null)
    setPaymentLoading(method.type)

    try {
      // Validate minimum topup
      const minTopup = getMinTopupAmount(topupInfo)
      if (topupAmount < minTopup) {
        return
      }

      // Calculate payment amount and show confirmation dialog
      const amount = await calculatePaymentAmount(topupAmount, method.type)
      if (amount > 0) setConfirmDialogOpen(true)
      else toast.error(t('Unable to calculate the payment amount'))

    } finally {
      setPaymentLoading(null)
    }
  }

  // Handle payment confirmation
  const handlePaymentConfirm = async (agreedToRechargeTerms: boolean) => {
    if (!selectedPaymentMethod) return

    const success = await dispatchSelectedPayment(
      selectedPaymentMethod,
      topupAmount,
      selectedWaffoMethodIndex,
      {
        regular: (amount, type) =>
          processPayment(amount, type, agreedToRechargeTerms, quote),
        waffo: processWaffoPayment,
        waffoPancake: processWaffoPancakePayment,
      }
    )

    if (success) {
      setConfirmDialogOpen(false)
    }
  }

  // Handle redemption
  const handleRedeem = async () => {
    if (!redemptionCode) return

    const success = await redeemCode(redemptionCode)
    if (success) {
      setRedemptionCode('')
      void refreshBalance()
    }
  }

  // Handle Creem product selection
  const handleCreemProductSelect = (product: CreemProduct) => {
    setSelectedCreemProduct(product)
    setCreemDialogOpen(true)
  }

  // Handle Creem payment confirmation
  const handleCreemConfirm = async () => {
    if (!selectedCreemProduct) return

    const success = await processCreemPayment(selectedCreemProduct.productId)
    if (success) {
      setCreemDialogOpen(false)
      setSelectedCreemProduct(null)
    }
  }

  const handleWaffoMethodSelect = async (
    method: WaffoPayMethod,
    index: number
  ) => {
    const loadingKey = `waffo-${index}`
    setSelectedPaymentMethod({
      name: method.name,
      type: PAYMENT_TYPES.WAFFO,
      icon: method.icon,
    })
    setSelectedWaffoMethodIndex(index)
    setPaymentLoading(loadingKey)

    try {
      const amount = await calculatePaymentAmount(topupAmount, PAYMENT_TYPES.WAFFO)
      if (amount > 0) setConfirmDialogOpen(true)
      else toast.error(t('Unable to calculate the payment amount'))
    } finally {
      setPaymentLoading(null)
    }
  }

  // Get discount rate for current topup amount
  const getDiscountRate = useCallback(() => {
    return topupInfo?.discount?.[topupAmount] || DEFAULT_DISCOUNT_RATE
  }, [topupInfo, topupAmount])

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Recharge')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='mx-auto w-full max-w-4xl space-y-4'>
            <div className='bg-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:px-7'>
              <div className='flex items-center gap-4'>
                <span className='grid size-12 place-items-center rounded-xl bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200'>
                  <WalletCards className='size-6' aria-hidden='true' />
                </span>
                <div>
                  <p className='text-muted-foreground text-sm'>
                    {t('Current Balance')}
                  </p>
                  <p className='mt-1 text-3xl font-semibold tracking-tight tabular-nums'>
                    {balance == null ? '—' : formatQuota(balance)}
                  </p>
                </div>
              </div>
              <Link
                to='/wallet'
                search={{ show_history: true }}
                className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium'
              >
                {t('Order History')}{' '}
                <ArrowUpRight className='size-4' aria-hidden='true' />
              </Link>
            </div>
            {showActivity && (
              <p className='text-muted-foreground border-l-2 border-orange-500 pl-3 text-sm leading-relaxed'>
                微信或支付宝单笔实付满{' '}
                <strong className='text-foreground'>
                  ¥{activity.minimum_yuan}
                </strong>
                ，赠送实付金额的{' '}
                <strong className='text-foreground'>{activity.percent}%</strong>
                。活动与其他充值折扣不叠加。
              </p>
            )}
            <RechargeFormCard
              topupInfo={topupInfo}
              presetAmounts={presetAmounts}
              selectedPreset={selectedPreset}
              onSelectPreset={handleSelectPreset}
              topupAmount={topupAmount}
              onTopupAmountChange={handleTopupAmountChange}
              paymentAmount={paymentAmount}
              rechargeQuote={quote}
              presetQuotes={
                supportsArrival
                  ? presetQuotes.map((result) => result.data?.quote)
                  : undefined
              }
              showActivity={Boolean(showActivity)}
              calculating={calculating}
              onPaymentMethodSelect={handlePaymentMethodSelect}
              paymentLoading={paymentLoading}
              redemptionCode={redemptionCode}
              onRedemptionCodeChange={setRedemptionCode}
              onRedeem={handleRedeem}
              redeeming={redeeming}
              topupLink={topupInfo?.topup_link}
              loading={topupLoading}
              priceRatio={(status?.price as number) || 1}
              usdExchangeRate={effectiveUsdExchangeRate}
              creemProducts={topupInfo?.creem_products}
              enableCreemTopup={topupInfo?.enable_creem_topup}
              onCreemProductSelect={handleCreemProductSelect}
              enableWaffoTopup={topupInfo?.enable_waffo_topup}
              waffoPayMethods={topupInfo?.waffo_pay_methods}
              waffoMinTopup={topupInfo?.waffo_min_topup}
              onWaffoMethodSelect={handleWaffoMethodSelect}
              enableWaffoPancakeTopup={topupInfo?.enable_waffo_pancake_topup}
            />
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <PaymentConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        onConfirm={handlePaymentConfirm}
        topupAmount={topupAmount}
        paymentAmount={paymentAmount}
        paymentMethod={selectedPaymentMethod}
        rechargeQuote={quote}
        calculating={calculating}
        processing={processing || waffoProcessing || pancakeProcessing}
        discountRate={getDiscountRate()}
        usdExchangeRate={effectiveUsdExchangeRate}
      />

      <CreemConfirmDialog
        open={creemDialogOpen}
        onOpenChange={setCreemDialogOpen}
        onConfirm={handleCreemConfirm}
        product={selectedCreemProduct}
        processing={creemProcessing}
      />
    </>
  )
}
