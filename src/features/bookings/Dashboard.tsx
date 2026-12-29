import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { closed, delivered, price } from '../../../shared/contracts'
import {
  Button,
  Result,
  Notice,
  Status,
  mutate,
  date,
  stamp,
  formData,
  useAction,
} from '../../components/ui'
import { api, download, read, useData } from '../../services/http'

import { Calendar } from '../availability/Calendar'
import { useCart } from '../cart/store'
import { Timeline, usePayment } from '../payments/Payments'
import type { Booking, Task, Event } from './types'
import Agreement from './Agreement'
import { Chat } from './Chat'
import { Gallery, Revisions } from './Delivery'
import { Assign, AddTask, Control } from './Staff'

export default function Dashboard() {
  const { id } = useParams(),
    go = useNavigate(),
    query = useData<Booking[]>('bookings/my-bookings', !id),
    { run, error, pending } = useAction()
  if (id) return <Detail id={id} />
  const rows = query.data || []
  return (
    <>
      <div className="sp-row spread">
        <h1>My bookings</h1>
        <Link className="btn btn-primary" to="/services">
          Book a shoot
        </Link>
      </div>
      <div className="metrics">
        {[
          ['Bookings', rows.length],
          ['Total value', price(rows.reduce((x, b) => x + b.totalAmount, 0))],
          ['Open revisions', rows.reduce((x, b) => x + (b.openRevisions || 0), 0)],
        ].map(([title, n]) => (
          <div key={title} className="box">
            {title}
            <h2>{n}</h2>
          </div>
        ))}
      </div>
      <form
        className="sp-row"
        onSubmit={(e) => {
          e.preventDefault()
          const { ref } = formData(e)
          void run(async () => {
            const b = await api<Booking>('bookings/track/' + encodeURIComponent(ref.trim()))
            if (closed(b.status))
              throw Error('This booking is ' + b.status.toLowerCase() + '. Contact the studio for support.')
            go('/dashboard/bookings/' + b.id)
          })
        }}
      >
        <input
          className="grow"
          name="ref"
          required
          aria-label="Booking reference"
          placeholder="Booking reference"
        />
        <button className="btn btn-outline" disabled={pending}>
          Track booking
        </button>
      </form>
      <Notice>{error}</Notice>
      <Result query={query} empty={<Link to="/services">Choose your first photography service →</Link>}>
        {(list) =>
          list.map((b) => (
            <Link key={b.id} to={'/dashboard/bookings/' + b.id} className="booking-row sp-row spread">
              <div>
                <small>{b.referenceNo}</small>
                <h3>{b.eventName}</h3>
                {date(b.eventDate)}
              </div>
              <strong>{price(b.totalAmount, 2)}</strong>
              <Status value={b.status} />
              <span>View →</span>
            </Link>
          ))
        }
      </Result>
    </>
  )
}
function Actions({ b }: { b: Booking }) {
  const [next, set] = useState(''),
    { pay, dialog, enabled } = usePayment()
  const path = 'bookings/' + b.id
  if (closed(b.status))
    return <Notice>This booking has ended. Contact support with your reference for assistance.</Notice>
  return (
    <div className="sp-stack">
      {b.status === 'DRAFT' ? (
        <Button disabled={!enabled} action={() => pay(b.id, b.advanceDue)}>
          Retry advance
        </Button>
      ) : (
        <>
          {b.deliverablesReady &&
            (b.totalAmount > b.advancePaid ? (
              <Link className="btn btn-primary" to={'/dashboard/' + path + '/payment'}>
                Pay balance · {price(b.totalAmount - b.advancePaid, 2)}
              </Link>
            ) : (
              !b.verified && <strong>Waiting for final payment verification</strong>
            ))}
          {b.rescheduleStatus && (
            <p>
              Reschedule · {date(b.rescheduleRequestedDate)} <Status value={b.rescheduleStatus} />
            </p>
          )}
          {!delivered(b.status) && b.rescheduleStatus !== 'PENDING' && (
            <details>
              <summary>Reschedule event</summary>
              <Calendar value={next} onChange={set} />
              <Button
                disabled={!next || next === b.eventDate}
                action={() => mutate(path + '/reschedule-request', 'POST', { newDate: next })}
                message="Request sent"
              >
                Request date change
              </Button>
            </details>
          )}
        </>
      )}
      {['DRAFT', 'CONFIRMED', 'PENDING_CONFIRMATION'].includes(b.status) && (
        <Button
          variant="danger"
          confirm="Cancel this booking? This cannot be undone."
          action={() => mutate(path + '/cancel')}
        >
          Cancel booking
        </Button>
      )}
      {dialog}
    </div>
  )
}
function Tasks({ b, admin }: { b: Booking; admin: boolean }) {
  const tasks = useData<Task[]>('bookings/' + b.id + '/checklist', true, 30000),
    done = tasks.data?.filter((x) => x.completed).length || 0,
    editable = admin && !closed(b.status)
  return (
    <section className="box sp-stack">
      <h2>Milestones</h2>
      {tasks.data?.length ? (
        <>
          <progress max={tasks.data.length} value={done} />
          <strong>
            {done} of {tasks.data.length} complete · {Math.round((100 * done) / tasks.data.length)}%
          </strong>
        </>
      ) : null}
      <Result query={tasks} empty="No milestones assigned.">
        {(items) =>
          items.map((t) => (
            <div key={t.id} className="line">
              <strong>
                {t.completed ? '✓ ' : t.sortOrder + '. '}
                {t.milestone}
              </strong>
              <p>
                {t.responsibleRole} · {t.assignedToName || 'Unassigned'}{' '}
                {t.completed
                  ? stamp(t.completedAt)
                  : t.estimatedCompletionDate && ' · Due ' + date(t.estimatedCompletionDate)}
              </p>
              {t.note && <p>{t.note}</p>}
              {editable && <Assign b={b} t={t} />}
            </div>
          ))
        }
      </Result>
      {editable && <AddTask id={b.id} />}
    </section>
  )
}
export function Detail({ id, admin = false }: { id: string; admin?: boolean }) {
  const path = 'bookings/' + id,
    query = useData<Booking>((admin ? 'admin/' : '') + path, true, 30000),
    events = useData<Event[]>(path + '/events'),
    [params, change] = useSearchParams()
  useEffect(() => {
    if (
      !admin &&
      params.has('paid') &&
      query.data &&
      query.data.status !== 'DRAFT' &&
      (query.data.advancePaid > 0 || query.data.totalAmount === 0)
    ) {
      const draft = read<{ bookingId?: string; cart?: string }>('shutterpactCheckout', {}, true)
      const fingerprint = JSON.stringify(useCart.getState().items.map((s) => [s.id, s.quantity, s.price]))
      if (
        draft.bookingId === id &&
        draft.cart === fingerprint &&
        read<Booking | null>('lastBooking', null, true)?.id === id
      ) {
        useCart.getState().clear()
      }
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        void import('canvas-confetti').then((m) => m.default({ particleCount: 85, spread: 90 }))
      change({}, { replace: true })
    }
  }, [admin, params, query.data, id, change])
  return (
    <Result query={query}>
      {(b) => {
        const locked = closed(b.status) || b.status === 'DRAFT'
        return (
          <>
            <Link to={admin ? '/admin/bookings' : '/dashboard'}>← All bookings</Link>
            <Notice>{params.has('paytm') && 'Payment failed. Please try again.'}</Notice>
            <div className="sp-row spread">
              <div>
                <small>{b.referenceNo}</small>
                <h1>{b.eventName}</h1>
              </div>
              <Status value={b.status} />
            </div>
            <div className="sp-two top">
              <div className="sp-stack">
                <section className="box sp-stack">
                  <h2>
                    {date(b.eventDate)} · {b.eventType}
                  </h2>
                  <p>{[b.venueName, b.venueAddress, b.city].filter(Boolean).join(', ')}</p>
                  <p>
                    {b.customerName} · {b.customerPhone} · {b.customerEmail}
                  </p>
                  {b.services?.map((x) => (
                    <div className="line sp-row spread" key={x.serviceId}>
                      {x.quantity} × {x.serviceName}
                      <strong>{price(x.quantity * x.price, 2)}</strong>
                    </div>
                  ))}
                  <p>
                    Total with GST {price(b.totalAmount, 2)} {b.promoCode && ' · ' + b.promoCode} · Received{' '}
                    {price(b.advancePaid, 2)}
                  </p>
                  {!locked && (
                    <div className="sp-row">
                      <Button action={() => download(path + '/invoice', b.referenceNo + '.pdf')}>
                        GST invoice
                      </Button>
                      <Button action={() => download(path + '/calendar.ics', b.referenceNo + '.ics')}>
                        Add to calendar
                      </Button>
                    </div>
                  )}
                  {admin ? <Control b={b} /> : <Actions b={b} />}
                </section>
                {b.status !== 'DRAFT' && <Agreement id={id} readonly={admin || locked} />}
                {!admin && b.deliveryDriveLink && b.verified && (
                  <Gallery id={id} link={b.deliveryDriveLink} />
                )}
                <Revisions id={id} admin={admin} eligible={delivered(b.status) && b.verified} />
                <section className="box">
                  <h2>Payment history</h2>
                  <Timeline id={id} />
                </section>
              </div>
              <div className="sp-stack">
                <Tasks b={b} admin={admin} />
                <Chat id={id} admin={admin} locked={locked} />
                <section className="box">
                  <h2>Activity</h2>
                  <Result query={events}>
                    {(rows) =>
                      rows.map((e) => (
                        <div key={e.id} className="line">
                          <Status value={e.status} /> <small>{stamp(e.createdAt)}</small>
                          <p>{e.note}</p>
                        </div>
                      ))
                    }
                  </Result>
                </section>
              </div>
            </div>
          </>
        )
      }}
    </Result>
  )
}
