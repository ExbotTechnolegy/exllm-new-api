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
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { LegalConsent } from '@/components/legal-consent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AccountSecurityResult } from '@/features/profile/types'
import { useAccountSecurity } from '@/features/security/hooks/use-account-security'
import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { useAuthRedirect } from '../hooks/use-auth-redirect'
import { getRegistrationLegalDocuments } from '../lib/registration-legal'
import { getAffiliateCode } from '../lib/storage'
import { SecureVerificationDialog } from '../secure-verification/components/secure-verification-dialog'
import type { ApiResponse, LoginResponse } from '../types'

interface PhoneSMSStart extends AccountSecurityResult {
  flow_token: string
}

interface PhoneCaptcha {
  id: string
  image: string
}

const codeActionClass = 'h-12 w-[132px] max-w-[45%] shrink-0'

export function PhoneSMSForm(props: {
  binding?: boolean
  onBound?: () => void
  registration?: boolean
  redirectTo?: string
}) {
  const { t } = useTranslation()
  const phoneId = useId()
  const codeId = useId()
  const captchaId = useId()
  const [agreed, setAgreed] = useState(false)
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [flowToken, setFlowToken] = useState('')
  const [resending, setResending] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [captchaKey, setCaptchaKey] = useState(0)
  const [captcha, setCaptcha] = useState<PhoneCaptcha>()
  const [imageCode, setImageCode] = useState('')
  const security = useAccountSecurity()
  const { handleLoginResult } = useAuthRedirect()
  const { status } = useStatus()
  const legalDocuments = props.registration
    ? getRegistrationLegalDocuments(status, t)
    : []
  const consentPending = legalDocuments.length > 0 && !agreed

  const validPhone = /^(?:\+86)?1[3-9][0-9]{9}$/.test(phone.trim())
  const showResend = flowToken !== '' && !resending
  const showCaptcha = validPhone && !showResend
  const captchaReady = Boolean(captcha && /^(0|[1-9][0-9]?|100)$/.test(imageCode))

  useEffect(() => {
    if (!showCaptcha) return
    const controller = new AbortController()
    void api
      .get<{ success: boolean; message?: string; data?: PhoneCaptcha }>(
        '/api/user/phone/captcha',
        {
          signal: controller.signal,
          timeout: 10000,
          disableDuplicate: true,
          skipAuthRefresh: true,
          skipBusinessError: true,
        }
      )
      .then((response) => {
        if (!controller.signal.aborted) {
          setCaptcha(requireServerSuccess(response.data).data)
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) handleServerError(error)
      })
    return () => controller.abort()
  }, [showCaptcha, captchaKey])

  function refreshCaptcha() {
    setCaptcha(undefined)
    setImageCode('')
    setCaptchaKey((previous) => previous + 1)
  }

  let endpoint = '/api/user/login/phone'
  let submitLabel = 'Sign in'
  if (props.binding) {
    endpoint = '/api/user/phone'
    submitLabel = 'Bind'
  } else if (props.registration) {
    endpoint = '/api/user/register/phone'
    submitLabel = 'Create an account'
  }

  async function send() {
    if (
      !validPhone ||
      !captcha ||
      !captchaReady ||
      busy ||
      sending.current ||
      security.pending ||
      consentPending
    ) {
      return
    }
    sending.current = true
    setBusy(true)
    const captchaHeaders = {
      'X-Phone-Captcha-Id': captcha.id,
      'X-Phone-Captcha-Code': imageCode,
    }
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
              timeout: 15000,
              headers: { ...captchaHeaders, 'X-Security-Proof': proof },
              skipBusinessError: true,
            }
          )
          return requireServerSuccess(response.data).data as PhoneSMSStart
        })
      } else {
        const response = await api.post(
          `${endpoint}/send`,
          props.registration
            ? { phone, agreed_to_legal_terms: agreed }
            : { phone },
          {
            headers: captchaHeaders,
            timeout: 15000,
            skipAuthRefresh: true,
            skipBusinessError: true,
          }
        )
        result = requireServerSuccess(response.data).data as PhoneSMSStart
      }
      if (result) {
        setCode('')
        setFlowToken(result.flow_token)
        setResending(false)
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      refreshCaptcha()
      sending.current = false
      setBusy(false)
    }
  }

  async function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || consentPending || !flowToken || !/^[0-9]{6}$/.test(code)) {
      return
    }
    setBusy(true)
    const payload = { phone, code, flow_token: flowToken }
    try {
      if (props.binding) {
        const bound = await security.run(async (signal) => {
          const response = requireServerSuccess(
            (
              await api.post(endpoint, payload, {
                signal,
                timeout: 15000,
                skipBusinessError: true,
              })
            ).data
          )
          return response.data as AccountSecurityResult & { bound: boolean }
        })
        if (bound?.bound) {
          props.onBound?.()
        }
      } else if (props.registration) {
        const response = await api.post<ApiResponse>(
          endpoint,
          {
            ...payload,
            agreed_to_legal_terms: agreed,
            aff_code: getAffiliateCode(),
          },
          { skipAuthRefresh: true, skipBusinessError: true }
        )
        const result = requireServerSuccess(response.data)
        toast.success(t('Account created successfully'))
        await handleLoginResult(result.data, '/security?setup_login=true')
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

  return (
    <>
      <form
        className={
          props.binding || props.registration ? 'space-y-3' : 'grid gap-4'
        }
        onSubmit={finish}
      >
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
              const nextPhone = event.target.value
              setPhone(nextPhone)
              if (!/^(?:\+86)?1[3-9][0-9]{9}$/.test(nextPhone.trim())) {
                setCaptcha(undefined)
                setImageCode('')
              }
              setFlowToken('')
              setResending(false)
              setCode('')
            }}
          />
        </div>
        {showCaptcha && (
          <div className='space-y-2'>
            <Label htmlFor={captchaId}>{t('Image verification code')}</Label>
            <div className='flex gap-2'>
              <Input
                id={captchaId}
                className='h-12'
                autoComplete='off'
                inputMode='numeric'
                maxLength={3}
                value={imageCode}
                disabled={busy || !captcha}
                onChange={(event) => setImageCode(event.target.value)}
              />
              <Button
                type='button'
                variant='outline'
                aria-label={t('Refresh verification image')}
                className={cn(codeActionClass, 'overflow-hidden p-0')}
                disabled={busy}
                onClick={refreshCaptcha}
              >
                {captcha ? (
                  <img
                    src={`data:image/png;base64,${captcha.image}`}
                    alt={t('Image verification code')}
                    width={132}
                    height={48}
                    className='size-full object-contain'
                  />
                ) : (
                  <span className='px-3'>{t('Refresh')}</span>
                )}
              </Button>
            </div>
          </div>
        )}
        <div className='space-y-2'>
          <Label htmlFor={codeId}>{t('Verification code')}</Label>
          <div className='flex gap-2'>
            <Input
              id={codeId}
              className='h-12'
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
              className={cn(codeActionClass, 'rounded-md')}
              disabled={
                busy ||
                consentPending ||
                !validPhone ||
                (!showResend && !captchaReady)
              }
              onClick={
                showResend ? () => setResending(true) : () => void send()
              }
            >
              {t(showResend ? 'Resend code' : 'Send code')}
            </Button>
          </div>
        </div>
        {props.registration && (
          <LegalConsent
            documents={legalDocuments}
            checked={agreed}
            onCheckedChange={setAgreed}
          />
        )}
        <Button
          type='submit'
          className='w-full'
          disabled={
            busy || consentPending || !flowToken || !/^[0-9]{6}$/.test(code)
          }
        >
          {t(submitLabel)}
        </Button>
      </form>
      {props.binding && security.showVerification && (
        <SecureVerificationDialog {...security.verificationDialogProps} />
      )}
    </>
  )
}
