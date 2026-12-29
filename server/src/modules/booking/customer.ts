import { z } from 'zod'
import { name, closed, delivered, id } from '../../../../shared/contracts'
import { controller, binary, type Ctx } from '../../http/controller'
import {
  byId,
  check,
  find,
  list,
  insert,
  update,
  remove,
  query,
  transaction,
  count,
  now,
  today,
  fail,
  type Booking,
} from '../../db'
import { cfg } from '../../config/env'
import { broadcast, logEvent, email, notify } from '../../jobs/events'
import { manual, gallery } from '../delivery'
import { document, calendarFile } from '../../integrations/documents'
import { terms } from '../../integrations/terms'
import { thread, message, typingStatus } from '../messaging'
import { cancel, owned, summary, details, offer, createDraft, lines } from './core'
import { reserveCheck } from '../availability'
export async function checklist(id: string) {
  return query(
    'select c.*,c.completed_at is not null completed,u.name assigned_to_name from checklist_item c left join users u on c.assigned_to_id=u.id where c.booking_id=$1 order by sort_order',
    [id],
  )
}
async function pdf(c: Ctx, kind: string) {
  const b = await owned(c.p.id, c.user)
  return binary(c.res, await document(kind, b.id), 'application/pdf', kind + '-' + b.reference_no + '.pdf')
}
export function agreement(b: Booking) {
  return {
    referenceNo: b.reference_no,
    signed: !!b.contract_signed_at,
    signerName: b.contract_signer_name,
    signedAt: b.contract_signed_at,
    deadline: !b.contract_signed_at && b.contract_deadline ? Date.parse(b.contract_deadline) : null,
    customerName: b.customer_name,
    eventName: b.event_name,
    eventDate: b.event_date,
    eventType: b.event_type,
    city: b.city,
    totalAmount: Number(b.total_amount),
    advancePaid: Number(b.advance_paid),
    terms,
  }
}
const bookings = controller('booking/bookings', {
  list: async () => (await list('booking', "where status!='DRAFT'")).map((b) => summary(b, true)),
  myBookings: async ({ user }) =>
    (
      await query<Booking & { open_revisions: number }>(
        "select b.*,(select count(*)::int from revision r where r.booking_id=b.id and r.status in ('OPEN','IN_PROGRESS')) open_revisions from booking b where customer_id=$1 and b.status!='DRAFT' order by b.created_at desc",
        [user.id],
      )
    ).map((b) => ({ ...summary(b), openRevisions: b.open_revisions })),
  create: createDraft,
  get: async ({ p, user }) => details(await owned(p.id, user)),
  track: async ({ p, user }) => {
    const b =
      (await find('booking', 'where upper(reference_no)=upper($1)', [p.referenceNo])) ??
      fail('Booking not found.', 404)
    return summary(await owned(b.id, user))
  },
  calendar: async ({ p, user, res }) => {
    const b = await owned(p.id, user)
    return binary(res, calendarFile(b), 'text/calendar', b.reference_no + '.ics')
  },
  invoice: (c) => pdf(c, 'invoice'),
  contractPdf: (c) => pdf(c, 'contract'),
  contract: async ({ p, user }) => agreement(await owned(p.id, user)),
  signContract: ({ p, user, body, req }) =>
    transaction(async () => {
      const b = await owned(p.id, user, 'customer', true)
      check(
        !b.contract_signed_at && !closed(b.status) && b.status !== 'DRAFT',
        'This agreement cannot be signed.',
        409,
      )
      check(
        !b.contract_deadline || Date.parse(b.contract_deadline) > Date.now(),
        'The signing deadline has passed.',
        409,
      )
      const sig = z
        .string()
        .max(500000)
        .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/)
        .parse(body.signature)
      const bytes = Buffer.from(sig.split(',')[1], 'base64')
      check(
        bytes.length > 60 && bytes.readUInt32BE(16) <= 2400 && bytes.readUInt32BE(20) <= 1000,
        'Invalid signature.',
        400,
      )
      const signer = name.parse(body.signerName)
      const signed = await update('booking', p.id, {
        contract_signer_name: signer,
        contract_signature: sig,
        contract_signed_at: now(),
      })
      await logEvent(b.id, 'CONTRACT_SIGNED', signer + ' (' + req.ip + ')')
      await email(
        b.customer_email,
        'Signed contract • ' + b.reference_no,
        'Your signed service agreement is attached.',
        { kind: 'contract', id: p.id },
      )
      return agreement(signed)
    }),
  deliverables: gallery,
  deliverableContent: gallery,
  messages: thread,
  typing: (c) => message(c, true),
  typingStatus,
  postMessage: (c) => message(c),
  cancel: ({ user, p }) =>
    transaction(async () => {
      const b = await owned(p.id, user, 'customer', true)
      check(
        ['DRAFT', 'PENDING_CONFIRMATION', 'CONFIRMED'].includes(b.status),
        'Cancellation is unavailable.',
        409,
      )
      return cancel(b, 'CANCELLED', 'Booking cancelled by customer')
    }),
  modify: async ({ p, body, user }) => {
    if (body.deliveryDriveLink) return manual(p.id, String(body.deliveryDriveLink))
    const record = await owned(p.id, user)
    await logEvent(record.id, 'MODIFICATION_REQUESTED', user.name)
    return { status: 'mock-modification-logged', bookingId: record.id }
  },
  checklist: async ({ p, user }) => {
    await owned(p.id, user)
    return checklist(p.id)
  },
  getEvents: async ({ p, user }) => {
    await owned(p.id, user)
    return list('booking_event_log', 'where booking_id=$1 order by created_at', [p.id])
  },
  requestReschedule: ({ user, p, body }) =>
    transaction(async () => {
      const b = await owned(p.id, user, 'customer', true),
        date = z.iso.date().parse(body.newDate)
      check(
        !closed(b.status) &&
          !delivered(b.status) &&
          b.status !== 'DRAFT' &&
          date >= today() &&
          date !== b.event_date,
        'Rescheduling is unavailable for this date.',
        409,
      )
      await reserveCheck(date, await lines(b.id), b.id)
      await update('booking', b.id, { reschedule_requested_date: date, reschedule_status: 'PENDING' })
      await logEvent(b.id, 'RESCHEDULE_REQUESTED', date)
      await broadcast('Reschedule requested', b.reference_no + ' • ' + date, 'RESCHEDULE', true)
      return { message: 'Reschedule request sent' }
    }),
  validatePromo: async ({ p }) => ({ valid: true, ...(await offer(p.code)) }),
})
const revisions = controller('revisions/revisions', {
  create: ({ body, user }) =>
    transaction(async () => {
      const b = await owned(id.parse(body.bookingId), user, 'customer', true)
      check(delivered(b.status) && b.released_at, 'Delivery verification is required.')
      check(
        (await count('select count(*) from revision where booking_id=$1', [b.id])) < cfg.MAX_REVISIONS,
        'Revision limit reached.',
        409,
      )
      const revision = await insert('revision', {
        booking_id: b.id,
        description: z.string().trim().min(1).max(2000).parse(body.notes),
        status: 'OPEN',
        requested_at: now(),
      })
      for (const row of await query<{ id: string }>(
        'select distinct assigned_to_id id from checklist_item where booking_id=$1 and assigned_to_id is not null',
        [b.id],
      ))
        await notify(row.id, 'New revision', b.reference_no, 'REVISION')
      return revision
    }),
  getByBooking: async ({ user, q }) => {
    const b =
      (await find('booking', 'where id::text=$1 or reference_no=$1', [q.bookingId])) ??
      fail('Unknown booking', 404)
    await owned(b.id, user)
    return list('revision', 'where booking_id=$1 order by requested_at', [b.id])
  },
  update: ({ body, p }) =>
    transaction(async () => {
      const old = await byId('revision', p.id, true),
        status = z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'RESOLVED']).parse(body.status)
      if (status === 'RESOLVED' && old.status !== status) {
        const b = await byId('booking', old.booking_id)
        await notify(b.customer_id, 'Revision resolved', b.reference_no, 'REVISION')
        await email(
          b.customer_email,
          'Revision resolved',
          'Your revision for ' + b.reference_no + ' has been resolved.',
        )
      }
      return update('revision', p.id, {
        status,
        completed_at: ['RESOLVED', 'DONE'].includes(status) ? now() : null,
      })
    }),
  delete: ({ p }) => remove('revision', p.id),
})
export default [bookings, revisions]
