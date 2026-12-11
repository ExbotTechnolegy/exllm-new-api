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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Download, ImageIcon, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { localImages, type StudioImage } from './history'

type StudioModel = {
  model: string
  group: string
  group_label: string
  quota: number
  free: boolean
  resolutions?: string[]
}

type StudioOptions = {
  models: StudioModel[]
  remaining: number
  daily_limit: number
  balance: number
  quota_per_unit: number
}

const referenceTypes = ['image/png', 'image/jpeg', 'image/webp']
const referenceLimit = 16 * 1024 * 1024

type ReferenceImage = { mime_type: string; data: string }

type Generation = {
  reference_image?: ReferenceImage
  request_id: string
  model: string
  group: string
  resolution: string
  prompt: string
  mode: 'free' | 'paid'
  confirmed_quota: number
}

const labelFor = (option: StudioModel) =>
  `${option.model} · ${option.group_label}`
const keyFor = (option: StudioModel) => `${option.model}/${option.group}`

export function ImageStudio() {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState('')
  const [resolution, setResolution] = useState('1K')
  const [prompt, setPrompt] = useState('')
  const promptInput = useRef<HTMLTextAreaElement>(null)
  const [reference, setReference] = useState<ReferenceImage>()
  const [reading, setReading] = useState(false)
  const [referenceError, setReferenceError] = useState('')
  const [activeRequest, setActiveRequest] = useState<Generation>()
  const inFlight = Boolean(activeRequest)
  const running = useRef(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState<Generation>()
  const [confirmed, setConfirmed] = useState<Generation>()
  const [history, setHistory] = useState<StudioImage[]>([])
  const [historyUnavailable, setHistoryUnavailable] = useState(false)
  const [result, setResult] = useState<{ id: string; blob: Blob }>()
  const image = result?.blob
  const historyRevision = useRef(0)
  useEffect(() => {
    if (!userId) return
    const revision = ++historyRevision.current
    void localImages(userId)
      .then((items) => {
        if (historyRevision.current === revision) setHistory(items)
      })
      .catch(() => {
        if (historyRevision.current === revision) setHistoryUnavailable(true)
      })
    return () => {
      historyRevision.current++
    }
  }, [userId])
  const [preview, setPreview] = useState('')
  const options = useQuery({
    queryKey: ['image-studio', userId],
    queryFn: async ({ signal }) => {
      const response = await api.get<{ data: StudioOptions }>(
        '/api/image-studio',
        { signal, skipErrorHandler: true }
      )
      return requireServerSuccess(response.data).data
    },
    retry: false,
  })

  useEffect(() => {
    if (!image) return
    const temporary = URL.createObjectURL(image)
    setPreview(temporary)
    return () => URL.revokeObjectURL(temporary)
  }, [image])

  const studio = options.data
  const models = studio?.models ?? []
  const model =
    models.find((option) => keyFor(option) === selected) ?? models[0]
  const resolutions = model?.resolutions ?? ['1K']
  const outputSize = resolutions.includes(resolution) ? resolution : '1K'
  const free = Boolean(model?.free && studio && studio.remaining > 0)
  const quote = (quota: number) =>
    formatBillingCurrencyFromUSD(quota / (studio?.quota_per_unit ?? 1), {
      digitsSmall: 4,
      digitsLarge: 4,
      abbreviate: false,
    })
  const retryRequest =
    retry &&
    model &&
    retry.model === model.model &&
    retry.group === model.group &&
    retry.resolution === outputSize &&
    retry.prompt === prompt.trim() &&
    retry.reference_image === reference
      ? retry
      : undefined
  const displayedRequest = activeRequest ?? retryRequest
  const displayedFree = displayedRequest
    ? displayedRequest.mode === 'free'
    : free
  const estimatedPrice = quote(
    displayedRequest?.confirmed_quota ?? model?.quota ?? 0
  )
  let submitLabel = t('Generate image')
  if (inFlight) submitLabel = t('Generating…')
  else if (retryRequest) submitLabel = t('Retry')
  else if (free) submitLabel = t('Generate for free')
  else if (model) {
    submitLabel = t('Generate · Est. {{price}}', { price: estimatedPrice })
  }

  function chooseReference(blob: Blob, focusPrompt = false) {
    if (inFlight || reading || confirmed) return
    if (
      !referenceTypes.includes(blob.type) ||
      !blob.size ||
      blob.size > referenceLimit
    ) {
      setReferenceError(t('Choose a PNG, JPEG or WebP image up to 16 MiB.'))
      return
    }
    setReading(true)
    setReferenceError('')
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      setReference({
        mime_type: blob.type,
        data: url.slice(url.indexOf(',') + 1),
      })
      setError('')
      if (focusPrompt) promptInput.current?.focus()
    }
    reader.onerror = () =>
      setReferenceError(t('Could not read the image. Please try again.'))
    reader.onloadend = () => setReading(false)
    reader.readAsDataURL(blob)
  }

  async function generate(request: Generation) {
    if (running.current) return
    running.current = true
    setActiveRequest(request)
    setError('')
    try {
      const response = await api.post<Blob>(
        '/api/image-studio/generate',
        request,
        {
          responseType: 'blob',
          timeout: 130000,
          skipErrorHandler: true,
          disableDuplicate: true,
        }
      )
      if (!response.data.type.startsWith('image/')) {
        throw new Error('Unexpected image response')
      }
      const item = {
        id: request.request_id,
        blob: response.data,
        prompt: request.prompt,
        created: Date.now(),
      }
      setResult(item)
      if (userId) {
        const revision = ++historyRevision.current
        void localImages(userId, { ...item, userId })
          .then((items) => {
            if (historyRevision.current === revision) {
              setHistory(items)
              setHistoryUnavailable(false)
            }
          })
          .catch(() => {
            if (historyRevision.current === revision)
              setHistoryUnavailable(true)
          })
      }
      setRetry(undefined)
    } catch (cause) {
      const payload = isAxiosError(cause) ? cause.response?.data : undefined
      if (
        payload instanceof Blob &&
        payload.type.includes('application/json')
      ) {
        const message = await payload
          .text()
          .then(JSON.parse)
          .catch(() => null)
        setError(
          getServerErrorMessage(
            message,
            t('Image generation failed. Try again.')
          )
        )
        setRetry(undefined)
      } else {
        setError(
          t(
            'The request result is unknown. Retry to check it without starting a new generation.'
          )
        )
        setRetry(request)
      }
    } finally {
      setActiveRequest(undefined)
      running.current = false
      void options.refetch()
      void queryClient.invalidateQueries({ queryKey: ['image-studio-logs', userId] })
    }
  }

  function submit() {
    if (!model || !prompt.trim() || running.current || confirmed || reading)
      return
    if (retryRequest) {
      void generate(retryRequest)
      return
    }
    const request: Generation = {
      request_id: crypto.randomUUID(),
      ...(reference && { reference_image: reference }),
      model: model.model,
      group: model.group,
      resolution: outputSize,
      prompt: prompt.trim(),
      mode: free ? 'free' : 'paid',
      confirmed_quota: free ? 0 : model.quota,
    }
    if (free) void generate(request)
    else setConfirmed(request)
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Image Studio')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='grid items-start gap-4 px-3 pb-6 sm:px-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-6'>
          <Card className='min-w-0'>
            <CardHeader className='border-b'>
              <CardTitle>{t('Generate image')}</CardTitle>
              {studio && (
                <p className='text-muted-foreground text-sm tabular-nums'>
                  {t(
                    'Free today {{remaining}}/{{limit}} · Resets at 00:00 Beijing time',
                    {
                      remaining: studio.remaining,
                      limit: studio.daily_limit,
                    }
                  )}
                </p>
              )}
            </CardHeader>
            <CardContent>
              <form
                className='grid gap-4'
                onSubmit={(event) => {
                  event.preventDefault()
                  submit()
                }}
              >
                {options.isPending && <p role='status'>{t('Loading...')}</p>}
                {options.isError && (
                  <div role='alert' className='grid justify-items-start gap-2'>
                    <p>{t('Image generation is temporarily unavailable')}</p>
                    <Button
                      type='button'
                      variant='outline'
                      onClick={() => void options.refetch()}
                    >
                      {t('Retry')}
                    </Button>
                  </div>
                )}
                {studio && !models.length && <p>{t('No models available')}</p>}
                {model && (
                  <div className='grid gap-2'>
                    <Label htmlFor='studio-model'>{t('Model')}</Label>
                    <Select
                      value={keyFor(model)}
                      onValueChange={(value) => {
                        if (value) {
                          setSelected(value)
                          setResolution('1K')
                        }
                      }}
                      disabled={inFlight}
                    >
                      <SelectTrigger
                        id='studio-model'
                        className='w-full min-w-0'
                      >
                        <SelectValue>{labelFor(model)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {models.map((option) => (
                          <SelectItem
                            key={keyFor(option)}
                            value={keyFor(option)}
                          >
                            {labelFor(option)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {resolutions.length > 1 && (
                  <div className='grid gap-2'>
                    <Label htmlFor='studio-resolution'>
                      {t('Output image size')}
                    </Label>
                    <Select
                      value={outputSize}
                      onValueChange={(value) => {
                        if (value) setResolution(value)
                      }}
                      disabled={inFlight}
                    >
                      <SelectTrigger id='studio-resolution' className='w-full'>
                        <SelectValue>{outputSize}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {resolutions.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className='grid min-w-0 gap-2'>
                  <Label htmlFor='studio-reference'>
                    {t('Reference image (optional)')}
                  </Label>
                  <Input
                    type='file'
                    id='studio-reference'
                    accept={referenceTypes.join(',')}
                    disabled={inFlight || reading || Boolean(confirmed)}
                    aria-describedby='studio-reference-hint'
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) chooseReference(file)
                    }}
                  />
                  <p
                    id='studio-reference-hint'
                    className='text-muted-foreground text-xs'
                  >
                    {t('PNG, JPEG or WebP · Up to 16 MiB')}
                  </p>
                  {reference && (
                    <div className='flex flex-wrap items-center gap-2'>
                      <img
                        src={`data:${reference.mime_type};base64,${reference.data}`}
                        alt={t('Reference image')}
                        className='size-16 rounded-md border object-contain'
                      />
                      <Button
                        type='button'
                        size='sm'
                        variant='ghost'
                        disabled={inFlight || reading || Boolean(confirmed)}
                        onClick={() => {
                          setReference(undefined)
                          setReferenceError('')
                          setError('')
                        }}
                      >
                        {t('Remove')}
                      </Button>
                    </div>
                  )}
                  {referenceError && (
                    <p role='alert' className='text-destructive text-sm'>
                      {referenceError}
                    </p>
                  )}
                </div>
                <div className='grid gap-2'>
                  <Label htmlFor='studio-prompt'>{t('Prompt')}</Label>
                  <Textarea
                    ref={promptInput}
                    id='studio-prompt'
                    required
                    value={prompt}
                    maxLength={4000}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={t('Describe the image you want to create')}
                    className='min-h-36 resize-y'
                    disabled={inFlight || !model}
                  />
                </div>
                {studio && model && (
                  <dl className='bg-muted/50 grid gap-2 rounded-lg p-3 text-sm tabular-nums'>
                    <div className='flex justify-between gap-2'>
                      <dt>{t('Estimated price')}</dt>
                      <dd className='font-semibold'>
                        {displayedFree ? t('No charge') : estimatedPrice}
                      </dd>
                    </div>
                    <div className='text-muted-foreground flex justify-between gap-2'>
                      <dt>{t('Balance')}</dt>
                      <dd>{quote(studio.balance)}</dd>
                    </div>
                  </dl>
                )}
                {studio && studio.remaining > 0 && model && !model.free && (
                  <p className='text-muted-foreground -mt-2 text-sm'>
                    {t(
                      'This model uses paid generation. Free credits apply to trial models.'
                    )}
                  </p>
                )}
                {error && (
                  <p role='alert' className='text-destructive text-sm'>
                    {error}
                  </p>
                )}
                <Button
                  type='submit'
                  disabled={inFlight || reading || !model || !prompt.trim()}
                >
                  {inFlight ? (
                    <Loader2 className='animate-spin' aria-hidden />
                  ) : (
                    <Sparkles aria-hidden />
                  )}
                  {submitLabel}
                </Button>
              </form>
            </CardContent>
          </Card>
          <Card className='min-w-0'>
            <CardHeader className='border-b'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <CardTitle>{t('Image Preview')}</CardTitle>
                {preview && image && (
                  <div className='flex flex-wrap gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={inFlight || reading || Boolean(confirmed)}
                      onClick={() => chooseReference(image, true)}
                    >
                      {t('Continue editing')}
                    </Button>
                    <Button
                      variant='outline'
                      size='sm'
                      nativeButton={false}
                      render={
                        <a
                          href={preview}
                          download={`exai-image.${image.type.split('/')[1]}`}
                        />
                      }
                    >
                      <Download aria-hidden />
                      {t('Download')}
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className='space-y-3'>
              {preview && inFlight && (
                <div
                  role='status'
                  className='bg-primary/5 text-primary flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium'
                >
                  <Loader2
                    className='size-4 shrink-0 motion-safe:animate-spin'
                    aria-hidden
                  />
                  {t('Generating a new image…')}
                </div>
              )}
              <div className='bg-muted/40 relative grid min-h-64 place-items-center overflow-hidden rounded-lg border border-dashed p-3 sm:min-h-96'>
                {preview ? (
                  <img
                    src={preview}
                    alt={t('Generated image')}
                    className='max-h-[65vh] max-w-full rounded object-contain'
                  />
                ) : (
                  <div
                    role='status'
                    className='text-muted-foreground flex flex-col items-center gap-3 text-center text-sm'
                  >
                    {inFlight ? (
                      <Loader2 className='size-8 animate-spin' aria-hidden />
                    ) : (
                      <ImageIcon className='size-8' aria-hidden />
                    )}
                    {inFlight
                      ? t('Generating…')
                      : t('Your generated image will appear here')}
                  </div>
                )}
              </div>
              {history.length > 0 && (
                <section
                  aria-label={t('Recent images on this browser')}
                  className='grid min-w-0 gap-2'
                >
                  <h3 className='text-sm font-medium'>
                    {t('Recent images on this browser')}
                  </h3>
                  <div className='grid grid-cols-4 gap-2 sm:grid-cols-8'>
                    {history.map((item) => (
                      <HistoryThumbnail
                        key={item.id}
                        item={item}
                        selected={result?.id === item.id}
                        onSelect={() => setResult(item)}
                      />
                    ))}
                  </div>
                </section>
              )}
              {historyUnavailable && (
                <p role='status' className='text-muted-foreground text-xs'>
                  {t('Browser image history is unavailable.')}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
        <ConfirmDialog
          open={Boolean(confirmed)}
          onOpenChange={(open) => {
            if (!open) setConfirmed(undefined)
          }}
          title={t('Confirm paid generation')}
          desc={t('Generate one image for an estimated {{price}}?', {
            price: quote(confirmed?.confirmed_quota ?? 0),
          })}
          confirmText={t('Confirm payment')}
          handleConfirm={() => {
            if (!confirmed) return
            setConfirmed(undefined)
            void generate(confirmed)
          }}
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function HistoryThumbnail({
  item,
  selected,
  onSelect,
}: {
  item: StudioImage
  selected: boolean
  onSelect: () => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(item.blob)
    setUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [item.blob])
  return (
    <Button
      type='button'
      variant='outline'
      aria-pressed={selected}
      aria-label={item.prompt}
      title={item.prompt}
      onClick={onSelect}
      className='aria-pressed:ring-primary aspect-square h-auto w-full min-w-0 overflow-hidden p-0 aria-pressed:ring-2'
    >
      {url && <img src={url} alt='' className='size-full object-cover' />}
    </Button>
  )
}
