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
import { ImageIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { localImages } from '@/features/image-studio/history'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { quotaUnitsToDollars } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

type TaskLog = {
  id: string
  model: string
  started_at: number
  duration: number | null
  status: 'success' | 'failed' | 'pending'
  quote: number | null
}

const pageSize = 15

export function ImageTaskLogs() {
  const { t, i18n } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const images = useQuery({
    queryKey: ['image-studio-local-previews', userId],
    queryFn: () => (userId ? localImages(userId) : Promise.resolve([])),
    enabled: Boolean(userId),
    retry: false,
  })
  const [search, setSearch] = useState('')
  const [taskId, setTaskId] = useState('')
  const [page, setPage] = useState(1)
  const dateFormat = new Intl.DateTimeFormat(
    toIntlLocale(i18n.resolvedLanguage || i18n.language),
    { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Shanghai' }
  )
  const statuses = {
    success: t('Completed'),
    failed: t('Failed'),
    pending: t('Pending'),
  }
  const logs = useQuery({
    queryKey: ['image-studio-logs', userId, page, taskId],
    queryFn: async ({ signal }) => {
      const response = await api.get<{
        data: { items: TaskLog[]; total: number }
      }>('/api/image-studio/logs', {
        params: { p: page, page_size: pageSize, task_id: taskId },
        signal,
        skipErrorHandler: true,
      })
      return requireServerSuccess(response.data).data
    },
    enabled: Boolean(userId),
    retry: false,
  })

  return (
    <section
      aria-label={t('Image Logs')}
      className='min-w-0 overflow-hidden rounded-xl border'
    >
      <form
        className='bg-muted/30 flex flex-wrap items-center gap-2 border-b p-3'
        onSubmit={(event) => {
          event.preventDefault()
          setPage(1)
          setTaskId(search.trim())
        }}
      >
        <Input
          aria-label={t('Task ID')}
          placeholder={t('Task ID')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className='min-w-0 flex-1 sm:max-w-xs'
        />
        <Button type='submit' variant='secondary'>
          {t('Search')}
        </Button>
        <Button
          type='button'
          variant='outline'
          disabled={logs.isFetching}
          onClick={() => void logs.refetch()}
        >
          {t('Refresh')}
        </Button>
        <span className='text-muted-foreground ms-auto text-xs'>
          Asia/Shanghai
        </span>
      </form>
      <Table className='min-w-[42rem]'>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Model')}</TableHead>
            <TableHead>{t('Time')}</TableHead>
            <TableHead>{t('Duration')}</TableHead>
            <TableHead>{t('Task ID')}</TableHead>
            <TableHead>{t('Estimated cost')}</TableHead>
            <TableHead>{t('Status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.data?.items.map((row) => {
            const preview = images.data?.find((image) => image.id === row.id)
            return (
              <TableRow key={row.id}>
                <TableCell>
                  <div className='flex items-center gap-2'>
                    <span className='bg-muted grid size-9 shrink-0 place-items-center overflow-hidden rounded-md'>
                      {preview ? (
                        <LocalImagePreview blob={preview.blob} />
                      ) : (
                        <ImageIcon
                          className='text-muted-foreground size-4'
                          aria-hidden
                        />
                      )}
                    </span>
                    <span>{row.model || '—'}</span>
                  </div>
                </TableCell>
                <TableCell>
                  {dateFormat.format(row.started_at * 1000)}
                </TableCell>
                <TableCell>
                  {row.duration === null ? '—' : `${row.duration}s`}
                </TableCell>
                <TableCell>
                  <div className='flex items-center gap-1'>
                    <code className='font-mono'>{row.id}</code>
                    <CopyButton value={row.id} aria-label={t('Copy')} />
                  </div>
                </TableCell>
                <TableCell>
                  {row.quote === null
                    ? '—'
                    : row.quote === 0
                      ? t('Free')
                      : formatBillingCurrencyFromUSD(
                          quotaUnitsToDollars(row.quote),
                          { digitsSmall: 4, digitsLarge: 4, abbreviate: false }
                        )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      row.status === 'failed'
                        ? 'destructive'
                        : row.status === 'pending'
                          ? 'warning'
                          : 'outline'
                    }
                    className={
                      row.status === 'success'
                        ? 'border-success/30 text-success'
                        : undefined
                    }
                  >
                    {statuses[row.status]}
                  </Badge>
                </TableCell>
              </TableRow>
            )
          })}
          {!logs.data?.items.length && (
            <TableRow>
              <TableCell
                colSpan={6}
                className='text-muted-foreground h-24 text-center'
              >
                <span role={logs.isError ? 'alert' : 'status'}>
                  {logs.isError
                    ? t('Failed to load')
                    : logs.isPending
                      ? t('Loading...')
                      : t('No records')}
                </span>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {(page > 1 || (logs.data?.total ?? 0) > pageSize) && (
        <div className='flex justify-end gap-2 border-t p-3'>
          <Button
            variant='outline'
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {t('Previous')}
          </Button>
          <Button
            variant='outline'
            disabled={page * pageSize >= (logs.data?.total ?? 0)}
            onClick={() => setPage(page + 1)}
          >
            {t('Next')}
          </Button>
        </div>
      )}
    </section>
  )
}

function LocalImagePreview({ blob }: { blob: Blob }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  if (!url) return null
  return (
    <a
      href={url}
      target='_blank'
      rel='noopener noreferrer'
      aria-label={t('Preview')}
      className='block size-9'
    >
      <img src={url} alt='' className='size-full object-cover' />
    </a>
  )
}
