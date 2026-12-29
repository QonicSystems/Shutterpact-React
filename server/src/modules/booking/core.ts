import { z } from 'zod'
import Decimal from 'decimal.js'
import { DateTime } from 'luxon'
import { booking, isAdmin, isCrew, delivered, closed } from '../../../../shared/contracts'
import {
  check,
  byId,
  insert,
  list,
  update,
  find,
  query,
  fail,
  lock,
  count,
  today,
  transaction,
  first,
  type Booking,
  type User,
  type Row,
} from '../../db'
import { controller, type Ctx } from '../../http/controller'
import { releaseWaitlist, reserveCheck } from '../availability'
import { logEvent, broadcast, email, notify, queue } from '../../jobs/events'
import { cfg, ready } from '../../config/env'
import { digest } from '../../security'
export const advance = (total: string | number) =>
  new Decimal(total).mul('.3').toDecimalPlaces(2).toNumber()
export const entitlement = (b: Booking) =>
  Boolean(b.released_at && delivered(b.status) && Number(b.advance_paid) >= Number(b.total_amount))
export function summary(b: Booking, staff = false) {
  const {
    id,
    reference_no,
    customer_email,
    customer_phone,
    customer_name,
    event_name,
    event_type,
    event_date,
    city,
    venue_name,
    venue_address,
    total_amount,
    advance_paid,
    status,
    reschedule_status,
    reschedule_requested_date,
  } = b
  return {
    id,
    reference_no,
    customer_email,
    customer_phone,
    customer_name,
    event_name,
    event_type,
    event_date,
    city,
    venue_name,
    venue_address,
    total_amount,
    advance_paid,
    status,
    reschedule_status,
    reschedule_requested_date,
    advanceDue: advance(b.total_amount),
    deliverablesReady: !!b.delivery_drive_link && !closed(status),
    deliveryDriveLink: staff ? b.delivery_drive_link : entitlement(b) ? b.released_link : null,
    verified: entitlement(b),
  }
}
export async function owned(
  id: unknown,
  user: User,
  mode: 'view' | 'customer' | 'staff' | 'pay' = 'view',
  locking = false,
) {
  const row = await byId('booking', id, locking)
  if (user.id === row.customer_id && mode !== 'staff') return row
  if (mode !== 'customer' && isAdmin(user.role)) return row
  if (
    (mode === 'staff' || mode === 'view') &&
    isCrew(user.role) &&
    (await first('select id from checklist_item where booking_id=$1 and assigned_to_id=$2', [id, user.id]))
  )
    return row
  fail('You do not have access to this booking.', 403)
}
export async function lines(id: string) {
  return query<{
    service_id: string
    service_name: string
    quantity: number
    price: number
    category: string
  }>(
    'select s.name service_name,s.category,l.service_id,l.quantity,l.price_at_booking::float price from booking_service l join services s on s.id=l.service_id where l.booking_id=$1',
    [id],
  )
}
export async function details(b: Booking, staff = false) {
  const services = await lines(b.id)
  const code = b.promo_code_id ? await byId('promo_code', b.promo_code_id) : undefined
  return { ...summary(b, staff), promoCode: code?.code, services }
}
export async function offer(code: string, redeem = false) {
  const promo = await find(
    'promo_code',
    'where upper(code)=upper($1) and active and (expires_at is null or expires_at>now())' +
      (redeem ? ' for update' : ''),
    [code.trim()],
  )
  check(promo, 'Invalid or expired promo code.', 400)
  check(promo.max_uses === null || promo.used_count < promo.max_uses, 'Offer limit reached.', 409)
  return promo
}
export function calculate(
  base: Decimal.Value,
  promo?: Pick<Row<'promo_code'>, 'discount_type' | 'discount_value'>,
) {
  const amount = new Decimal(base)
  const reduction = promo
    ? promo.discount_type === 'PERCENTAGE'
      ? amount.mul(promo.discount_value).div(100)
      : new Decimal(promo.discount_value)
    : new Decimal(0)
  return Decimal.max(0, amount.minus(reduction)).mul('1.18').toDecimalPlaces(2).toNumber()
}
export async function createDraft({ user, req, body }: Ctx) {
  const x = booking.parse(body)
  check(x.customerEmail === user.email.toLowerCase(), 'Use your account email.', 400)
  const key = req.headers['idempotency-key']
  const submission = key ? digest(user.id + ':' + key) : null
  return transaction(async () => {
    if (submission) {
      await lock(submission)
      const old = await find('booking', 'where submission_key=$1', [submission])
      if (old) return summary(old)
    }
    const requested = x.services.map((l) => ({ service_id: l.serviceId, quantity: l.quantity }))
    await reserveCheck(x.eventDate, requested)
    let price = new Decimal(0)
    const items = []
    for (const line of requested) {
      const s = await byId('services', line.service_id)
      items.push({ ...line, price_at_booking: s.price })
      price = price.plus(new Decimal(s.price).mul(line.quantity))
    }
    const promo = x.promoCode ? await offer(x.promoCode, true) : undefined
    if (promo) {
      check(price.gte(promo.min_order_value || 0), 'Order is below the promotion minimum.', 400)
      check(
        promo.per_user_limit == null ||
          (await count('select count(*) from booking where customer_id=$1 and promo_code_id=$2', [
            user.id,
            promo.id,
          ])) < promo.per_user_limit,
        'Offer already used.',
        409,
      )
      await update('promo_code', promo.id, { used_count: promo.used_count + 1 })
    }
    const total = calculate(price, promo)
    check(
      x.quotedTotal === undefined || total === x.quotedTotal,
      'Price changed. Review the current quote.',
      409,
    )
    const prefix = 'FF-' + today().slice(0, 4) + '-'
    await lock(prefix)
    const n =
      1 +
      (await count(
        "select coalesce(max(substring(reference_no from '[0-9]+$')::bigint),0) from booking where reference_no like $1",
        [prefix + '%'],
      ))
    const b = await insert('booking', {
      reference_no: prefix + String(n).padStart(5, '0'),
      customer_id: user.id,
      customer_email: user.email,
      customer_name: x.customerName,
      customer_phone: x.customerPhone,
      event_name: x.eventName,
      event_type: x.eventType,
      event_date: x.eventDate,
      city: x.city,
      venue_name: x.venueName,
      venue_address: x.venueAddress,
      total_amount: total,
      advance_paid: 0,
      status: 'DRAFT',
      promo_code_id: promo?.id,
      submission_key: submission,
    })
    for (const line of items) await insert('booking_service', { booking_id: b.id, ...line })
    for (const t of await list('milestone_template', 'where active order by sort_order')) {
      await insert('checklist_item', {
        booking_id: b.id,
        milestone: t.milestone,
        responsible_role: t.responsible_role,
        sort_order: t.sort_order,
        requires_drive_link: t.requires_drive_link,
        completed_at: t.sort_order === 1 ? new Date() : null,
        estimated_completion_date: DateTime.fromISO(b.event_date)
          .plus({ days: Math.max(0, t.sort_order - 2) })
          .toISODate(),
      })
    }
    await logEvent(b.id, 'CREATED', 'Booking draft created')
    return summary(b)
  })
}
export async function cancel(b: Booking, status: 'CANCELLED' | 'REJECTED', reason: string) {
  check(!closed(b.status), 'Booking is already terminated.', 409)
  await update('booking', b.id, { status })
  await logEvent(b.id, status, reason)
  if (b.google_cal_event_id) await queue('calendar-delete', { id: b.id, event: b.google_cal_event_id })
  await releaseWaitlist(b.event_date, b.event_date)
  await notify(b.customer_id, reason, b.reference_no + ' • ' + b.event_name)
  await email(b.customer_email, reason, b.reference_no + ' • ' + b.event_name)
  await broadcast(reason, b.reference_no, 'BOOKING', true)
  return { status }
}
export async function approveBooking(id: string) {
  return transaction(async () => {
    const b = await byId('booking', id, true)
    check(
      ['DRAFT', 'PENDING_CONFIRMATION'].includes(b.status) && b.contract_signed_at,
      'A signed agreement and pending booking are required.',
      409,
    )
    await update('booking', id, { status: 'CONFIRMED' })
    await logEvent(id, 'CONFIRMED', 'Booking confirmed')
    await notify(b.customer_id, 'Your booking is confirmed', b.reference_no)
    await email(
      b.customer_email,
      'Booking confirmed • ' + b.reference_no,
      'Your GST invoice is attached.',
      { kind: 'invoice', id },
      'invoice:' + id,
    )
    if (ready('GOOGLE_SERVICE_ACCOUNT_FILE', 'GOOGLE_CALENDAR_ID'))
      await queue('calendar', { id }, 'calendar:' + id)
    return { status: 'CONFIRMED' }
  })
}
export async function decide(id: string, approve: boolean) {
  return transaction(async () => {
    const b = await byId('booking', id, true),
      date = b.reschedule_requested_date
    check(
      date && b.reschedule_status === 'PENDING' && !closed(b.status) && !delivered(b.status),
      'No open request',
      409,
    )
    const status = approve ? 'APPROVED' : 'REJECTED'
    if (approve) {
      for (const d of [date, b.event_date].sort()) await lock('slot:' + d)
      await reserveCheck(date, await lines(id), id)
      await update('booking', id, { event_date: date, reminder1_sent: false, reminder7_sent: false })
      await query(
        'update checklist_item set estimated_completion_date=$1::date+greatest(sort_order-2,0) where booking_id=$2 and completed_at is null',
        [date, b.id],
      )
      await releaseWaitlist(b.event_date, b.event_date)
      if (b.google_cal_event_id) await queue('calendar', { id })
    }
    await update('booking', id, { reschedule_status: status, reschedule_requested_date: null })
    await logEvent(id, 'RESCHEDULE_' + status, date)
    await notify(b.customer_id, 'Reschedule ' + status, b.reference_no + ' • ' + date)
    await email(b.customer_email, 'Reschedule ' + status, b.reference_no + ' • ' + date)
    return { status }
  })
}
export async function deleteBooking(id: string, permanent = false) {
  const b = await byId('booking', id, true)
  check(
    !permanent || !['CONFIRMED', 'PENDING_CONFIRMATION', 'IN_PROGRESS'].includes(b.status),
    'Active booking cannot be deleted.',
    409,
  )
  await query(
    'delete from payment_event_log where payment_id in (select id from payment where booking_id=$1)',
    [id],
  )
  for (const t of [
    'payment',
    'completed_task',
    'checklist_item',
    'booking_message',
    'booking_service',
    'booking_employee',
    'revision',
    'wallet_credit',
  ])
    await query('delete from ' + t + ' where booking_id=$1', [id])
  await query('update testimonial set booking_id=null where booking_id=$1', [id])
  await query('delete from booking where id=$1', [id])
}
const promo = z.object({
  code: z.string().trim().min(1).max(50).toUpperCase(),
  discountType: z.enum(['PERCENTAGE', 'FLAT']),
  discountValue: z.coerce.number().positive(),
  expiresAt: z.string().nullish(),
  minOrderValue: z.coerce.number().nonnegative().nullish(),
  perUserLimit: z.coerce.number().int().positive().nullish(),
  maxUses: z.coerce.number().int().positive().nullish(),
  eligibilityNote: z.string().nullish(),
})
export const promotions = [
  controller('pricing/admin', {
    getPromoCodes: () => list('promo_code', 'order by code'),
    createPromoCode: async ({ body }) => {
      const p = promo.parse(body)
      return insert('promo_code', {
        code: p.code,
        discount_type: p.discountType,
        discount_value: p.discountValue,
        expires_at: p.expiresAt || null,
        min_order_value: p.minOrderValue,
        per_user_limit: p.perUserLimit,
        max_uses: p.maxUses,
        eligibility_note: p.eligibilityNote,
      })
    },
    togglePromoCode: ({ p }) =>
      first('update promo_code set active=not active where id=$1 returning *', [p.id]),
  }),
  controller('pricing/promotions', {
    listActive: () =>
      list('promo_code', 'where active and (expires_at is null or expires_at>now()) order by code'),
  }),
]
export const customerLink = (id: string) => cfg.PUBLIC_ORIGIN + '/dashboard/bookings/' + id
