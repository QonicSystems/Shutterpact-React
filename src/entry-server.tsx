import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { QueryClientProvider, QueryClient, dehydrate } from '@tanstack/react-query'
import Root from './app/Root'
export async function render(path: string, api: string) {
  const client = new QueryClient()
  if (path === '/careers') {
    const response = await fetch(new URL('api/careers/positions', api), {
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) throw Error('Careers unavailable')
    client.setQueryData(['careers/positions', undefined], await response.json())
  }
  const html = renderToString(
    <QueryClientProvider client={client}>
      <StaticRouter location={path}>
        <Root />
      </StaticRouter>
    </QueryClientProvider>,
  )
  const state = JSON.stringify(dehydrate(client)).replaceAll('<', '\\u003c')
  client.clear()
  return { html, state }
}
