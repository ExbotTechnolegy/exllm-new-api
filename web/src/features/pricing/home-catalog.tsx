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

import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getStatus } from '@/lib/api'
import { getLobeIcon } from '@/lib/lobe-icon'
import { getModuleAccessFromStatus } from '@/lib/nav-modules'
import { requireServerSuccess } from '@/lib/server-error-message'
import { mapStatusDataToConfig } from '@/lib/status-query'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getPricing } from './api'
import { DEFAULT_TOKEN_UNIT, EXCLUDED_GROUPS, SORT_OPTIONS } from './constants'
import { useBillingTime } from './hooks/use-billing-time'
import { getDynamicPricingSummary } from './lib/dynamic-price'
import { filterByGroup, sortModels } from './lib/filters'
import {
  formatGroupPriceAdjustment,
  getDisplayGroupRatio,
  isTokenBasedModel,
} from './lib/model-helpers'
import { withBasePricing } from './lib/plugin-pricing'
import { formatPrice, formatRequestPrice } from './lib/price'
import type { PriceType, PricingModel } from './types'

declare global {
  interface Window {
    exaiHomePricing?: Promise<
      [
        PromiseSettledResult<Awaited<ReturnType<typeof getStatus>>>,
        PromiseSettledResult<Awaited<ReturnType<typeof getPricing>>>,
      ]
    >
  }
}

const priceColumns = [
  { name: 'Input', type: 'input', fields: ['inputPrice'] },
  { name: 'Output', type: 'output', fields: ['outputPrice'] },
  {
    name: 'Cache Write',
    type: 'create_cache',
    fields: ['cacheCreatePrice', 'cacheCreate1hPrice', 'cacheCreate12hPrice'],
  },
  { name: 'Cache Read', type: 'cache', fields: ['cacheReadPrice'] },
] as const

function HomePriceRow(props: { model: PricingModel; group: string }) {
  const { t } = useTranslation()
  const model = withBasePricing(props.model)
  const billingTime = useBillingTime(model.billing_expr)
  const dynamic = getDynamicPricingSummary(model, {
    preferStandardTier: true,
    tokenUnit: DEFAULT_TOKEN_UNIT,
    groupRatioMultiplier: getDisplayGroupRatio(model, props.group),
    now: billingTime === undefined ? undefined : new Date(billingTime),
  })
  const tokenUnit = t('{{unit}} tokens', { unit: '1M' })
  const requestPrice = dynamic?.entries.find(
    (entry) => entry.unit === 'request' || entry.unit === 'image'
  )
  let perCall: string | undefined
  if (
    dynamic &&
    !dynamic.isTaskUsage &&
    !dynamic.isMixedBilling &&
    requestPrice
  ) {
    perCall = `${requestPrice.formattedRange ?? requestPrice.formatted} / ${t(requestPrice.unit === 'image' ? 'Per image' : 'Per-call')}`
  } else if (
    !dynamic &&
    model.quota_type === 1 &&
    typeof model.model_price === 'number'
  ) {
    perCall = `${formatRequestPrice(model, false, 1, 1, props.group)} / ${t('Per-call')}`
  }
  const fullRowCallPrice =
    perCall && !dynamic?.entries.some((entry) => entry.unit === 'token')
  const showDetails = Boolean(
    dynamic &&
    (dynamic.isTaskUsage ||
      dynamic.isSpecialExpression ||
      dynamic.isMixedBilling ||
      dynamic.hasRequestRules ||
      dynamic.tierCount > 1)
  )
  const link = `/pricing/${encodeURIComponent(model.model_name)}?group=${encodeURIComponent(props.group)}`

  function staticPrice(type: PriceType): string | undefined {
    if (dynamic || model.billing_usage_schema || !isTokenBasedModel(model)) {
      return undefined
    }
    if (type === 'cache' && model.cache_ratio == null) return undefined
    if (type === 'create_cache' && model.create_cache_ratio == null) {
      return undefined
    }
    return formatPrice(
      model,
      type,
      DEFAULT_TOKEN_UNIT,
      false,
      1,
      1,
      props.group
    )
  }

  return (
    <TableRow>
      <TableHead scope='row'>
        <a className='home-model-id' href={link}>
          {model.display_name ? (
            <span className='inline-flex items-center gap-1.5'>
              {model.icon && getLobeIcon(model.icon, 16)}
              {model.display_name}
            </span>
          ) : (
            model.model_name
          )}
        </a>
        {model.display_name && <small>{model.model_name}</small>}
        {perCall && !fullRowCallPrice && <small>{perCall}</small>}
        {dynamic?.isTimePricing && <small>{t('Current period price')}</small>}
        {showDetails && (
          <a className='home-price-detail' href={link}>
            {t('View details')}
          </a>
        )}
      </TableHead>
      {fullRowCallPrice ? (
        <TableCell
          className='home-price-per-call'
          colSpan={priceColumns.length}
          data-label={t('Per Request')}
        >
          <span className='home-price-value'>{perCall}</span>
        </TableCell>
      ) : (
        priceColumns.map((column) => {
          const prices =
            dynamic && !dynamic.isTaskUsage && !dynamic.isMixedBilling
              ? dynamic.entries.filter(
                  (entry) =>
                    entry.unit === 'token' &&
                    column.fields.some((field) => field === entry.field)
                )
              : []
          const price = staticPrice(column.type)
          return (
            <TableCell key={column.type} data-label={t(column.name)}>
              {prices.map((entry) => (
                <div className='home-price-value' key={entry.key}>
                  {column.type === 'create_cache' && (
                    <small>{t(entry.shortLabel)}</small>
                  )}
                  {entry.formattedRange ?? entry.formatted}
                  <small> / {tokenUnit}</small>
                </div>
              ))}
              {price && (
                <div className='home-price-value'>
                  {price}
                  <small> / {tokenUnit}</small>
                </div>
              )}
              {!prices.length && !price && (
                <span className='home-price-empty'>—</span>
              )}
            </TableCell>
          )
        })
      )}
    </TableRow>
  )
}

