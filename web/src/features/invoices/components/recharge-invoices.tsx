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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ApiResponse } from '@/features/wallet/types'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

const ownInvoices = '/api/user/topup/self/invoices'
const adminInvoices = '/api/user/topup/invoices'
const pageSize = 10
const maxPDFBytes = 900 * 1024

type Invoice = {
  id: number
  top_up_id: number
  user_id: number
  trade_no: string
  title: string
  tax_number: string
  paid_cents: number
  revision: number
  reason?: string
  status: 'pending' | 'issued' | 'returned'
}

const statuses = {
  pending: { label: 'Invoice pending', variant: 'warning' },
  issued: { label: 'Invoice issued', variant: 'success' },
  returned: { label: 'Invoice returned', variant: 'danger' },
} as const

const requestSchema = z.object({
  title: z.string().trim().min(1).max(160),
  taxNumber: z
    .string()
    .trim()
    .regex(/^[a-z0-9]{1,32}$/i),
})

export function formatPaidCents(cents: number) {
  return `¥${(cents / 100).toFixed(2)}`
}

export type ApplicationOrder = {
  id: number
  paidCents: number
  title?: string
  taxNumber?: string
}

export function InvoiceRequestDialog({
  order,
  close,
  onSubmitted,
}: {
  order: ApplicationOrder
  close: () => void
  onSubmitted?: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<z.infer<typeof requestSchema>>({
    resolver: zodResolver(requestSchema),
    defaultValues: {
      title: order.title ?? '',
      taxNumber: order.taxNumber ?? '',
    },
  })
  const request = useMutation({
    mutationFn: async (data: z.infer<typeof requestSchema>) => {
      requireServerSuccess(
        (
          await api.post(ownInvoices, {
            order_id: order.id,
            title: data.title,
            tax_number: data.taxNumber,
          })
        ).data
      )
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['wallet-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['invoice-orders'] }),
      ])
      onSubmitted?.()
      close()
    },
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !request.isPending && close()}
      title={t('Request invoice')}
      description={
        order.paidCents > 0
          ? t('Verified payment for this order: {{amount}}', {
              amount: formatPaidCents(order.paidCents),
            })
          : t(
              'Finance will confirm the payment amount with the payment provider.'
            )
      }
      contentClassName='sm:max-w-md'
    >
      <form
        className='space-y-4'
        onSubmit={form.handleSubmit((data) => request.mutate(data))}
      >
        <div className='space-y-2'>
          <Label htmlFor='invoice-title'>{t('Invoice title')}</Label>
          <Input
            id='invoice-title'
            maxLength={160}
            aria-invalid={!!form.formState.errors.title}
            {...form.register('title')}
          />
          {form.formState.errors.title && (
            <p className='text-destructive text-xs' role='alert'>
              {t('Enter an invoice title.')}
            </p>
          )}
        </div>
        <div className='space-y-2'>
          <Label htmlFor='invoice-tax-number'>
            {t('Tax identification number')}
          </Label>
          <Input
            id='invoice-tax-number'
            maxLength={32}
            aria-invalid={!!form.formState.errors.taxNumber}
            {...form.register('taxNumber')}
          />
          {form.formState.errors.taxNumber && (
            <p className='text-destructive text-xs' role='alert'>
              {t('Enter a tax number using letters and digits.')}
            </p>
          )}
        </div>
        <div className='flex justify-end gap-2'>
          <Button
            type='button'
            variant='outline'
            disabled={request.isPending}
            onClick={close}
          >
            {t('Cancel')}
          </Button>
          <Button type='submit' disabled={request.isPending}>
            {t('Submit invoice request')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function ReviewInvoiceDialog({
  invoice,
  action,
  close,
}: {
  invoice: Invoice
  action: 'issue' | 'return'
  close: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File>()
  const [reason, setReason] = useState('')
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentReference, setPaymentReference] = useState('')
  const issue = action === 'issue'
  const needsPaymentProof = issue && invoice.paid_cents <= 0
  const review = useMutation({
    mutationFn: async () => {
      const url = `${adminInvoices}/${invoice.id}/${action}?revision=${invoice.revision}`
      if (issue && file) {
        const formData = new FormData()
        formData.append('pdf', file)
        if (needsPaymentProof) {
          formData.append('paid_amount', paidAmount.trim())
          formData.append('payment_reference', paymentReference.trim())
        }
        requireServerSuccess((await api.post(url, formData)).data)
        return
      }
      requireServerSuccess(
        (await api.post(url, { reason: reason.trim() })).data
      )
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['wallet-invoices'] })
      close()
    },
  })
  return (
    <Dialog
      open
      title={t(issue ? 'Deliver invoice PDF' : 'Return invoice request')}
      description={`${invoice.trade_no} · ${invoice.paid_cents > 0 ? formatPaidCents(invoice.paid_cents) : t('Payment verification required')}`}
      onOpenChange={(open) => !open && !review.isPending && close()}
      contentClassName='sm:max-w-md'
    >
      <form
        className='space-y-4'
        onSubmit={(event) => {
          event.preventDefault()
          review.mutate()
        }}
      >
        <div className='space-y-2'>
          {issue ? (
            <>
              {needsPaymentProof && (
                <>
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      'Check that this order is paid and has no refund in the merchant portal.'
                    )}
                  </p>
                  <Label htmlFor='invoice-paid-amount'>
                    {t('Verified CNY amount')}
                  </Label>
                  <Input
                    id='invoice-paid-amount'
                    inputMode='decimal'
                    required
                    maxLength={32}
                    value={paidAmount}
                    onChange={(event) => setPaidAmount(event.target.value)}
                  />
                  <Label htmlFor='invoice-payment-reference'>
                    {t('Merchant transaction number')}
                  </Label>
                  <Input
                    id='invoice-payment-reference'
                    required
                    maxLength={64}
                    value={paymentReference}
                    onChange={(event) =>
                      setPaymentReference(event.target.value)
                    }
                  />
                </>
              )}
              <Label htmlFor='invoice-pdf'>{t('Issued invoice PDF')}</Label>
              <Input
                id='invoice-pdf'
                type='file'
                accept='.pdf,application/pdf'
                required
                aria-invalid={file != null && file.size > maxPDFBytes}
                onChange={(event) => setFile(event.target.files?.[0])}
              />
              <p
                className={
                  file != null && file.size > maxPDFBytes
                    ? 'text-destructive text-xs'
                    : 'text-muted-foreground text-xs'
                }
              >
                {t('PDF, up to 900 KB')}
              </p>
            </>
          ) : (
            <>
              <Label htmlFor='invoice-return-reason'>
                {t('Reason for return')}
              </Label>
              <Input
                id='invoice-return-reason'
                value={reason}
                maxLength={300}
                required
                onChange={(event) => setReason(event.target.value)}
              />
            </>
          )}
        </div>
        <div className='flex justify-end gap-2'>
          <Button
            type='button'
            variant='outline'
            disabled={review.isPending}
            onClick={close}
          >
            {t('Cancel')}
          </Button>
          <Button
            type='submit'
            disabled={
              review.isPending ||
              (issue
                ? !file ||
                  file.size > maxPDFBytes ||
                  (needsPaymentProof &&
                    (!paidAmount.trim() || !paymentReference.trim()))
                : !reason.trim())
            }
          >
            {t(issue ? 'Deliver invoice PDF' : 'Return invoice request')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export function RechargeInvoices({
  isAdmin,
  pendingOnly = false,
}: {
  isAdmin: boolean
  pendingOnly?: boolean
}) {
  const { t } = useTranslation()
  const userId = useAuthStore((store) => store.auth.user?.id)
  const [page, setPage] = useState(1)
  const [resubmit, setResubmit] = useState<Invoice>()
  const [review, setReview] = useState<{
    invoice: Invoice
    action: 'issue' | 'return'
  }>()
  const invoices = useQuery({
    queryKey: ['wallet-invoices', userId, isAdmin, pendingOnly, page],
    queryFn: async () => {
      const { data } = await api.get<
        ApiResponse<{ items: Invoice[]; total: number }>
      >(isAdmin ? adminInvoices : ownInvoices, {
        params: {
          p: page,
          page_size: pageSize,
          status: pendingOnly ? 'pending' : undefined,
        },
      })
      return requireServerSuccess(data).data
    },
  })
  const download = useMutation({
    mutationFn: async (id: number) => {
      const { data, headers } = await api.get<Blob>(
        `${ownInvoices}/${id}/pdf`,
        { responseType: 'blob' }
      )
      if (!String(headers['content-type']).startsWith('application/pdf')) {
        throw new Error(t('Unable to download invoice PDF.'))
      }
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `invoice-${id}.pdf`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const records = invoices.data?.items ?? []
  const total = invoices.data?.total ?? 0
  return (
    <div className='space-y-3'>
      {invoices.isPending && <p role='status'>{t('Loading...')}</p>}
      {invoices.isError && (
        <Button variant='outline' onClick={() => invoices.refetch()}>
          {t('Retry')}
        </Button>
      )}
      {invoices.isSuccess && records.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          {t('No invoice requests')}
        </p>
      )}
      {records.map((invoice) => (
        <div key={invoice.id} className='space-y-2 rounded-lg border p-3'>
          <div className='flex flex-wrap items-start justify-between gap-2'>
            <p className='font-medium break-all'>{invoice.title}</p>
            <StatusBadge
              label={t(statuses[invoice.status].label)}
              variant={statuses[invoice.status].variant}
              copyable={false}
            />
          </div>
          <dl className='grid gap-2 text-sm sm:grid-cols-2'>
            <div>
              <dt className='text-muted-foreground'>{t('Trade No.')}</dt>
              <dd className='break-all'>{invoice.trade_no}</dd>
            </div>
            <div>
              <dt className='text-muted-foreground'>
                {t('Tax identification number')}
              </dt>
              <dd>{invoice.tax_number}</dd>
            </div>
            <div>
              <dt className='text-muted-foreground'>{t('Verified payment')}</dt>
              <dd>
                {invoice.paid_cents > 0
                  ? formatPaidCents(invoice.paid_cents)
                  : t('Payment verification required')}
              </dd>
            </div>
            {isAdmin && (
              <div>
                <dt className='text-muted-foreground'>{t('User ID')}</dt>
                <dd>{invoice.user_id}</dd>
              </div>
            )}
          </dl>
          {invoice.reason && (
            <p className='text-sm break-all'>
              {t('Reason for return')} · {invoice.reason}
            </p>
          )}
          {isAdmin && invoice.status === 'pending' && (
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='outline'
                size='sm'
                onClick={() => setReview({ invoice, action: 'return' })}
              >
                {t('Return invoice request')}
              </Button>
              <Button
                size='sm'
                onClick={() => setReview({ invoice, action: 'issue' })}
              >
                {t('Deliver invoice PDF')}
              </Button>
            </div>
          )}
          {!isAdmin && invoice.status === 'returned' && (
            <Button
              variant='outline'
              size='sm'
              onClick={() => setResubmit(invoice)}
            >
              {t('Correct and resubmit')}
            </Button>
          )}
          {!isAdmin && invoice.status === 'issued' && (
            <Button
              variant='outline'
              size='sm'
              disabled={download.isPending}
              onClick={() => download.mutate(invoice.id)}
            >
              {t('Download invoice PDF')}
            </Button>
          )}
        </div>
      ))}
      {(page > 1 || total > pageSize) && (
        <div className='flex justify-end gap-2'>
          <Button
            variant='outline'
            size='sm'
            disabled={page <= 1 || invoices.isPending}
            onClick={() => setPage(page - 1)}
          >
            {t('Previous')}
          </Button>
          <Button
            variant='outline'
            size='sm'
            disabled={page * pageSize >= total || invoices.isPending}
            onClick={() => setPage(page + 1)}
          >
            {t('Next')}
          </Button>
        </div>
      )}
      {resubmit && (
        <InvoiceRequestDialog
          order={{
            id: resubmit.top_up_id,
            paidCents: resubmit.paid_cents,
            title: resubmit.title,
            taxNumber: resubmit.tax_number,
          }}
          close={() => setResubmit(undefined)}
        />
      )}
      {review && (
        <ReviewInvoiceDialog {...review} close={() => setReview(undefined)} />
      )}
    </div>
  )
}
