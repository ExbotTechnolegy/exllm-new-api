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

// An embedded or standalone SPA can serve its app shell at /. On that initial
// load, open the bundled landing document instead of reloading the shell.
const openedAtRoot =
  typeof window !== 'undefined' && window.location.pathname === '/'

export const Route = createFileRoute('/')({
  beforeLoad: ({ location }) => {
    const path = openedAtRoot ? '/landing/public.html' : '/'
    throw redirect({
      href: path + location.href.slice(1),
      reloadDocument: true,
      replace: true,
    })
  },
})
