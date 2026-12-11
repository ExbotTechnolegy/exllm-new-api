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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { ImageStudio } from '..'
import * as history from '../history'

const requests = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: requests }))
vi.mock('@/components/layout', async () => ({
  SectionPageLayout: (
    await import('@/components/layout/components/section-page-layout')
  ).SectionPageLayout,
}))

afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
  vi.unstubAllGlobals()
  requests.post.mockReset()
})

async function openStudio(free = true) {
  requests.get.mockResolvedValue({
    data: {
      success: true,
      data: {
        models: [
          {
            model: 'image',
            group: 'demo',
            group_label: 'Demo',
            free,
            quota: 100,
          },
        ],
        remaining: 1,
        daily_limit: 1,
        quota_per_unit: 100,
        balance: 100,
      },
    },
  })
  class BrowserURL extends URL {
    static createObjectURL() {
      return 'blob:preview'
    }
    static revokeObjectURL() {}
  }
  vi.stubGlobal('URL', BrowserURL)
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <ImageStudio />
    </QueryClientProvider>
  )
  await screen.findByRole('combobox')
  fireEvent.change(screen.getByRole('textbox', { name: 'Prompt' }), {
    target: { value: 'A red flower' },
  })
}

function selectFile(file: File) {
  fireEvent.change(screen.getByLabelText('Reference image (optional)'), {
    target: { files: [file] },
  })
}

it('keeps the workbench focused on generating images', async () => {
  await openStudio()
  expect(screen.queryByRole('button', { name: 'Task Logs' })).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue(
    'A red flower'
  )
})

it('retries an unknown result with the original ID and bytes, then uses a new ID for a replacement image', async () => {
  await openStudio()
  requests.post.mockRejectedValue(new Error('Disconnected'))
  selectFile(new File(['one'], 'one.png', { type: 'image/png' }))
  await screen.findByRole('img', { name: 'Reference image' })
  fireEvent.click(screen.getByRole('button', { name: 'Generate for free' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(requests.post).toHaveBeenCalledTimes(2))
  const original = requests.post.mock.calls[0][1]
  expect(original.resolution).toBe('1K')
  expect(original.reference_image).toEqual({
    mime_type: 'image/png',
    data: 'b25l',
  })
  expect(requests.post.mock.calls[1][1]).toEqual(original)
  selectFile(new File(['two'], 'two.webp', { type: 'image/webp' }))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Generate for free' })
  )
  await waitFor(() => expect(requests.post).toHaveBeenCalledTimes(3))
  expect(requests.post.mock.calls[2][1].request_id).not.toBe(
    original.request_id
  )
  expect(requests.post.mock.calls[2][1].reference_image).toEqual({
    mime_type: 'image/webp',
    data: 'dHdv',
  })
})

it('brings the generated image back to the prompt and requires another payment confirmation', async () => {
  await openStudio(false)
  requests.post.mockResolvedValue({
    data: new Blob(['result'], { type: 'image/jpeg' }),
  })
  fireEvent.click(screen.getByRole('button', { name: /Generate · Est/ }))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirm payment' })
  )
  fireEvent.click(
    await screen.findByRole('button', { name: 'Continue editing' })
  )
  await screen.findByRole('img', { name: 'Reference image' })
  expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: /Generate · Est/ }))
  const confirm = await screen.findByRole('button', { name: 'Confirm payment' })
  expect(requests.post).toHaveBeenCalledTimes(1)
  fireEvent.click(confirm)
  await waitFor(() => expect(requests.post).toHaveBeenCalledTimes(2))
  expect(requests.post.mock.calls[1][1].reference_image).toEqual({
    mime_type: 'image/jpeg',
    data: 'cmVzdWx0',
  })
})

it('removes a chosen reference and generates from the prompt alone', async () => {
  await openStudio()
  selectFile(new File(['one'], 'one.png', { type: 'image/png' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
  expect(
    screen.queryByRole('img', { name: 'Reference image' })
  ).not.toBeInTheDocument()
  requests.post.mockRejectedValue(new Error('Disconnected'))
  fireEvent.click(screen.getByRole('button', { name: 'Generate for free' }))
  await screen.findByRole('button', { name: 'Retry' })
  expect(requests.post.mock.calls[0][1]).not.toHaveProperty('reference_image')
})

it.each([
  new File(['bad'], 'bad.gif', { type: 'image/gif' }),
  new File([new Uint8Array(16 * 1024 * 1024 + 1)], 'large.png', {
    type: 'image/png',
  }),
])(
  'rejects an unsupported or oversized file before it becomes a reference',
  async (file) => {
    await openStudio()
    selectFile(file)
    expect(screen.getByRole('alert')).toHaveTextContent('16 MiB')
    expect(
      screen.queryByRole('img', { name: 'Reference image' })
    ).not.toBeInTheDocument()
  }
)

it('selects a local history image for download and editing without starting a generation', async () => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'demo', role: 1 })
  const previous = {
    id: 'old',
    userId: 1,
    created: 1,
    prompt: 'Blue sky',
    blob: new Blob(['sky'], { type: 'image/jpeg' }),
  }
  vi.spyOn(history, 'localImages').mockResolvedValue([previous])
  await openStudio()
  fireEvent.click(await screen.findByRole('button', { name: 'Blue sky' }))
  expect(await screen.findByRole('button', { name: 'Download' })).toHaveAttribute(
    'download',
    'exai-image.jpeg'
  )
  fireEvent.click(screen.getByRole('button', { name: 'Continue editing' }))
  expect(
    await screen.findByRole('img', { name: 'Reference image' })
  ).toHaveAttribute('src', 'data:image/jpeg;base64,c2t5')
  expect(requests.post).not.toHaveBeenCalled()
})

it('keeps a generated image available when browser storage fails', async () => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'demo', role: 1 })
  vi.spyOn(history, 'localImages')
    .mockResolvedValueOnce([])
    .mockRejectedValue(new Error('Quota exceeded'))
  requests.post.mockResolvedValue({
    data: new Blob(['new'], { type: 'image/png' }),
  })
  await openStudio()
  fireEvent.click(screen.getByRole('button', { name: 'Generate for free' }))
  await screen.findByText('Browser image history is unavailable.')
  expect(screen.getByRole('button', { name: 'Continue editing' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Download' })).toHaveAttribute(
    'href',
    'blob:preview'
  )
})
