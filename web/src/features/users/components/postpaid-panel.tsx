import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { z } from 'zod'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatQuotaWithCurrency, getCurrencyLabel } from '@/lib/currency'
import { parseQuotaFromDollars } from '@/lib/format'

import {
  fetchPostpaid,
  postpaidSchema,
  updatePostpaid,
  type Action,
  type Postpaid,
} from '../lib/postpaid'

function money(amount: number) {
  return formatQuotaWithCurrency(amount, {
    digitsLarge: 6,
    digitsSmall: 6,
    abbreviate: false,
  })
}

type Props =
  | { userId: number; selfId?: never }
  | { selfId: number; userId?: never }

export function PostpaidPanel(props: Props) {
  const { t } = useTranslation()
  const [action, setAction] = useState<Action>()
  const query = useQuery({
    queryKey: ['postpaid', props.userId ?? 'self', props.selfId],
    queryFn: () => fetchPostpaid(props.userId ?? 'self'),
    staleTime: 0,
  })
  const account = query.data
  if (query.isError) {
    return (
      <Button
        type='button'
        variant='outline'
        onClick={() => void query.refetch()}
      >
        {t('Postpaid')} · {t('Retry')}
      </Button>
    )
  }
  if (!account) return null
  const active =
    account.limit ||
    account.debt ||
    account.held ||
    account.this_month ||
    account.last_month
  if (props.selfId !== undefined) {
    if (!active) return null
    const summary = [
      [t('Available credit'), account.available],
      [t('Outstanding balance'), account.debt],
      [t('Postpaid this month'), account.this_month],
    ] as const
    return (
      <section
        className='@container rounded-lg border'
        aria-label={t('Postpaid')}
      >
        <dl className='grid divide-y @md:grid-cols-3 @md:divide-x @md:divide-y-0'>
          {summary.map(([label, amount]) => (
            <div
              key={label}
              className='flex min-w-0 items-center justify-between gap-2 px-2.5 py-2.5 sm:px-5 sm:py-4 @md:block'
            >
              <dt className='text-muted-foreground text-xs font-medium'>
                {label}
              </dt>
              <dd
                className='text-sm font-bold tracking-tight break-all tabular-nums sm:text-2xl @md:mt-1.5 @md:text-lg'
                title={money(amount)}
              >
                {formatQuotaWithCurrency(amount, {
                  digitsLarge: 2,
                  digitsSmall: 4,
                  abbreviate: false,
                })}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    )
  }
  const stats = [
    [t('Postpaid limit'), account.limit],
    [t('Outstanding balance'), account.debt],
    [t('Available credit'), account.available],
    [t('Reserved credit'), account.held],
    [t('Postpaid this month'), account.this_month],
    [t('Postpaid last month'), account.last_month],
  ] as const
  return (
    <section
      className='space-y-3 rounded-lg border p-3'
      aria-label={t('Postpaid')}
    >
      {Boolean(active) && (
        <dl className='grid grid-cols-2 gap-3 sm:grid-cols-3'>
          {stats.map(([label, amount]) => (
            <div key={label} className='min-w-0'>
              <dt className='text-muted-foreground text-xs'>{label}</dt>
              <dd className='text-sm font-medium break-all tabular-nums'>
                {money(amount)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {props.userId && (
        <div className='flex flex-wrap gap-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => setAction('limit')}
          >
            {t('Set postpaid limit')}
          </Button>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={!account.debt}
            onClick={() => setAction('receipt')}
          >
            {t('Record payment')}
          </Button>
          {action && (
            <PostpaidDialog
              action={action}
              account={account}
              userId={props.userId}
              close={() => setAction(undefined)}
            />
          )}
        </div>
      )}
    </section>
  )
}

interface DialogProps {
  action: Action
  account: Postpaid
  userId: number
  close: () => void
}

function PostpaidDialog(props: DialogProps) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const receipt = props.action === 'receipt'
  const schema = postpaidSchema(props.action, props.account)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { amount: '', reference: '' },
  })
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof schema>) =>
      updatePostpaid(props.userId, props.action, data),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['postpaid', props.userId] })
      toast.success(t('Saved successfully'))
      props.close()
    },
  })
  const amount = form.watch('amount')
  const units = parseQuotaFromDollars(Number(amount))
  const before = receipt ? props.account.debt : props.account.limit
  const after = receipt ? before - units : units
  const label = receipt ? t('Outstanding balance') : t('Postpaid limit')
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) props.close()
      }}
      title={receipt ? t('Record payment') : t('Set postpaid limit')}
      description={
        receipt
          ? t('Payment reduces debt only.')
          : t('Use wallet first. Set zero to pause credit.')
      }
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            disabled={mutation.isPending}
            onClick={props.close}
          >
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            disabled={mutation.isPending || !amount}
            onClick={form.handleSubmit((data) => mutation.mutate(data))}
          >
            {t('Confirm')}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        <Label htmlFor='credit-amount'>
          {t('Amount')} ({getCurrencyLabel()})
        </Label>
        <Input
          id='credit-amount'
          type='number'
          min={0}
          step='any'
          {...form.register('amount')}
          aria-invalid={!!form.formState.errors.amount}
        />
        {form.formState.errors.amount && (
          <p role='alert' className='text-destructive text-sm'>
            {t('Invalid postpaid amount')}
          </p>
        )}
        <p className='text-sm tabular-nums'>
          {label} {money(before)} {amount && after >= 0 && `→ ${money(after)}`}
        </p>
      </div>
      {receipt && (
        <div className='space-y-2'>
          <Label htmlFor='credit-reference'>{t('Payment reference')}</Label>
          <Input
            id='credit-reference'
            {...form.register('reference')}
            aria-invalid={!!form.formState.errors.reference}
          />
          {form.formState.errors.reference && (
            <p role='alert' className='text-destructive text-sm'>
              {t('Enter a valid payment reference')}
            </p>
          )}
        </div>
      )}
    </Dialog>
  )
}
