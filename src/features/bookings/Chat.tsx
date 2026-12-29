import { useState, useRef, useEffect } from 'react'
import { api, useData } from '../../services/http'
import { Button, mutate, Result, Notice, useAction, stamp } from '../../components/ui'
interface Message {
  id: string
  senderName: string
  mine: boolean
  createdAt: number
  body: string
}
export function Chat({ id, locked, admin }: { id: string; locked: boolean; admin: boolean }) {
  const path = 'bookings/' + id,
    items = useData<Message[]>(path + '/messages', true, 3000),
    typing = useData<{ label?: string }>(path + '/typing-status', !locked, 3000)
  const [text, set] = useState(''),
    [summary, show] = useState(''),
    last = useRef(0),
    log = useRef<HTMLDivElement>(null),
    { pending, error, run } = useAction(),
    configured = useData<{ configured: boolean }>('admin/ai/status', admin)
  useEffect(() => {
    const box = log.current
    if (box) box.scrollTop = box.scrollHeight
  }, [items.data?.length])
  function send() {
    if (text.trim())
      void run(async () => {
        await api(path + '/messages', 'POST', { message: text.trim() })
        set('')
        await items.refetch()
      })
  }
  return (
    <section className="box sp-stack">
      <h2>Conversation</h2>
      <div className="chat-log" ref={log} role="log">
        <Result query={items} empty="No messages yet.">
          {(rows) =>
            rows.map((m) => (
              <p key={m.id} className={m.mine ? 'mine' : ''}>
                <small>
                  {m.senderName} · {stamp(m.createdAt)}
                </small>
                <br />
                {m.body}
              </p>
            ))
          }
        </Result>
      </div>
      {typing.data?.label && <small>{typing.data.label}</small>}
      {locked ? (
        <small>This conversation is read-only.</small>
      ) : (
        <>
          <textarea
            disabled={pending}
            value={text}
            maxLength={2000}
            aria-label="Message"
            placeholder="Write a message…"
            onChange={(e) => {
              set(e.target.value)
              if (Date.now() > last.current + 1800) {
                last.current = Date.now()
                void api(path + '/typing', 'POST', {}).catch(() => {})
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') send()
            }}
          />
          <Notice>{error}</Notice>
          <button className="btn btn-primary" disabled={pending || !text.trim()} onClick={send}>
            Send message
          </button>
        </>
      )}
      {admin && (
        <div className="sp-row">
          {configured.data?.configured && (
            <>
              <Button
                action={async () =>
                  show((await api<{ summary: string }>('admin/ai/booking-summary/' + id, 'POST')).summary)
                }
              >
                Summarise
              </Button>
              {!locked && (
                <Button
                  action={async () =>
                    set((await api<{ draft: string }>('admin/ai/draft-reply/' + id, 'POST')).draft)
                  }
                >
                  Draft reply
                </Button>
              )}
            </>
          )}
          <Button
            variant="danger"
            confirm="Permanently remove all messages?"
            action={() => mutate('admin/' + path + '/messages', 'DELETE')}
          >
            Clear history
          </Button>
        </div>
      )}
      {summary && <p className="rich">{summary}</p>}
    </section>
  )
}
