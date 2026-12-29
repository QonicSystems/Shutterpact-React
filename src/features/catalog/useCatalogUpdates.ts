import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { base } from '../../platform'

// The public feed only says that the active list changed. Always fetch the canonical
// data, including on reconnect, so an interrupted session cannot miss a deletion.
export function useCatalogUpdates(enabled: boolean) {
  const client = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    const list = { queryKey: ['services'] }
    let disposed = false
    async function refresh() {
      // A request started before commit may still be loading an older snapshot.
      await client.cancelQueries(list)
      if (!disposed) await client.invalidateQueries(list)
    }
    let fallback: number | undefined
    const poll = () => {
      if (fallback === undefined)
        fallback = window.setInterval(() => {
          if (!document.hidden && navigator.onLine)
            void client.invalidateQueries(list, { cancelRefetch: false })
        }, 10000)
    }
    let feed: EventSource | undefined
    if (typeof EventSource !== 'undefined') {
      feed = new EventSource(base + '/api/catalog/stream')
      feed.addEventListener('INIT', () => {
        clearInterval(fallback)
        fallback = undefined
        void refresh()
      })
      feed.addEventListener('CATALOG', refresh)
      feed.onerror = poll
    } else poll()
    return () => {
      disposed = true
      feed?.close()
      clearInterval(fallback)
    }
  }, [enabled, client])
}
