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
import { Link, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { PhoneSMSForm } from '../components/phone-sms-form'
import { TermsFooter } from '../components/terms-footer'
import { UserAuthForm } from './components/user-auth-form'

export function SignIn() {
  const { t } = useTranslation()
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  const { status } = useStatus()
  const [showOtherMethods, setShowOtherMethods] = useState(false)
  const phoneLoginAvailable = status?.phone_login_enabled === true
  const showPhoneLogin = phoneLoginAvailable && !showOtherMethods

  return (
    <AuthLayout>
      <div className='grid w-full min-w-0 gap-6'>
        <div className='space-y-2'>
          <h2 className='text-left text-2xl font-semibold tracking-tight'>
            {t('Sign in')}
          </h2>
          {!status?.self_use_mode_enabled &&
            status?.register_enabled !== false && (
              <p className='text-muted-foreground text-left text-sm sm:text-base'>
                {t("Don't have an account?")}{' '}
                <Link
                  to='/sign-up'
                  className='hover:text-primary font-medium underline underline-offset-4'
                >
                  {t('Sign up')}
                </Link>
              </p>
            )}
        </div>

        <div className='grid min-w-0 gap-3'>
          {showPhoneLogin ? (
            <PhoneSMSForm redirectTo={redirect} />
          ) : (
            <UserAuthForm redirectTo={redirect} />
          )}
          {phoneLoginAvailable && (
            <Button
              type='button'
              variant='outline'
              className='h-12 w-full rounded-md'
              onClick={() => setShowOtherMethods((shown) => !shown)}
            >
              {t(
                showPhoneLogin
                  ? 'Other sign-in methods'
                  : 'Sign in with phone number'
              )}
            </Button>
          )}
        </div>

        <TermsFooter status={status} className='text-left leading-relaxed' />
      </div>
    </AuthLayout>
  )
}
