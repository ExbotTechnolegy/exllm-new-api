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
import type { TFunction } from 'i18next'

import type { User } from '../types'

export function formatUserPhone(
  user: Pick<User, 'phone_number' | 'phone_bound'>,
  t: TFunction
): string {
  if (user.phone_number) return user.phone_number
  if (user.phone_bound) {
    return t('Linked. Number available after next SMS verification')
  }
  if (user.phone_bound === false) return t('Not bound')
  return '—'
}
