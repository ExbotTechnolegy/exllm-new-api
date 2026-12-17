import { z } from 'zod'

import { api } from '@/lib/api'
import { parseQuotaFromDollars } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

export interface Postpaid {
  limit: number
  debt: number
  held: number
  available: number
  this_month: number
  last_month: number
}

export type Action = 'limit' | 'receipt'
export function postpaidSchema(action: Action, account: Postpaid) {
  return z.object({
    amount: z
      .string()
      .trim()
      .min(1)
      .refine((value) => {
        const amount = Number(value)
        const units = parseQuotaFromDollars(amount)
        if (
          !Number.isFinite(amount) ||
          amount < 0 ||
          !Number.isSafeInteger(units)
        )
          {return false}
        if (action === 'receipt') return units > 0 && units <= account.debt
        return (
          amount === 0 || (units > 0 && units >= account.debt + account.held)
        )
      }),
    reference: z
      .string()
      .trim()
      .refine(
        (value) =>
          action === 'limit' ||
          (value.length > 0 && new TextEncoder().encode(value).length <= 96)
      ),
  })
}

export async function fetchPostpaid(target: number | 'self') {
  const res = await api.get<{ success: boolean; data: Postpaid }>(
    `/api/user/${target}/postpaid`
  )
  return requireServerSuccess(res.data).data
}

export async function updatePostpaid(
  userId: number,
  action: Action,
  input: { amount: string; reference: string }
) {
  const res = await api.post(`/api/user/${userId}/postpaid`, {
    action,
    amount: parseQuotaFromDollars(Number(input.amount)),
    reference: input.reference,
  })
  requireServerSuccess(res.data)
}
