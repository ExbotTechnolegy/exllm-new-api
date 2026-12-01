import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { LegalDocument } from '../legal-document'

vi.mock('@/components/layout', () => ({
  PublicLayout: ({ children }: React.PropsWithChildren) => (
    <main>{children}</main>
  ),
}))

test('renders Markdown with working section anchors after the agreement loads', async () => {
  const hash = window.location.hash
  window.location.hash = 'usage-policy'
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LegalDocument
          title='User Agreement'
          queryKey='user-agreement'
          fetchDocument={async () => ({
            success: true,
            data: '[Usage Policy](#usage-policy)\n\n<a id="usage-policy"></a>\n\n## Usage Policy\n\n**Important condition.**',
          })}
          emptyMessage='No agreement'
        />
      </QueryClientProvider>
    )

    expect(
      await screen.findByRole('heading', { name: 'Usage Policy' })
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Usage Policy' })
    ).not.toHaveAttribute('target')
    expect(
      screen.getByText('Important condition.').closest('strong')
    ).not.toBeNull()
    expect(scroll.mock.contexts).toContain(
      document.getElementById('usage-policy')
    )
  } finally {
    window.location.hash = hash
  }
})
