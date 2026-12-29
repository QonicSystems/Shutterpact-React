import { useState, useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Product } from '../../../shared/contracts'
import { api, useConfig, useData, useIdentity, toast } from '../../services/http'
import { Button, Result, date, Notice } from '../../components/ui'
export interface Day {
  date: string
  open: boolean
  remaining: number
  available: boolean
  capacity: number
  booked: number
}
const pad = (v: number) => String(v).padStart(2, '0')
export function today() {
  const d = new Date()
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export function shift(month: string, n: number) {
  const [y, m] = month.split('-').map(Number),
    d = new Date(y, m - 1 + n, 1)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1)
}
export function Calendar({
  value,
  onChange,
  serviceId,
  admin = false,
}: {
  value: string
  onChange: (s: string) => void
  serviceId?: string
  admin?: boolean
}) {
  const min = useConfig().data?.today || today()
  const [month, setMonth] = useState((value || min).slice(0, 7))
  const base = new Date(month + '-01T12:00:00'),
    num = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const info = useData<Record<string, number> | { days: Day[] } | Day[]>(
    serviceId
      ? 'services/' + serviceId + '/availability/month?month=' + month
      : 'calendar/' + (admin ? 'heatmap' : 'availability') + '?month=' + month,
  )
  return (
    <section className="sp-stack">
      <div className="sp-row spread">
        <Button aria-label="Previous month" action={() => setMonth(shift(month, -1))}>
          <ChevronLeft size={17} />
        </Button>
        <strong aria-live="polite">
          {base.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
        </strong>
        <Button aria-label="Next month" action={() => setMonth(shift(month, 1))}>
          <ChevronRight size={17} />
        </Button>
      </div>
      <Result query={info}>
        {(data) => {
          const days = Array.isArray(data)
            ? data
            : 'days' in data && Array.isArray(data.days)
              ? data.days
              : undefined
          return (
            <>
              <div className="scroller">
                <div className="calendar-grid">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((t) => (
                    <strong key={t}>{t}</strong>
                  ))}
                  {Array.from({ length: base.getDay() }, (_, i) => (
                    <i key={'a' + i} />
                  ))}
                  {Array.from({ length: num }, (_, i) => {
                    const d = month + '-' + pad(i + 1),
                      row = days?.[i],
                      n = row?.remaining ?? (data as Record<string, number>)[d] ?? 0,
                      ok = d >= min && n > 0
                    const status = d < min ? 'Past' : !n ? (row?.open ? 'Full' : 'Closed') : n + ' left'
                    return (
                      <button
                        type="button"
                        key={d}
                        disabled={!ok && !admin}
                        aria-pressed={d === value}
                        aria-label={d + ' ' + status}
                        className={
                          d >= min && n > 0
                            ? n <= (admin && row ? Math.max(1, Math.ceil(row.capacity * 0.25)) : 2)
                              ? 'low'
                              : 'free'
                            : 'taken'
                        }
                        onClick={() => onChange(d)}
                      >
                        {i + 1}
                        <small>{admin && row ? row.booked + '/' + row.capacity : status}</small>
                      </button>
                    )
                  })}
                </div>
              </div>
              {days && admin && (
                <small>
                  Booked / capacity ·{' '}
                  {
                    days.filter(
                      (d) => d.remaining > 0 && d.remaining <= Math.max(1, Math.ceil(d.capacity * 0.25)),
                    ).length
                  }{' '}
                  days filling fast
                </small>
              )}
              <select
                aria-label="Available dates"
                value={value.startsWith(month) ? value : ''}
                onChange={(e) => e.target.value && onChange(e.target.value)}
              >
                <option value="">Choose from available dates</option>
                {(days ? days.filter((d) => d.available).map((d) => d.date) : Object.keys(data))
                  .filter((d) => d >= min)
                  .map((d) => (
                    <option key={d} value={d}>
                      {date(d)}
                    </option>
                  ))}
              </select>
            </>
          )
        }}
      </Result>
    </section>
  )
}
export function ServiceDates({ service }: { service: Product }) {
  const [day, set] = useState(''),
    [checked, check] = useState(''),
    ref = useRef<HTMLDivElement>(null)
  const status = useData<Day>('services/' + service.id + '/availability?date=' + checked, !!checked)
  const options = useData<{ dates: string[] }>(
    'services/' + service.id + '/next-available?from=' + checked,
    !!checked && status.data?.available === false,
  )
  const user = useIdentity((s) => s.user),
    minimum = useConfig().data?.today || today()
  function select(d: string) {
    set(d)
    check(d >= minimum ? d : '')
    ref.current?.scrollIntoView({ block: 'center' })
  }
  return (
    <section className="sp-two box">
      <div ref={ref} className="sp-stack">
        <h2>Check availability</h2>
        <label>
          Choose a date
          <input type="date" min={minimum} value={day} onChange={(e) => select(e.target.value)} />
        </label>
        <Button
          disabled={!day || day < minimum}
          variant="primary"
          action={() => (checked === day ? status.refetch() : check(day))}
        >
          Check date
        </Button>
        {checked && (
          <Result query={status}>
            {(s) =>
              s.available ? (
                <p className="success">Available · {s.remaining} left</p>
              ) : (
                <>
                  <strong>{s.open ? 'Fully booked' : 'Closed'}</strong>
                  {!!options.data?.dates.length && (
                    <div className="sp-row">
                      {options.data.dates.map((d) => (
                        <Button key={d} action={() => select(d)}>
                          {date(d)}
                        </Button>
                      ))}
                    </div>
                  )}
                  <Notice>{options.error?.message}</Notice>
                  <Button
                    action={async () => {
                      const email = user?.email || prompt('Email for the waitlist')
                      if (!email) return
                      const r = await api<{ message: string }>('waitlist', 'POST', {
                        email,
                        date: day,
                        serviceId: service.id,
                        name: user?.name,
                      })
                      toast(r.message)
                    }}
                  >
                    Join waitlist
                  </Button>
                </>
              )
            }
          </Result>
        )}
      </div>
      <Calendar serviceId={service.id} value={day} onChange={select} />
    </section>
  )
}
