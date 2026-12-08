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

import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { ApiKeyGroupOption } from './api-key-group-combobox'

const families = [
  ['codex', 'Codex (OpenAI)'],
  ['gpt-image', 'GPT Image (OpenAI)'],
  ['claude', 'Claude (Anthropic)'],
  ['gemini', 'Gemini'],
  ['gemini-image', 'Gemini Image (Google)'],
  ['deepseek', 'DeepSeek'],
] as const

type Props = {
  groups: (ApiKeyGroupOption & { family?: string })[]
  value: Record<string, string>
  onChange: (bindings: Record<string, string>) => void
}

export function ModelGroupBindings({ groups, value, onChange }: Props) {
  const { t } = useTranslation()
  const rows = families
    .map(([family, name]) => ({
      family,
      name,
      options: groups.filter((group) => group.family === family),
    }))
    .filter((row) => row.options.length || value[row.family])
  if (!rows.length) return null
  return (
    <fieldset className='grid min-w-0 gap-3'>
      <legend className='mb-1 text-sm font-medium'>
        {t('Model pricing groups')}
      </legend>
      <p className='text-muted-foreground text-xs'>
        {t('Models not served by a bound group use the primary group.')}
      </p>
      {rows.map(({ family, name, options }) => {
        const selected = value[family] || ''
        const current = options.find((option) => option.value === selected)
        return (
          <div
            key={family}
            className='grid min-w-0 gap-1.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center'
          >
            <Label htmlFor={`key-family-${family}`}>{name}</Label>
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
                    {typeof option.ratio === 'number' && ` · ${option.ratio}×`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )
      })}
    </fieldset>
  )
}
