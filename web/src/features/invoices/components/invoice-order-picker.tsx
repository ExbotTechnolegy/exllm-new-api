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
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  formatPaidCents,
  formatTimestamp,
  getPaymentMethodName,
} from '@/features/wallet/lib/billing'
import type {
  ApiResponse,
  BillingHistoryResponse,
} from '@/features/wallet/types'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import type { ApplicationOrder } from './recharge-invoices'

const pageSize = 10

export function InvoiceOrderPicker({
  close,
  onSelect,
}: {
  close: () => void
  onSelect: (order: ApplicationOrder) => void
}) {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState('')
  const [tradeNo, setTradeNo] = useState('')
  const orders = useQuery({
    queryKey: ['invoice-orders', userId, page, tradeNo],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<BillingHistoryResponse>>(
        '/api/user/topup/self/invoice-orders',
        {
          params: {
            p: page,
            page_size: pageSize,
            trade_no: tradeNo || undefined,
          },
        }
      )
      return requireServerSuccess(data).data
    },
  })
  const records = orders.data?.items ?? []
  const total = orders.data?.total ?? 0

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && close()}
      title={t('Select a recharge order')}
      description={t('Choose one successful WeChat Pay or Alipay recharge.')}
      contentClassName='sm:max-w-xl'
      bodyClassName='space-y-3'
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setPage(1)
          setTradeNo(draft.trim())
        }}
      >
        <Label htmlFor='invoice-order-number'>{t('Trade No.')}</Label>
        <div className='mt-1 flex gap-2'>
          <Input
            id='invoice-order-number'
            value={draft}
            maxLength={255}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type='submit' variant='outline' size='sm'>
            {t('Search')}
          </Button>
        </div>
      </form>
      {orders.isPending && <p role='status'>{t('Loading...')}</p>}
      {orders.isError && (
        <Button variant='outline' onClick={() => orders.refetch()}>
          {t('Retry')}
        </Button>
      )}
      {orders.isSuccess && records.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          {t('No eligible recharge orders')}
        </p>
      )}
      {records.map((record) => {
        const paidCents = record.verified_paid_cents ?? 0
        return (
          <div
            key={record.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3'
          >
            <div className='min-w-0 space-y-1'>
              <p className='text-sm font-medium break-all'>{record.trade_no}</p>
              <p className='text-muted-foreground text-xs'>
                {getPaymentMethodName(record.payment_method, t)} ·{' '}
                {formatTimestamp(record.create_time)}
              </p>
              <p className='text-sm'>
                {paidCents > 0
                  ? formatPaidCents(paidCents)
                  : t('Payment verification required')}
              </p>
            </div>
            <Button
              variant='outline'
              size='sm'
              onClick={() =>
                onSelect({ id: record.id, paidCents, tradeNo: record.trade_no })
              }
            >
              {t('Select order')}
            </Button>
          </div>
        )
      })}
      {(page > 1 || total > pageSize) && (
        <div className='flex justify-end gap-2'>
          <Button
            variant='outline'
            size='sm'
            disabled={page <= 1 || orders.isPending}
            onClick={() => setPage(page - 1)}
          >
            {t('Previous')}
          </Button>
          <Button
            variant='outline'
            size='sm'
            disabled={page * pageSize >= total || orders.isPending}
            onClick={() => setPage(page + 1)}
          >
            {t('Next')}
          </Button>
        </div>
      )}
    </Dialog>
  )
}
