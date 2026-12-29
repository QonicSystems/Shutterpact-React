import { useState, useEffect, useRef } from 'react'
import { Phone, Bell, Trash2 } from 'lucide-react'
import { api, toast, cache, read, store, useConfig, useData, request } from '../services/http'
import { Button, Dialog, mutate, stamp } from '../components/ui'

interface Alert {
  id: string
  title: string
  body: string
  sentAt: string
}
function useEvents(id: string) {
  useEffect(() => {
    const ctrl = new AbortController()
    let timer: number,
      retry = 1000
    async function open() {
      try {
        const res = await request('notifications/stream', { signal: ctrl.signal })
        retry = 1000
        const stream = res.body!.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ''
        while (!ctrl.signal.aborted) {
          const { done, value } = await stream.read()
          if (done) break
          const blocks = (buffer + value).split('\n\n')
          buffer = blocks.pop()!
          for (const block of blocks) {
            if (!/^event: (NOTIFICATION|BOOKING_MESSAGE|TYPING)/.test(block)) continue
            const data = JSON.parse(block.split('data: ')[1])
            if (block.startsWith('event: NOTIFICATION')) toast(data.title + ' · ' + data.body)
            for (const path of data.bookingId
              ? [
                  'bookings/' + data.bookingId + '/messages',
                  'bookings/' + data.bookingId + '/typing-status',
                ]
              : ['notifications/my'])
              void cache.invalidateQueries({ queryKey: [path, id] })
          }
        }
      } catch {
        /* Polling also runs when streaming is unavailable. */
      }
      if (!ctrl.signal.aborted) {
        timer = window.setTimeout(open, retry)
        retry = Math.min(6000, retry + 1000)
      }
    }
    void open()
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [id])
}
export function Inbox({ id }: { id: string }) {
  useEvents(id)
  const [open, show] = useState(false),
    key = 'spBell:' + id
  const query = useData<Alert[]>('notifications/my', true, 30000),
    items = query.data || read<Alert[]>(key, [])
  const [seen, set] = useState(() => read(key + ':seen', ''))
  useEffect(() => {
    if (query.data) store(key, query.data.slice(0, 40))
    if (open && query.data) {
      const latest = query.data[0]?.id || ''
      set(latest)
      store(key + ':seen', latest)
    }
  }, [open, key, query.data])
  const index = items.findIndex((a) => a.id === seen)
  const unread = index < 0 ? items.length : index
  return (
    <>
      <button className="icon-btn" aria-label="Notifications" onClick={() => show(true)}>
        <Bell size={20} />
        {unread > 0 && <b>{Math.min(99, unread)}</b>}
      </button>
      {open && (
        <Dialog title="Notifications" close={() => show(false)}>
          {query.isError && (
            <p>
              Last saved notifications. <Button action={query.refetch}>Refresh</Button>
            </p>
          )}
          {items.length ? (
            <Button action={() => mutate('notifications/my', 'DELETE')} confirm="Delete all notifications?">
              Clear all
            </Button>
          ) : (
            <p>No notifications yet.</p>
          )}
          {items.map((a) => (
            <div className="line sp-row" key={a.id}>
              <div className="grow">
                <strong>{a.title}</strong>
                <p>{a.body}</p>
                <small>{stamp(a.sentAt)}</small>
              </div>
              <Button
                aria-label="Delete notification"
                action={() => mutate('notifications/my/' + a.id, 'DELETE')}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          ))}
        </Dialog>
      )}
    </>
  )
}
export function Assistant() {
  const [open, show] = useState(false),
    [history, set] = useState<string[]>([]),
    [value, input] = useState(''),
    end = useRef<HTMLDivElement>(null)
  const [thinking, wait] = useState(false)
  const config = useConfig(),
    greet = useData<{ greeting: string }>('assistant/greeting', open)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [history, open])
  const support =
    'https://wa.me/' +
    (config.data?.whatsapp || '917860667199').replace(/\D/g, '') +
    '?text=Hello%20ShutterPact'
  async function send() {
    const message = value.trim()
    if (!message) return
    wait(true)
    try {
      const { reply } = await api<{ reply: string }>('assistant/ask', 'POST', {
        message,
        history: history.slice(-6),
      })
      set([...history, message, reply])
      input('')
    } catch {
      set([
        ...history,
        message,
        'We couldn’t reach the assistant. Please use WhatsApp below to contact our team.',
      ])
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <a
        className="sp-help support"
        aria-label="WhatsApp support"
        href={support}
        target="_blank"
        rel="noreferrer"
      >
        <Phone size={19} />
      </a>
      <button className="sp-help" aria-label="Studio assistant" onClick={() => show(true)}>
        <img src="/images/chatbot.svg" width="32" height="32" alt="" />
      </button>
      {open && (
        <Dialog title="Studio assistant" close={() => show(false)}>
          <div className="chat-log">
            <p>{greet.data?.greeting || 'How can we help?'}</p>
            {history.map((text, i) => (
              <p key={i} className={i % 2 ? '' : 'mine'}>
                {text}
              </p>
            ))}
            {thinking && <p role="status">Typing…</p>}
            <div ref={end} />
          </div>
          <form
            className="sp-row"
            onSubmit={(e) => {
              e.preventDefault()
              e.currentTarget.querySelector('button')?.click()
            }}
          >
            <input
              autoFocus
              disabled={thinking}
              aria-label="Ask a question"
              className="grow"
              placeholder="Ask about the studio"
              maxLength={1000}
              value={value}
              onChange={(e) => input(e.target.value)}
            />
            <Button variant="primary" action={send} disabled={!value.trim()}>
              Send
            </Button>
          </form>
          <a
            href={
              'https://wa.me/' +
              (config.data?.whatsapp || '917860667199').replace(/\D/g, '') +
              '?text=Hello%20ShutterPact'
            }
            target="_blank"
            rel="noreferrer"
          >
            Chat on WhatsApp ↗
          </a>
        </Dialog>
      )}
    </>
  )
}
