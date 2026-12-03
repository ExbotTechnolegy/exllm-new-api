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
import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { PricingCatalog } from '@/features/pricing/catalog'
import type { ModelDetailsDrawerProps } from '@/features/pricing/components/model-details'
import { useStatus } from '@/hooks/use-status'
import { getModuleAccessFromStatus } from '@/lib/nav-modules'
import { statusQueryOptions } from '@/lib/status-query'

const LazyDetailsDrawer = lazy(async () => {
  const { ModelDetailsDrawer } =
    await import('@/features/pricing/components/model-details')
  return { default: ModelDetailsDrawer }
})

function HomeDetailsDrawer(props: ModelDetailsDrawerProps) {
  return (
    <Suspense fallback={null}>
      <LazyDetailsDrawer {...props} />
    </Suspense>
  )
}

export function HomeModelCatalog() {
  const { t } = useTranslation()
  const { status, loading, error } = useStatus()
  const queryClient = useQueryClient()
  if (loading) return <p role='status'>{t('Loading...')}</p>
  if (error || !status) {
    return (
      <div role='alert' className='flex flex-wrap items-center gap-3 py-3'>
        <p>{t('Failed to load')}</p>
        <Button
          type='button'
          variant='outline'
          onClick={() =>
            void queryClient.refetchQueries({
              queryKey: statusQueryOptions.queryKey,
            })
          }
        >
          {t('Retry')}
        </Button>
      </div>
    )
  }
  const access = getModuleAccessFromStatus(status, 'pricing')
  if (!access.enabled || access.requireAuth) {
    return <p className='text-muted-foreground'>{t('No models available')}</p>
  }
  return <PricingCatalog embedded DetailsDrawer={HomeDetailsDrawer} />
}
