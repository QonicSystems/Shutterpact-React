import { useSearchParams, useNavigate, Link } from 'react-router'
import { useState } from 'react'
import { api, useConfig, useData, invalidate, download, useIdentity } from '../../services/http'
import { base, browse, native } from '../../platform'
import { Button, Notice, Result, date, stamp, Status, Dialog } from '../../components/ui'
import { price } from '../../../shared/contracts'
import type { Booking } from '../bookings/types'
export interface Payment {
  id: string
  booking: { id: string; referenceNo: string; eventName: string }
  type: string
  status: string
  currency: string
  amount: number
  paymentMethod: string
  paidAt: string
  confirmedAt: string
  razorpayPaymentId: string
  advanceAmount: number
  remainingAmount: number
  totalPaidAmount: number
  outstandingAmount: number
  customerEmail: string
  customerName: string
}
export interface PaymentEvent {
  id: string
  paymentType: string
  status: string
  note: string
  transactionReference: string
  createdAt: string
}
export function Timeline({ id }: { id: string }) {
  const rows = useData<PaymentEvent[]>('payments/' + id + '/timeline')
  return (
    <Result query={rows} empty="No payment activity yet.">
      {(data) =>
        data.map((x) => (
          <article className="line" key={x.id}>
            <Status value={x.status} /> <strong>{x.paymentType.replaceAll('_', ' ')}</strong>
            <p>{x.note}</p>
            <small>
              {stamp(x.createdAt)} · {x.transactionReference}
            </small>
          </article>
        ))
      }
    </Result>
  )
}
export function usePayment() {
  const config = useConfig(),
    navigate = useNavigate(),
    [sandbox, setSandbox] = useState<{ id: string; full: boolean; amount: number }>()
  async function done(id: string) {
    await invalidate()
    navigate('/dashboard/bookings/' + id + '?paid=1')
  }
  async function pay(id: string, amount: number, full = false) {
    if (config.data?.paymentMode === 'mock') {
      if (!full) await api('payments/create-order', 'POST', { bookingId: id, amount, type: 'ADVANCE' })
      setSandbox({ id, amount, full })
      return
    }
    const result = await api<{
      redirect?: string
      paytmUrl?: string
      params?: Record<string, string>
      paid?: boolean
    }>('payments/paytm/initiate', 'POST', {
      bookingId: id,
      mobile: native,
      purpose: full ? 'BALANCE' : 'ADVANCE',
    })
    if (result.paid) return done(id)
    if (result.redirect) return browse(result.redirect)
    if (!result.paytmUrl || !result.params || !result.paytmUrl.startsWith('https://'))
      throw Error('Could not open the gateway.')
    const f = document.createElement('form')
    f.method = 'POST'
    f.action = result.paytmUrl
    for (const [key, value] of Object.entries(result.params)) {
      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = key
      input.value = value
      f.append(input)
    }
    document.body.append(f)
    f.submit()
  }
  return {
    pay,
    enabled: !!config.data && config.data.paymentMode !== 'disabled',
    dialog: sandbox && (
      <Dialog title="Sandbox payment" close={() => setSandbox(undefined)}>
        <strong>{price(sandbox.amount, 2)}</strong>
        <Button
          variant="primary"
          action={async () => {
            await api(
              'payments/' + sandbox.id + (sandbox.full ? '/full-payment' : '/mock-capture'),
              'POST',
              {},
            )
            await done(sandbox.id)
          }}
        >
          Simulate success
        </Button>
        <Button action={() => setSandbox(undefined)}>Cancel</Button>
      </Dialog>
    ),
  }
}
export function Simulator() {
  // A form navigation during refresh can interrupt the session cookie update.
  const restoring = useIdentity((state) => state.loading)
  const [params] = useSearchParams(),
    config = useConfig(),
    order = params.get('orderId'),
    amount = params.get('amount')
  return (
    <main className="wrap">
      <div className="box narrow sp-stack">
        <h1>Paytm sandbox</h1>
        {order && amount && config.data?.paymentMode === 'simulator' ? (
          <form className="sp-stack" method="post" action={base + '/api/payments/paytm/simulate-complete'}>
            <small>{order}</small>
            <strong className="sp-money">{price(+amount, 2)}</strong>
            <p>No money will be charged.</p>
            <input type="hidden" name="orderId" value={order} />
            <button className="btn btn-primary" disabled={restoring} name="outcome" value="SUCCESS">
              Simulate success
            </button>
            <button className="btn btn-outline" disabled={restoring} name="outcome" value="FAILURE">
              Cancel payment
            </button>
          </form>
        ) : (
          <Notice>{config.isPending ? 'Checking…' : 'Simulation unavailable or order missing.'}</Notice>
        )}
      </div>
    </main>
  )
}
export function Balance({ id }: { id: string }) {
  const query = useData<Booking>('bookings/' + id),
    { enabled, pay, dialog } = usePayment(),
    [params] = useSearchParams()
  return (
    <div className="box narrow sp-stack">
      <Link to={'/dashboard/bookings/' + id}>← Booking</Link>
      <h1>Pay balance</h1>
      <Notice>{params.has('paytm') && 'Payment failed. You can retry.'}</Notice>
      <Result query={query}>
        {(b) => (
          <>
            <h3>{b.eventName}</h3>
            <p>{b.referenceNo}</p>
            <p>
              Total {price(b.totalAmount, 2)} · Received {price(b.advancePaid, 2)}
            </p>
            <strong className="sp-money">{price(b.totalAmount - b.advancePaid, 2)}</strong>
            <Button
              disabled={!enabled || b.advancePaid >= b.totalAmount || !b.deliverablesReady}
              action={() => pay(id, Number((b.totalAmount - b.advancePaid).toFixed(2)), true)}
              variant="primary"
            >
              {enabled ? 'Pay balance' : 'Payments unavailable'}
            </Button>
          </>
        )}
      </Result>
      {dialog}
    </div>
  )
}
export function MyPayments() {
  const payments = useData<Payment[]>('payments/my-payments')
  return (
    <div className="sp-stack">
      <h1>My payments</h1>
      <Result query={payments} empty="No payments yet.">
        {(data) =>
          data.map((p) => (
            <article key={p.id} className="box sp-stack">
              <div className="sp-row spread">
                <Link to={'/dashboard/bookings/' + p.booking.id}>
                  {p.booking.referenceNo} • {p.booking.eventName}
                </Link>
                <Status value={p.status} />
              </div>
              <h3>
                {price(p.amount, 2)} · {p.type.replaceAll('_', ' ')}
              </h3>
              <small>
                {p.paymentMethod} · {p.razorpayPaymentId} · {stamp(p.paidAt)}{' '}
                {p.confirmedAt ? ' • Verified ' + date(p.confirmedAt) : ''}
              </small>
              <div>
                <Button
                  action={() =>
                    download('bookings/' + p.booking.id + '/invoice', p.booking.referenceNo + '.pdf')
                  }
                >
                  Invoice
                </Button>
              </div>
              <details>
                <summary>Transaction history</summary>
                <Timeline id={p.booking.id} />
              </details>
            </article>
          ))
        }
      </Result>
    </div>
  )
}
