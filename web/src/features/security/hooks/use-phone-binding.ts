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

import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

export function usePhoneBinding(role?: number) {
  const { status } = useStatus()
  const sessionId = useAuthStore((state) => state.auth.session?.sid)
  return useQuery({
    queryKey: ['exai-phone-binding', sessionId],
    enabled: status?.phone_login_enabled === true && role === ROLE.USER,
    retry: false,
    meta: { errorToast: false },
    queryFn: async ({ signal }) => {
      const { data } = await api.get('/api/user/phone', {
        signal,
        timeout: 10000,
        disableDuplicate: true,
        skipBusinessError: true,
      })
      const result = requireServerSuccess(data)
      if (typeof result.data?.bound !== 'boolean') {
        throw new Error('Phone binding status is unavailable')
      }
      return { bound: result.data.bound as boolean }
    },
  })
}
