import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { QueryClientProvider, hydrate } from '@tanstack/react-query'
import { cache, store, toast } from './services/http'
import { native, secret } from './platform'

import { Boundary } from './components/ui'
import Root from './app/Root'
import './styles/design.css'
import './styles/app.css'
import './styles/public.css'
import './styles/mobile.css'
async function main() {
  const container = document.getElementById('root')!
  const data = document.getElementById('initial-state')
  if (data) hydrate(cache, JSON.parse(data.textContent!))
  if (native)
    try {
      const draft = await secret('draft')
      if (draft) store('shutterpactCheckout', JSON.parse(draft), true)
    } catch {
      toast('Unable to restore your saved booking.', true)
    }
  const app = (
    <Boundary>
      <QueryClientProvider client={cache}>
        <BrowserRouter>
          <Root />
        </BrowserRouter>
      </QueryClientProvider>
    </Boundary>
  )
  if (data) hydrateRoot(container, app)
  else createRoot(container).render(app)
  if (!native && import.meta.env.PROD && 'serviceWorker' in navigator)
    void navigator.serviceWorker.register('/sw.js').catch(() => toast('Offline mode is unavailable', true))
}
void main()
