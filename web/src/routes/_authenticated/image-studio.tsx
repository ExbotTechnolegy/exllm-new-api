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
import { createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useTheme } from '@/context/theme-provider'
import { ImageStudio } from '@/features/image-studio'
import { isSidebarModuleEnabled } from '@/lib/nav-modules'
import { THEME_STORAGE_KEYS } from '@/lib/theme-storage'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/_authenticated/image-studio')({
  validateSearch: (search): { embedded?: boolean } =>
    search.embedded === true ? { embedded: true } : {},
  beforeLoad: () => {
    if (!isSidebarModuleEnabled('chat', 'image_studio')) {
      throw redirect({ to: '/dashboard' })
    }
  },
  component: ImageStudioPage,
})

function ImageStudioPage() {
  const userId = useAuthStore((state) => state.auth.user?.id)
  const { embedded } = Route.useSearch()
  const { t } = useTranslation()
  const { setTheme } = useTheme()
  useEffect(() => {
    if (!embedded) return
    const syncTheme = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEYS.mode) return
      const mode = event.newValue
      if (
        mode === 'light' ||
        mode === 'dark' ||
        mode === 'system' ||
        mode === null
      ) {
        setTheme(mode ?? 'system')
      }
    }
    window.addEventListener('storage', syncTheme)
    return () => window.removeEventListener('storage', syncTheme)
  }, [embedded, setTheme])
  if (!userId) return null
  if (embedded) return <ImageStudio key={userId} />
  return (
    <iframe
      key={userId}
      title={t('Image Studio')}
      src='/image-studio?embedded=true'
      className='block h-full min-h-0 w-full flex-1 border-0'
    />
  )
}
