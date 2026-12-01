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
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type LegalConsentProps = {
  documents: { href: string; label: string }[]
  checked: boolean
  onCheckedChange: (nextValue: boolean) => void
  className?: string
}

export function LegalConsent(props: LegalConsentProps) {
  const { t } = useTranslation()
  const id = useId()

  if (props.documents.length === 0) return null

  return (
    <div
      className={cn(
        'border-border/60 bg-muted/40 flex items-start gap-3 rounded-md border p-3',
        props.className
      )}
    >
      <Checkbox
        id={id}
        checked={props.checked}
        onCheckedChange={props.onCheckedChange}
        aria-labelledby={`${id}-label ${id}-documents`}
        className='mt-0.5'
      />
      <div className='text-muted-foreground text-left text-xs leading-5'>
        <Label
          id={`${id}-label`}
          htmlFor={id}
          className='inline text-xs font-normal'
        >
          {t('I have read and agree to the')}
        </Label>{' '}
        <span id={`${id}-documents`}>
          {props.documents.map((document, index) => (
            <span key={document.href + document.label}>
              {index > 0 && t(', ')}
              <a
                href={document.href}
                target='_blank'
                rel='noopener noreferrer'
                className='text-primary underline underline-offset-2'
              >
                {document.label}
              </a>
            </span>
          ))}
        </span>
      </div>
    </div>
  )
}
