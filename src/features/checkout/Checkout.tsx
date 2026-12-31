import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { event, price, discount, type EventInfo, type Offer, type Product } from '../../../shared/contracts'
import { read, store, api, useIdentity, useData, useConfig, toast } from '../../services/http'
import { native, secret } from '../../platform'
import { Button, date, Notice, Result } from '../../components/ui'
import { Calendar, today } from '../availability/Calendar'
import { Photo } from '../catalog/Catalog'
import { image, thumbnail } from '../catalog/photography'
import { useCart } from '../cart/store'
import { usePayment } from '../payments/Payments'
import type { Booking } from '../bookings/types'
interface Draft {
  step: number
  event?: EventInfo
  date?: string
  offer?: Offer
  key: string
  bookingId?: string
  cart?: string
}
const key = 'shutterpactCheckout'
function restore(): Draft {
  const saved = read<Partial<Draft>>(key, {}, true)
  const legacy = saved as {
    bookingData?: EventInfo & {
      eventDate?: string
      promoCode?: string
      discountType?: Offer['discountType']
      discountValue?: number
    }
  }
  const data = legacy.bookingData
  const info = event.safeParse(saved.event || data)
  const offer =
    saved.offer ||
    (data?.promoCode
      ? ({
          code: data.promoCode,
          discountType: data.discountType,
          discountValue: Number(data.discountValue),
        } as Offer)
      : undefined)
  return {
    step: Math.min(info.success ? 4 : 2, Math.max(1, Number(saved.step) || 1)),
    event: info.success ? info.data : undefined,
    date: saved.date || data?.eventDate,
    offer,
    key: saved.key || crypto.randomUUID(),
    bookingId: saved.bookingId,
    cart: saved.cart,
  }
}
function EventForm({ draft, next }: { draft: Draft; next: (d: EventInfo) => void }) {
  const u = useIdentity((s) => s.user)
  const defaults = {
    customerName: u?.name || '',
    customerPhone: u?.phone || '',
    ...draft.event,
    customerEmail: u?.email || draft.event?.customerEmail || '',
  }
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EventInfo>({ resolver: zodResolver(event), defaultValues: defaults })
  const common = [
    'customerName',
    'customerEmail',
    'customerPhone',
    'eventName',
    'city',
    'venueName',
    'venueAddress',
  ] as const
  return (
    <form className="sp-stack" onSubmit={handleSubmit(next)}>
      <div className="sp-two">
        {common.map((k) => (
          <label key={k}>
            {
              {
                customerName: 'Your name',
                customerEmail: 'Email',
                customerPhone: 'Phone',
                eventName: 'Event name',
                city: 'City',
                venueName: 'Venue name (optional)',
                venueAddress: 'Venue address',
              }[k]
            }
            <input
              {...register(k)}
              type={k === 'customerEmail' ? 'email' : k === 'customerPhone' ? 'tel' : 'text'}
              readOnly={
                !!(
                  (k === 'customerEmail' && u?.email) ||
                  (k === 'customerName' && u?.name) ||
                  (k === 'customerPhone' && u?.phone)
                )
              }
              required={k !== 'venueName'}
            />
            <Notice>{errors[k]?.message}</Notice>
          </label>
        ))}
        <label>
          Event type
          <select {...register('eventType')} required>
            <option value="">Choose…</option>
            {['Wedding', 'Pre-Wedding', 'Corporate', 'Maternity', 'Other'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <button className="btn btn-primary">Choose date</button>
    </form>
  )
}
const reasons: Record<string, string> = {
  failed: 'Payment cancelled or declined. Your selection is saved.',
  invalid: 'The gateway response could not be verified.',
  disabled: 'This payment option is disabled.',
  error: 'The provider did not complete payment.',
  review: 'Payment received but your slot needs review. Contact support before paying again.',
}
export default function Checkout() {
  const { items, remove, set } = useCart(),
    catalog = useData<Product[]>('services'),
    config = useConfig()
  const [draft, save] = useState(restore),
    [query] = useSearchParams(),
    navigate = useNavigate()
  const { user, loading } = useIdentity(),
    { enabled, pay, dialog } = usePayment()
  const { step, offer } = draft
  const promos = useData<Offer[]>('promo-codes/active', step === 4)
  const cart = JSON.stringify(items.map((s) => [s.id, s.quantity, s.price]))
  function change(part: Partial<Draft>) {
    save((d) => ({
      ...d,
      ...part,
      ...('date' in part || 'event' in part || 'offer' in part
        ? { key: crypto.randomUUID(), bookingId: undefined }
        : {}),
    }))
  }
  useEffect(() => {
    if (items.length) {
      store(key, draft, true)
      if (native) void secret('draft', JSON.stringify(draft))
    }
  }, [draft, items.length])
  useEffect(() => {
    if (!catalog.data || !items.length) return
    const synced = items.flatMap((i) => {
      const found = catalog.data.find((s) => s.id === i.id)
      return found ? [{ ...found, quantity: i.quantity }] : []
    })
    if (synced.length !== items.length || synced.some((s, i) => s.price !== items[i].price)) {
      set(synced)
      change({ step: 1, offer: undefined })
      toast('The catalogue changed. Review the updated cart.', true)
    }
  }, [catalog.data, items, set])
  const subtotal = items.reduce((sum, l) => sum + l.price * l.quantity, 0)
  const saving = discount(subtotal, offer),
    net = subtotal - saving,
    total = Math.round((net * 1.18 + 1e-8) * 100) / 100,
    advance = Math.round((total * 0.3 + 1e-8) * 100) / 100
  async function apply(p: Offer) {
    await api('bookings/validate-promo/' + encodeURIComponent(p.code))
    if (Number(p.minOrderValue) > subtotal) throw Error('Minimum order ' + price(Number(p.minOrderValue)))
    change({ offer: p })
    toast('You saved ' + price(discount(subtotal, p), 2))
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      void import('canvas-confetti')
        .then((m) => m.default({ particleCount: 45, spread: 60 }))
        .catch(() => {})
  }
  async function checkout() {
    if (!user) {
      store('postLoginRedirect', '/cart', true)
      navigate('/auth/login?returnUrl=/cart')
      return
    }
    if (!draft.event || draft.event.customerEmail.toLowerCase() !== user.email.toLowerCase()) {
      change({ step: 2 })
      throw Error('Review the contact information for your account.')
    }
    const b = await api<Booking>(
      'bookings',
      'POST',
      {
        ...draft.event,
        eventDate: draft.date,
        promoCode: offer?.code,
        quotedTotal: total,
        services: items.map((s) => ({ serviceId: s.id, quantity: s.quantity })),
      },
      { headers: { 'Idempotency-Key': draft.key + cart.replace(/[^\w-]/g, '').slice(-60) } },
    )
    store('lastBooking', b, true)
    change({ bookingId: b.id, cart })
    if (b.status !== 'DRAFT') {
      navigate('/dashboard/bookings/' + b.id)
      return
    }
    await pay(b.id, b.advanceDue)
  }
  return (
    <main className="wrap">
      <section className="compact checkout sp-stack">
        <p className="eyebrow">Booking • Step {step} of 4</p>
        <h1>{['Review cart', 'Event details', 'Choose a date', 'Review & pay'][step - 1]}</h1>
        <div className="sp-tabs booking-steps">
          {['Cart', 'Event', 'Date', 'Payment'].map((title, i) => (
            <button
              key={title}
              aria-pressed={step === i + 1}
              disabled={i + 1 > step}
              onClick={() => change({ step: i + 1 })}
            >
              {title}
            </button>
          ))}
        </div>
        <Notice>{reasons[query.get('paytm') || '']}</Notice>
        {!items.length ? (
          <>
            <p>Your cart is empty.</p>
            <Link to="/services" className="btn btn-primary">
              Explore services
            </Link>
          </>
        ) : (
          <>
            {(step === 1 || step === 4) &&
              items.map((s) => (
                <article key={s.id} className="line sp-row cart-item">
                  <Photo alt="" src={thumbnail(image(s))} />
                  <div className="grow">
                    <strong>{s.name}</strong>
                    <small>
                      {s.quantity} × {price(s.price)}
                    </small>
                  </div>
                  <strong>{price(s.price * s.quantity)}</strong>
                  {step === 1 && <Button action={() => remove(s.id)}>Remove</Button>}
                </article>
              ))}
            {step === 1 && (
              <>
                <div className="sp-row spread">
                  <h3>Subtotal</h3>
                  <strong>{price(subtotal)}</strong>
                </div>
                <Button variant="primary" action={() => change({ step: 2 })}>
                  Continue
                </Button>
              </>
            )}
            {step === 2 && !loading && (
              <EventForm draft={draft} next={(data) => change({ event: data, step: 3 })} />
            )}
            {step === 3 && (
              <>
                <Calendar value={draft.date || ''} onChange={(d) => change({ date: d })} />
                <Button
                  disabled={!draft.date || draft.date < (config.data?.today || today())}
                  variant="primary"
                  action={() => change({ step: 4 })}
                >
                  Review &amp; pay
                </Button>
              </>
            )}
            {step === 4 && draft.event && (
              <>
                <section>
                  <h3>{draft.event.eventName}</h3>
                  <p>
                    {date(draft.date)} · {draft.event.eventType} · {draft.event.venueName}{' '}
                    {draft.event.venueAddress}, {draft.event.city}
                  </p>
                  <small>
                    {draft.event.customerName} · {draft.event.customerEmail} · {draft.event.customerPhone}
                  </small>
                </section>
                <h3>Available offers</h3>
                <Result query={promos} empty="No current offers.">
                  {(rows) =>
                    rows.map((p) => (
                      <div key={p.id} className="line sp-row spread">
                        <div>
                          <strong>
                            {p.code} ·{' '}
                            {p.discountType === 'PERCENTAGE'
                              ? p.discountValue + '%'
                              : price(p.discountValue)}{' '}
                            off
                          </strong>
                          <small>
                            {p.eligibilityNote} · {p.expiresAt ? 'Until ' + date(p.expiresAt) : 'No expiry'}
                          </small>
                        </div>
                        <Button action={() => apply(p)} disabled={offer?.code === p.code}>
                          Save {price(discount(subtotal, p))}
                        </Button>
                      </div>
                    ))
                  }
                </Result>
                {offer && <Button action={() => change({ offer: undefined })}>Remove {offer.code}</Button>}
                {Object.entries({
                  'Service total': subtotal,
                  Discount: -saving,
                  'CGST (9%)': net * 0.09,
                  'SGST (9%)': net * 0.09,
                  'Total with tax': total,
                  'Balance after advance': total - advance,
                }).map(([k, v]) => (
                  <div className="sp-row spread" key={k}>
                    {k}
                    <strong>{price(v, 2)}</strong>
                  </div>
                ))}
                <p>Sign your agreement within five minutes of payment to keep the reservation.</p>
                <Button
                  disabled={loading || !enabled || !catalog.data || !draft.date}
                  action={checkout}
                  variant="primary"
                >
                  {!user
                    ? 'Sign in to pay'
                    : !enabled
                      ? 'Payments unavailable'
                      : 'Pay 30% advance · ' + price(advance, 2)}
                </Button>
              </>
            )}
            {step > 1 && <Button action={() => change({ step: step - 1 })}>Back</Button>}
          </>
        )}
        {dialog}
      </section>
    </main>
  )
}
export function Confirmation() {
  const user = useIdentity((s) => s.user),
    b = read<Booking | null>('lastBooking', null, true),
    query = useData<Booking>('bookings/' + b?.id, !!b?.id && !!user)
  return (
    <main className="wrap compact box sp-stack">
      <h1>Booking status</h1>
      {b?.id && !user ? (
        <Link to="/auth/login?returnUrl=/book/confirmation">Sign in to check booking status</Link>
      ) : b?.id ? (
        <Result query={query}>
          {(row) => (
            <Link to={'/dashboard/bookings/' + row.id}>
              {row.referenceNo} · {row.status.replaceAll('_', ' ')}
            </Link>
          )}
        </Result>
      ) : (
        <p>No recent booking.</p>
      )}
      <Link to="/dashboard">My dashboard</Link>
    </main>
  )
}
