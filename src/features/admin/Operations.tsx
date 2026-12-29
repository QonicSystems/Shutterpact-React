import { useState } from 'react'
import { Link } from 'react-router'
import { price, type Product } from '../../../shared/contracts'
import { api, useData, cache } from '../../services/http'
import { Button, mutate, label, Result, useAction, Notice, date, Status } from '../../components/ui'
import type { Booking } from '../bookings/types'
import { Records, Pager } from './Table'

export function Overview() {
  const list = useData<Booking[]>('admin/bookings'),
    services = useData<Product[]>('services')
  return (
    <>
      <div className="sp-grid">
        <Link to="/admin/services" className="box">
          Active services<h2>{services.data?.length ?? '—'}</h2>
        </Link>
        <Link to="/admin/bookings" className="box">
          Bookings<h2>{list.data?.length ?? '—'}</h2>
        </Link>
        <Link to="/admin/analytics" className="box">
          Pipeline value<h2>{list.data ? price(list.data.reduce((a, b) => a + b.totalAmount, 0)) : '—'}</h2>
        </Link>
      </div>
      <Notice>{services.error?.message}</Notice>
      <h2>Recent bookings</h2>
      <Result query={list}>
        {(rows) =>
          rows.slice(0, 5).map((r) => (
            <Link key={r.id} className="box sp-row spread" to={'/admin/bookings/' + r.id}>
              <strong>
                {r.referenceNo} · {r.eventName}
              </strong>
              {date(r.eventDate)} <Status value={r.status} />
            </Link>
          ))
        }
      </Result>
    </>
  )
}
export function Integrations() {
  const config = useData<Record<string, { configured: boolean; detail: string }>>('admin/integrations')
  return (
    <>
      <Result query={config}>
        {(data) => (
          <div className="sp-grid">
            {Object.entries(data).map(([k, x]) => (
              <article className="box" key={k}>
                <h3>{label(k)}</h3>
                <span className={'sp-status ' + (x.configured ? 'CONFIRMED' : '')}>{x.detail}</span>
              </article>
            ))}
          </div>
        )}
      </Result>
      <h2>Failed jobs</h2>
      <Records
        path="admin/jobs"
        cols="kind attempts error due"
        actions={(r) => (
          <Button confirm="Requeue this job?" action={() => mutate('admin/jobs/' + r.id + '/retry')}>
            Retry
          </Button>
        )}
      />
      <h2>Payments requiring reconciliation</h2>
      <Records path="admin/reconciliation" cols="id bookingId purpose amount note" />
    </>
  )
}
type Series = Record<string, number>
type Metric = number | Series | { name: string; count: number }[]
function Chart({ name, data }: { name: string; data: Exclude<Metric, number> }) {
  const values = Array.isArray(data) ? data.map((r) => [r.name, r.count] as const) : Object.entries(data)
  const amounts = values.map((v) => v[1]),
    max = Math.max(1, ...amounts),
    total = amounts.reduce((x, y) => x + y, 0) || 1,
    monthly = name.endsWith('Month')
  const points = amounts.map((n, i) => 10 + i * 40 + ',' + (110 - (100 * n) / max)).join(' ')
  return (
    <section className="box">
      <h3>{label(name)}</h3>
      {monthly && (
        <svg viewBox="0 0 460 120" aria-label={label(name)}>
          <polygon points={'10,115 ' + points + ' 450,115'} fill="var(--primary-subtle)" />
          <polyline fill="none" stroke="var(--primary)" strokeWidth="3" points={points} />
        </svg>
      )}
      {name === 'byStatus' && (
        <svg width="140" viewBox="0 0 100 100">
          {amounts.map((v, i) => (
            <circle
              key={i}
              r="38"
              cx="50"
              cy="50"
              fill="none"
              pathLength={100}
              strokeWidth="16"
              stroke={'hsl(' + i * 64 + ' 60% 52%)'}
              strokeDasharray={(100 * v) / total + ' 100'}
              strokeDashoffset={(-100 * amounts.slice(0, i).reduce((x, y) => x + y, 0)) / total}
            />
          ))}
        </svg>
      )}
      {values.map(([k, n], i) => (
        <div className="sp-row spread" key={k}>
          <small>{monthly ? k : label(k)}</small>
          {!monthly && (
            <progress
              style={name === 'byStatus' ? { accentColor: 'hsl(' + i * 64 + ' 60% 52%)' } : {}}
              max={max}
              value={n}
            />
          )}
          <strong>{name === 'revenueByMonth' ? price(n) : n}</strong>
        </div>
      ))}
      {!values.length && <p>No data yet.</p>}
    </section>
  )
}
export function Analytics() {
  const data = useData<Record<string, Metric>>('admin/analytics'),
    [days, set] = useState(30)
  return (
    <>
      <Result query={data}>
        {(rows) => (
          <>
            <div className="sp-grid">
              {Object.entries(rows).map(
                ([key, x]) =>
                  typeof x === 'number' && (
                    <section className="box" key={key}>
                      {label(key)}
                      <h2>
                        {/Rate|Delta/.test(key)
                          ? x + '%'
                          : /Revenue|Collected|Balance|Value/.test(key)
                            ? price(x)
                            : x}
                      </h2>
                    </section>
                  ),
              )}
            </div>
            <div className="sp-two top">
              {Object.entries(rows).map(
                ([k, v]) => typeof v !== 'number' && <Chart key={k} name={k} data={v} />,
              )}
            </div>
          </>
        )}
      </Result>
      <details>
        <summary>Data retention</summary>
        <div className="sp-row">
          <label>
            Visits older than days
            <input type="number" min={0} value={days} onChange={(e) => set(+e.target.value)} />
          </label>
          {['drafts', 'cancelled', 'visits'].map((k) => (
            <Button
              key={k}
              variant="danger"
              confirm={
                'Permanently purge ' +
                (k === 'cancelled'
                  ? 'cancelled and rejected bookings'
                  : k === 'visits'
                    ? 'visits older than ' + days + ' days'
                    : 'all drafts') +
                '?'
              }
              action={() => mutate('admin/analytics/purge-' + k + (k === 'visits' ? '?days=' + days : ''))}
            >
              Purge {k}
            </Button>
          ))}
        </div>
      </details>
    </>
  )
}
type Entry = { name: string; rows: number; protected: boolean }
const root = 'admin/data-console/'
export function Console() {
  const [pwd, set] = useState(''),
    [password, unlock] = useState(''),
    [ticket, save] = useState(''),
    [target, select] = useState(''),
    [page, go] = useState(0),
    { run, pending, error } = useAction()
  const headers = { 'X-Console-Token': ticket }
  const tables = useData<Entry[]>(root + 'tables', !!ticket, undefined, headers),
    path = root + 'tables/' + target,
    rows = useData<{ columns: string[]; rows: Record<string, unknown>[]; total: number }>(
      path + '?page=' + page,
      !!ticket && !!target,
      undefined,
      headers,
    )
  async function wipe(all: boolean) {
    const scope = all
      ? 'all application data except super-admin identities'
      : target +
        ' and dependent records in ' +
        ((
          await api<{ children: string[] }>(path + '/cascade', 'GET', undefined, { headers })
        ).children.join(', ') || 'no child tables')
    if (!confirm('Permanently erase ' + scope + '?')) return
    const confirmationPhrase = all ? prompt('Type WIPE EVERYTHING to proceed') : ''
    if (all && confirmationPhrase !== 'WIPE EVERYTHING') return
    if (!confirm('Final confirmation. This operation cannot be undone.')) return
    await mutate(all ? root + 'wipe-all' : path + '/wipe', 'POST', { password, confirmationPhrase })
    go(0)
  }
  if (!password)
    return (
      <form
        className="box sp-stack"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            const data = await api<{ ticket: string }>(root + 'unlock', 'POST', { password: pwd })
            save(data.ticket)
            unlock(pwd)
            set('')
          })
        }}
      >
        <label>
          Console password
          <input required type="password" value={pwd} onChange={(e) => set(e.target.value)} />
        </label>
        <Notice>{error}</Notice>
        <button className="btn btn-primary" disabled={pending}>
          Unlock
        </button>
      </form>
    )
  return (
    <>
      <Button
        action={() => {
          unlock('')
          save('')
          select('')
          cache.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(root) })
        }}
      >
        Lock
      </Button>
      <Result query={tables}>
        {(list) => (
          <>
            <div className="sp-row spread">
              {list.length} tables · {list.reduce((n, t) => n + t.rows, 0)} rows
            </div>
            <select
              aria-label="Browse table"
              value={target}
              onChange={(e) => {
                select(e.target.value)
                go(0)
              }}
            >
              <option value="">Select table</option>
              {list.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name} ({t.rows})
                </option>
              ))}
            </select>
            {target && (
              <>
                <Result query={rows}>
                  {(r) => (
                    <>
                      <div className="scroller">
                        <table>
                          <thead>
                            <tr>
                              {r.columns.map((k) => (
                                <th key={k}>{k}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {r.rows.map((row, i) => (
                              <tr key={i}>
                                {r.columns.map((k) => (
                                  <td key={k}>{String(row[k] ?? '—')}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <Pager page={page} pages={Math.ceil(r.total / 50)} count={r.total} go={go} />
                    </>
                  )}
                </Result>
                {!list.find((t) => t.name === target)?.protected && (
                  <Button variant="danger" action={() => wipe(false)}>
                    Erase {target}
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </Result>
      <Button variant="danger" action={() => wipe(true)}>
        Wipe all application data
      </Button>
    </>
  )
}
