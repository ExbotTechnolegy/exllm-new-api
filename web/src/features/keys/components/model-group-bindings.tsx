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
import { useTranslation } from 'react-i18next'

import { getLobeIcon } from '@/lib/lobe-icon'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { ApiKeyGroupOption } from './api-key-group-combobox'

const vendors = [
  {
    name: 'OpenAI',
    icon: 'OpenAI',
    families: [
      ['codex', 'Codex (OpenAI)'],
      ['gpt-image', 'GPT Image (OpenAI)'],
    ],
  },
  {
    name: 'Anthropic',
    icon: 'Claude.Color',
    families: [['claude', 'Claude (Anthropic)']],
  },
  {
    name: 'Google',
    icon: 'Gemini.Color',
    families: [
      ['gemini', 'Gemini'],
      ['gemini-image', 'Gemini Image (Google)'],
    ],
  },
  {
    name: 'DeepSeek',
    icon: 'DeepSeek.Color',
    families: [['deepseek', 'DeepSeek']],
  },
] as const

type Props = {
  groups: (ApiKeyGroupOption & { family?: string })[]
  value: Record<string, string>
  onChange: (bindings: Record<string, string>) => void
}

export function ModelGroupBindings({ groups, value, onChange }: Props) {
  const { t } = useTranslation()
  const availableVendors = vendors
    .map((vendor) => ({
      ...vendor,
      rows: vendor.families
        .map(([family, name]) => ({
          family,
          name,
          options: groups.filter((group) => group.family === family),
        }))
        .filter(({ family, options }) => options.length || value[family]),
    }))
    .filter((vendor) => vendor.rows.length)

  if (!availableVendors.length) return null

  return (
    <fieldset className='grid min-w-0 gap-3'>
      <legend className='mb-1 text-sm font-medium'>
        {t('Model pricing groups')}
      </legend>
      <p className='text-muted-foreground text-xs'>
        {t('Models not served by a bound group use the primary group.')}
      </p>
      <div className='grid min-w-0 gap-2'>
        {availableVendors.map(({ name, icon, rows }) => (
          <section
            key={name}
            role='group'
            aria-label={name}
            className='border-border overflow-hidden rounded-lg border'
          >
            <div className='border-border bg-muted/50 flex items-center gap-2 border-b px-3 py-2'>
              <span
                aria-hidden='true'
                className='flex size-5 shrink-0 items-center justify-center'
              >
                {getLobeIcon(icon, 17)}
              </span>
              <span className='text-foreground text-sm font-semibold'>
                {name}
              </span>
            </div>
            <div className='divide-border divide-y'>
              {rows.map(({ family, name, options }) => {
                const selected = value[family] || ''
                const current = options.find(
                  (option) => option.value === selected
                )
                return (
                  <div
                    key={family}
                    className='grid min-w-0 gap-1.5 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] sm:items-center sm:gap-3'
                  >
                    <Label
                      className='text-muted-foreground text-xs leading-snug'
                      htmlFor={`key-family-${family}`}
                    >
                      {name}
                    </Label>
                    <Select
                      value={selected}
                      onValueChange={(group) => {
                        const next = { ...value }
                        if (group) next[family] = group
                        else delete next[family]
                        onChange(next)
                      }}
                    >
                      <SelectTrigger
                        id={`key-family-${family}`}
                        className='w-full min-w-0'
                      >
                        <SelectValue>
                          {current?.desc || selected || t('Not bound')}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value=''>{t('Not bound')}</SelectItem>
                        {selected && !current && (
                          <SelectItem value={selected} disabled>
                            {selected}
                          </SelectItem>
                        )}
                        {options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.desc || option.label}
                            {typeof option.ratio === 'number' &&
                              ` · ${option.ratio}×`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </fieldset>
  )
}
