import { useState, useEffect } from 'react'
import { download, request, useData, useConfig } from '../../services/http'
import { Button, Result, mutate, stamp, Status, Notice } from '../../components/ui'
import type { Revision } from './types'
interface Asset {
  id: string
  name: string
  mimeType: string
}
function Preview({ path, file }: { path: string; file: Asset }) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!file.mimeType?.startsWith('image/')) return
    let url = ''
    const c = new AbortController()
    void request(path, { signal: c.signal })
      .then((r) => r.blob())
      .then((b) => {
        if (!c.signal.aborted) {
          url = URL.createObjectURL(b)
          set(url)
        }
      })
      .catch(() => set(''))
    return () => {
      c.abort()
      URL.revokeObjectURL(url)
    }
  }, [file.mimeType, path])
  return (
    <div>
      {src && <img loading="lazy" className="sp-photo" alt={file.name} src={src} />}
      <Button action={() => download(path, file.name)}>Download {file.name}</Button>
    </div>
  )
}
export function Gallery({ id, link }: { id: string; link: string }) {
  const path = 'bookings/' + id + '/deliverables',
    query = useData<{ files: Asset[] }>(path)
  const [rating, rate] = useState(5),
    [message, set] = useState(''),
    [sent, mark] = useState(false)
  return (
    <section className="box sp-stack">
      <h2>Final delivery</h2>
      <a className="btn btn-primary" target="_blank" rel="noreferrer" href={link}>
        Open Google Drive ↗
      </a>
      <Result query={query}>
        {(data) =>
          data.files.length ? (
            <div className="sp-grid">
              {data.files.map((f) => (
                <Preview key={f.id} file={f} path={path + '/' + encodeURIComponent(f.id) + '/content'} />
              ))}
            </div>
          ) : (
            <p>Your folder is empty.</p>
          )
        }
      </Result>
      {sent ? (
        <p>Thanks! Your review is awaiting moderation.</p>
      ) : (
        <>
          <h3>Review your experience</h3>
          <label>
            Rating
            <select value={rating} onChange={(e) => rate(+e.target.value)}>
              {[5, 4, 3, 2, 1].map((x) => (
                <option key={x} value={x}>
                  {'★'.repeat(x)}
                </option>
              ))}
            </select>
          </label>
          <textarea
            aria-label="Review"
            value={message}
            maxLength={2000}
            onChange={(e) => set(e.target.value)}
          />
          <Button
            disabled={!message.trim()}
            action={async () => {
              await mutate('testimonials', 'POST', { bookingId: id, message, rating })
              mark(true)
            }}
          >
            Submit review
          </Button>
        </>
      )}
    </section>
  )
}
export function Revisions({ id, admin, eligible }: { id: string; admin: boolean; eligible: boolean }) {
  const query = useData<Revision[]>('revisions?bookingId=' + id),
    config = useConfig(),
    [notes, set] = useState('')
  const left = Math.max(0, (config.data?.maxRevisions ?? 2) - (query.data?.length || 0))
  return (
    <section className="box sp-stack">
      <h2>Revisions</h2>
      <Result query={query} empty="No revision requests.">
        {(rows) =>
          rows.map((r) => (
            <div className="line" key={r.id}>
              <Status value={r.status} /> {stamp(r.requestedAt)}
              <p>{r.description}</p>
              {admin && (
                <div className="sp-row">
                  {!r.completedAt && (
                    <Button action={() => mutate('revisions/' + r.id, 'PATCH', { status: 'RESOLVED' })}>
                      Resolve
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    confirm="Delete this revision?"
                    action={() => mutate('revisions/' + r.id, 'DELETE')}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </div>
          ))
        }
      </Result>
      {!admin &&
        eligible &&
        query.data &&
        (left ? (
          <>
            <label>
              Revision notes · {left} remaining
              <textarea maxLength={2000} value={notes} onChange={(e) => set(e.target.value)} />
            </label>
            <Button
              disabled={!notes.trim()}
              action={async () => {
                await mutate('revisions', 'POST', { bookingId: id, notes })
                set('')
              }}
            >
              Request revision
            </Button>
          </>
        ) : (
          <Notice>Revision limit reached.</Notice>
        ))}
    </section>
  )
}
