import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import Decimal from 'decimal.js'
import { controller, type Ctx } from '../http/controller'
import {
  insert,
  byId,
  update,
  now,
  transaction,
  check,
  find,
  query,
  list,
  remove,
  fail,
  type Booking,
} from '../db'
import { reserveCheck } from './availability'
import { advance, lines, owned, customerLink } from './booking/core'
import { email, notify, sms, logEvent, broadcast } from '../jobs/events'
import { cfg, get } from '../config/env'
import { issueTicket, redeem, same } from '../security'
import { paymentForm, simulated, verified, gatewayReady } from '../integrations/paytm'
import { release } from './delivery'
const mode = cfg.PAYMENT_MODE
export function due(b: Booking, full: boolean) {
  if (full) {
    check(b.status === 'READY' && b.delivery_drive_link, 'Final work is not ready.', 409)
    return new Decimal(b.total_amount).minus(b.advance_paid).toDecimalPlaces(2).toNumber()
  }
  check(b.status === 'DRAFT', 'An advance has already been recorded.', 409)
  return advance(b.total_amount)
}
async function start(c: Ctx, full = false) {
  check(gatewayReady(), 'Payment service unavailable.', 503)
  return transaction(async () => {
    const b = await owned(c.body.bookingId || c.p.bookingId, c.user, 'pay', true)
    const amount = due(b, full)
    check(amount >= 0, 'Invalid balance', 409)
    const purpose = full ? 'BALANCE' : 'ADVANCE'
    if (!full) await reserveCheck(b.event_date, await lines(b.id))
    const previous = await find(
      'orders',
      "where booking_id=$1 and purpose=$2 and status in ('STARTED','REVIEW') order by created_at desc limit 1",
      [b.id, purpose],
    )
    if (previous) {
      check(previous.status !== 'REVIEW', 'Payment is under review', 409)
      if (Number(previous.amount) === amount) return previous
    }
    return insert('orders', {
      id: b.reference_no + '_' + randomUUID().replaceAll('-', '').slice(0, 18),
      booking_id: b.id,
      purpose,
      amount,
      native: c.body.mobile === true,
    })
  })
}
export async function capture(orderId: string, ref: string, method: string) {
  return transaction(async () => {
    const order = await byId('orders', orderId, true)
    const b = await byId('booking', order.booking_id, true)
    if (order.status === 'CAPTURED' && order.provider_ref === ref) return b
    check(order.status === 'STARTED', 'Order was already processed.', 409)
    const full = order.purpose === 'BALANCE'
    const amount = due(b, full)
    check(new Decimal(order.amount).eq(amount), 'Booking amount changed', 409)
    if (!full) await reserveCheck(b.event_date, await lines(b.id))
    const paid = full ? Number(b.total_amount) : amount
    const saved = await update('booking', b.id, {
      advance_paid: paid,
      ...(full
        ? {}
        : {
            status: 'PENDING_CONFIRMATION',
            contract_deadline: b.contract_signed_at ? null : new Date(Date.now() + 300000),
          }),
    })
    const prior = await find('payment', 'where booking_id=$1 order by created_at limit 1', [b.id])
    const type = full || Number(b.total_amount) === 0 ? 'FULL_PAYMENT' : 'ADVANCE_PAYMENT'
    const data = {
      booking_id: b.id,
      user_id: b.customer_id,
      customer_name: b.customer_name,
      customer_email: b.customer_email,
      customer_phone: b.customer_phone,
      amount,
      type,
      status: 'PAID',
      razorpay_order_id: order.id,
      razorpay_payment_id: ref,
      paid_at: now(),
      updated_at: now(),
      currency: 'INR',
      payment_method: method,
      advance_amount: full ? b.advance_paid : paid,
      remaining_amount: full ? amount : 0,
      total_paid_amount: paid,
      outstanding_amount: new Decimal(b.total_amount).minus(paid).toFixed(2),
    }
    const payment = prior ? await update('payment', prior.id, data) : await insert('payment', data)
    await insert('payment_event_log', {
      payment_id: payment.id,
      payment_type: type,
      status: 'PAID',
      transaction_reference: ref,
      note: method + ' payment received',
    })
    await update('orders', order.id, { status: 'CAPTURED', provider_ref: ref })
    await logEvent(b.id, 'PAYMENT_RECEIVED', type + ' INR ' + amount)
    await broadcast('Payment received', b.reference_no + ' • INR ' + amount, 'PAYMENT_RECEIVED')
    const text =
      b.reference_no +
      (full ? ' • Awaiting final verification.' : ' • Please sign your agreement within five minutes. ') +
      customerLink(b.id)
    await notify(b.customer_id, 'Payment received', text)
    await email(b.customer_email, 'Payment received', text)
    await sms(b.customer_phone, text)
    return saved
  })
}
export async function confirm(id: string, actor: string) {
  return transaction(async () => {
    const p = await byId('payment', id, true),
      b = await byId('booking', p.booking_id, true)
    check(
      p.type === 'FULL_PAYMENT' &&
        p.status === 'PAID' &&
        b.status === 'READY' &&
        b.delivery_drive_link &&
        Number(p.total_paid_amount) >= Number(b.total_amount),
      'Only unconfirmed full payments on ready bookings can be confirmed.',
      409,
    )
    const saved = await update('payment', id, {
      status: 'CONFIRMED',
      confirmed_by_admin_id: actor,
      confirmed_at: now(),
    })
    await insert('payment_event_log', {
      payment_id: id,
      payment_type: p.type,
      status: 'CONFIRMED',
      transaction_reference: p.razorpay_payment_id,
      note: 'Verified by administrator',
    })
    const delivered = await update('booking', b.id, { status: 'SERVICES_DELIVERED', released_at: now() })
    await logEvent(b.id, 'SERVICES_DELIVERED', 'Payment verified')
    await release(delivered)
    return saved
  })
}
async function callback(c: Ctx, params: Record<string, string>) {
  let target = '/cart?paytm=invalid'
  try {
    const order = await byId('orders', params.ORDERID)
    if (!(await verified(order, params))) {
      await query("update orders set status='FAILED' where id=$1 and status='STARTED'", [order.id])
      target =
        order.purpose === 'BALANCE'
          ? '/dashboard/bookings/' + order.booking_id + '/payment?paytm=failed'
          : '/cart?paytm=failed'
    } else {
      try {
        const b = await capture(order.id, params.TXNID, mode === 'simulator' ? 'Paytm sandbox' : 'Paytm')
        target = '/dashboard/bookings/' + b.id + '?paid=1'
      } catch {
        await query(
          "update orders set status='REVIEW',provider_ref=$2,note='Provider captured. Check allocation.' where id=$1 and status<>'CAPTURED'",
          [order.id, params.TXNID],
        )
        target = '/cart?paytm=review'
      }
    }
  } catch {
    target = '/cart?paytm=invalid'
  }
  return c.res.status(302).redirect(cfg.PUBLIC_ORIGIN + target)
}
async function mock(c: Ctx, full: boolean) {
  check(mode === 'mock', 'Simulation disabled')
  const order = await start(c, full)
  await capture(order.id, 'mock_' + order.id, 'Sandbox')
  return { status: 'captured' }
}
const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
export default [
  controller('payments/payments', {
    paytmInitiate: async (c) => {
      check(mode === 'paytm' || mode === 'simulator', 'Paytm disabled', 503)
      const order = await start(c, c.body.purpose === 'BALANCE')
      if (Number(order.amount) === 0) {
        await capture(order.id, 'free_' + order.id, 'Fully discounted')
        return { paid: true }
      }
      if (c.body.mobile)
        return {
          redirect:
            cfg.PUBLIC_ORIGIN + '/api/payments/handoff/' + (await issueTicket('payment', { id: order.id })),
        }
      return paymentForm(order)
    },
    handoff: async ({ p, res }) => {
      const data = await redeem('payment', p.id)
      const form = await paymentForm(await byId('orders', data.id))
      if (form.redirect) return res.status(302).redirect(cfg.PUBLIC_ORIGIN + form.redirect)
      if (!form.params) fail('Unable to start payment')
      return res.type('text/html').send(
        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ShutterPact • Paytm</title>' +
          '<body style="text-align:center;margin:14vh auto;font:16px system-ui;color:#191823"><img width="210" alt="ShutterPact" src="' +
          escape(cfg.PUBLIC_ORIGIN) +
          '/images/brand.svg"><p>Connecting to Paytm…</p><form method="post" action="' +
          escape(form.paytmUrl) +
          '">' +
          Object.entries(form.params)
            .map(([k, v]) => '<input type="hidden" name="' + escape(k) + '" value="' + escape(v) + '">')
            .join('') +
          '<button style="background:#7024ce;color:white;padding:14px 24px;border:0;border-radius:12px">Continue to Paytm</button></form><script>document.forms[0].submit()</script></body></html>',
      )
    },
    paytmCallback: (c) => callback(c, z.record(z.string(), z.string()).parse(c.body)),
    paytmSimulateComplete: async (c) => {
      if (mode !== 'simulator')
        return c.res.status(302).redirect(cfg.PUBLIC_ORIGIN + '/cart?paytm=disabled')
      const order = await byId('orders', c.body.orderId)
      return callback(c, await simulated(order, String(c.body.outcome || 'SUCCESS') === 'SUCCESS'))
    },
    createOrder: async (c) => {
      check(mode === 'mock')
      const order = await start(c)
      return { orderId: order.id, amount: Number(order.amount), currency: 'INR', status: 'created' }
    },
    webhook: async ({ req, body }) => {
      check(
        same(get('WEBHOOK_SECRET'), String(req.headers['x-webhook-secret'] || '')),
        'Invalid webhook',
        401,
      )
      if (body.event === 'payment.captured') {
        const order = await find(
          'orders',
          "where booking_id=$1 and purpose='ADVANCE' order by created_at desc limit 1",
          [body.bookingId],
        )
        check(
          order &&
            Number(body.amount) === Number(order.amount) &&
            body.currency === 'INR' &&
            body.orderId === order.id,
          'Receipt mismatch',
          409,
        )
        await capture(order.id, z.string().min(1).parse(body.transactionId), 'Gateway')
      }
      return { status: 'accepted' }
    },
    mockCapture: (c) => mock(c, false),
    payFull: (c) => mock(c, true),
    getTimeline: async ({ p, user }) => {
      await owned(p.bookingId, user, 'pay')
      return query(
        'select e.* from payment_event_log e join payment p on p.id=e.payment_id where p.booking_id=$1 order by e.created_at desc',
        [p.bookingId],
      )
    },
    getMyPayments: ({ user }) => payments(user.id),
    confirmPayment: ({ p, user }) => confirm(p.id, user.id),
  }),
  controller('payments/admin', {
    getPayments: () => payments(),
    deletePayment: ({ p }) =>
      transaction(async () => {
        await query('delete from payment_event_log where payment_id=$1', [p.id])
        return remove('payment', p.id)
      }),
  }),
]
async function payments(id?: string) {
  const all = await list('payment', 'where ($1::uuid is null or user_id=$1) order by paid_at desc', [id])
  const bookings = await query<Booking>('select * from booking where id=any($1::uuid[])', [
    all.map((p) => p.booking_id),
  ])
  return all.map((p) => ({
    ...p,
    booking: summaryForPayment(bookings.find((b) => b.id === p.booking_id)!),
  }))
}
function summaryForPayment(b: Booking) {
  return { id: b.id, referenceNo: b.reference_no, eventName: b.event_name, eventDate: b.event_date }
}