export function HomeModelCatalog() {
  const { t } = useTranslation()
  const [selectedGroup, setSelectedGroup] = useState('')
  const query = useQuery({
    queryKey: ['home-public-pricing'],
    queryFn: async ({ signal }) => {
      const config = {
        signal,
        timeout: 8000,
        skipAuthRefresh: true,
        skipErrorHandler: true,
        skipBusinessError: true,
      }
      const preloaded = window.exaiHomePricing
      delete window.exaiHomePricing
      const [status, pricing] = await (preloaded ??
        Promise.allSettled([getStatus(config), getPricing(config)]))
      if (status.status === 'rejected') throw status.reason
      const access = getModuleAccessFromStatus(status.value, 'pricing')
      if (!access.enabled || access.requireAuth) return null
      if (pricing.status === 'rejected') throw pricing.reason
      useSystemConfigStore
        .getState()
        .setConfig(mapStatusDataToConfig(status.value))
      return requireServerSuccess(pricing.value)
    },
  })

  if (query.isPending) return <p role='status'>{t('Loading...')}</p>
  if (query.isError) {
    return (
      <div className='home-price-error' role='alert'>
        <p>{t('Failed to load')}</p>
        <button
          className='btn'
          type='button'
          onClick={() => void query.refetch()}
        >
          {t('Retry')}
        </button>
      </div>
    )
  }
  const pricing = query.data
  if (!pricing) return <p>{t('No models available')}</p>

  const usedGroups = new Set(
    pricing.data.flatMap((model) => model.enable_groups || [])
  )
  const groups = Object.entries(pricing.usable_group).filter(
    ([key]) => usedGroups.has(key) && !EXCLUDED_GROUPS.includes(key)
  )
  const group = groups.some(([key]) => key === selectedGroup)
    ? selectedGroup
    : groups[0]?.[0]
  if (!group) return <p>{t('No models available')}</p>
  const models = sortModels(
    filterByGroup(pricing.data, group),
    SORT_OPTIONS.RECOMMENDED,
    pricing.model_order
  )

  return (
    <>
      <fieldset className='home-price-groups'>
        <legend>
          {t('Choose Group')}
          <small>{t('Changes are relative to EXAI base prices.')}</small>
        </legend>
        <div>
          {groups.map(([key, name]) => {
            const ratio = pricing.group_ratio[key]
            const adjustment = formatGroupPriceAdjustment(ratio, t)
            return (
              <label key={key}>
                <input
                  type='radio'
                  name='home-price-group'
                  checked={key === group}
                  onChange={() => setSelectedGroup(key)}
                />
                <span className='home-price-group-card'>
                  <span className='home-price-group-name'>{name || key}</span>
                  {adjustment && (
                    <Badge
                      className='home-price-adjustment'
                      data-direction={ratio < 1 ? 'down' : 'up'}
                    >
                      {adjustment}
                    </Badge>
                  )}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className='home-price-table'>
        <Table withContainer={false} aria-label={t('Pricing by Group')}>
          <TableHeader>
            <TableRow>
              <TableHead scope='col'>{t('Model')} ID</TableHead>
              {priceColumns.map((column) => (
                <TableHead key={column.type} scope='col'>
                  {t(column.name)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((model) => (
              <HomePriceRow
                key={model.model_name}
                group={group}
                model={{ ...model, group_ratio: pricing.group_ratio }}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
