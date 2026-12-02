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
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Turnstile } from '@/components/turnstile'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AccountSecurityResult } from '@/features/profile/types'
import { useAccountSecurity } from '@/features/security/hooks/use-account-security'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { useAuthRedirect } from '../hooks/use-auth-redirect'
import { useTurnstile } from '../hooks/use-turnstile'
import { SecureVerificationDialog } from '../secure-verification/components/secure-verification-dialog'
import type { LoginResponse } from '../types'

interface PhoneSMSStart extends AccountSecurityResult {
  flow_token: string
  resend_after: number
}

export function PhoneSMSForm(props: {
  binding?: boolean
  redirectTo?: string
}) {
  const { t } = useTranslation()
  const phoneId = useId()
  const codeId = useId()
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [flowToken, setFlowToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [captchaKey, setCaptchaKey] = useState(0)
  const security = useAccountSecurity()
  const captcha = useTurnstile()
  const { handleLoginResult } = useAuthRedirect()
  const binding = useQuery({
    queryKey: ['exai-phone-binding', security.sessionKey],
    enabled: Boolean(props.binding),
    queryFn: async ({ signal }) =>
      requireServerSuccess(
        (await api.get('/api/user/self/phone', { signal })).data
      ).data as { bound: boolean },
  })

  useEffect(() => {
    if (cooldown === 0) return
    const timer = window.setTimeout(() => setCooldown(0), cooldown * 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const validPhone = /^(?:\+86)?1[3-9][0-9]{9}$/.test(phone.trim())
  const endpoint = props.binding
    ? '/api/user/self/phone'
    : '/api/user/login/phone'

  async function send() {
    if (!validPhone || busy || security.pending || cooldown > 0) return
    setCode('')
    setFlowToken('')
    setBusy(true)
    try {
      let result: PhoneSMSStart | undefined
      if (props.binding) {
        result = await security.run(async (signal) => {
          const proof = await security.verify(
            {
              scope: 'account.binding.bind',
              context: { provider: 'exai-phone', phone },
            },
            signal
          )
          const response = await api.post(
            `${endpoint}/send`,
            { phone },
            {
              signal,
              headers: { 'X-Security-Proof': proof },
              skipBusinessError: true,
            }
          )
          return requireServerSuccess(response.data).data as PhoneSMSStart
        })
      } else {
        if (!captcha.validateTurnstile()) return
        const turnstile = captcha.turnstileToken
        if (captcha.isTurnstileEnabled) {
          captcha.setTurnstileToken('')
          setCaptchaKey((previous) => previous + 1)
        }
        const response = await api.post(
          `${endpoint}/send`,
          { phone },
          {
            params: { turnstile },
            skipAuthRefresh: true,
            skipBusinessError: true,
          }
        )
        result = requireServerSuccess(response.data).data as PhoneSMSStart
      }
      if (result) {
        setFlowToken(result.flow_token)
        setCooldown(result.resend_after)
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }

  async function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !flowToken || !/^[0-9]{6}$/.test(code)) return
    setBusy(true)
    const payload = { phone, code, flow_token: flowToken }
    try {
      if (props.binding) {
        await security.run(async (signal) => {
          const response = requireServerSuccess(
            (
              await api.post(endpoint, payload, {
                signal,
                skipBusinessError: true,
              })
            ).data
          )
          setFlowToken('')
          setCode('')
          void binding.refetch()
          return response.data as AccountSecurityResult & { bound: boolean }
        })
      } else {
        const response = requireServerSuccess(
          (
            await api.post<LoginResponse>(endpoint, payload, {
              skipAuthRefresh: true,
              skipBusinessError: true,
            })
          ).data
        )
        setFlowToken('')
        setCode('')
        await handleLoginResult(response.data, props.redirectTo)
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }

  if (props.binding && (!binding.data || binding.data.bound)) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('Phone number')}
        {binding.data?.bound ? ` · ${t('Bound')}` : ''}
      </p>
    )
  }

  return (
    <>
      <form className='space-y-3' onSubmit={finish}>
        <div className='space-y-2'>
          <Label htmlFor={phoneId}>{t('Phone number')} (+86)</Label>
          <Input
            id={phoneId}
            type='tel'
            autoComplete='tel'
            maxLength={14}
            value={phone}
            disabled={busy}
            onChange={(event) => {
              setPhone(event.target.value)
              setFlowToken('')
              setCode('')
            }}
          />
        </div>
        {!props.binding && captcha.isTurnstileEnabled && (
          <Turnstile
            key={captchaKey}
            siteKey={captcha.turnstileSiteKey}
            onVerify={captcha.setTurnstileToken}
            onExpire={() => captcha.setTurnstileToken('')}
          />
        )}
        <div className='space-y-2'>
          <Label htmlFor={codeId}>{t('Verification code')}</Label>
          <div className='flex gap-2'>
            <Input
              id={codeId}
              autoComplete='one-time-code'
              inputMode='numeric'
              maxLength={6}
              value={code}
              disabled={busy || !flowToken}
              onChange={(event) => setCode(event.target.value)}
            />
            <Button
              type='button'
              variant='outline'
              disabled={busy || !validPhone || cooldown > 0}
              onClick={() => void send()}
            >
              {t('Send code')}
            </Button>
          </div>
        </div>
        <Button
          className='w-full'
          disabled={busy || !flowToken || !/^[0-9]{6}$/.test(code)}
        >
          {t(props.binding ? 'Bind' : 'Sign in')}
        </Button>
      </form>
      {props.binding && security.showVerification && (
        <SecureVerificationDialog {...security.verificationDialogProps} />
      )}
    </>
  )
}
