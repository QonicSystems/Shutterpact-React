import { DateTime } from 'luxon'
import { z } from 'zod'
import { controller, type Ctx } from '../http/controller'
import {
  byId,
  check,
  find,
  insert,
  list,
  lock,
  query,
  today,
  transaction,
  update,
  remove,
  now,
} from '../db'
import { email as address, id } from '../../../shared/contracts'
import { email } from '../jobs/events'
import { cfg } from '../config/env'
export const day = z.iso.date()
export function monthRange(month: string) {
  const start = DateTime.fromISO(day.parse(month + '-01'))
  return [start.toISODate()!, start.endOf('month').toISODate()!] as const
}
type Day = { date: string; capacity: number; booked: number; service_booked: number }
export async function availability(start: string, end: string, serviceId?: string, exclude?: string) {
  const service = serviceId ? await byId('services', serviceId) : null
  const cap = service?.daily_capacity || null
  const days = await query<Day>(
    `with dates as (select generate_series($1::date::timestamp,$2::date::timestamp,interval '1 day')::date d),
 active as (select id,event_date from booking where event_date between $1 and $2 and status not in ('CANCELLED','REJECTED','DRAFT') and id is distinct from $4::uuid)
 select d as date,coalesce((select max(capacity) from calendar_slot where status='OPEN' and d between start_date and end_date),0) capacity,
 (select count(*)::int from active where event_date=d) booked,
 (select coalesce(sum(quantity),0)::int from booking_service line join active a on a.id=line.booking_id where a.event_date=d and line.service_id=$3) service_booked
 from dates order by d`,
    [start, end, serviceId, exclude],
  )
  return days.map((d) => {
    const globalRemaining = Math.max(0, d.capacity - d.booked),
      serviceRemaining = cap ? Math.max(0, cap - d.service_booked) : null
    const remaining = Math.min(globalRemaining, serviceRemaining ?? Infinity)
    return {
      ...d,
      serviceId,
      serviceName: service?.name,
      dailyCapacity: cap,
      dateOpen: d.capacity > 0,
      open: d.capacity > 0,
      serviceRemaining,
      globalRemaining,
      remaining,
      available: remaining > 0,
    }
  })
}
export async function reserveCheck(
  date: string,
  lines: { service_id: string; quantity: number }[],
  exclude?: string,
) {
  check(date >= today(), 'Choose today or a later date.', 400)
  await lock('slot:' + date)
  await query(
    'select id from calendar_slot where $1 between start_date and end_date order by id for share',
    [date],
  )
  const [global] = await availability(date, date, undefined, exclude)
  check(global.available, 'This date is closed or full.', 409)
  for (const key of [...new Set(lines.map((l) => l.service_id))].sort()) {
    const row = await byId('services', key, true)
    check(row.active || exclude, 'Service unavailable', 409)
    const [info] = await availability(date, date, key, exclude)
    const qty = lines.filter((l) => l.service_id === key).reduce((n, l) => n + l.quantity, 0)
    check(
      info.serviceRemaining === null || info.serviceRemaining >= qty,
      row.name + ' has insufficient capacity.',
      409,
    )
  }
}
export async function releaseWaitlist(start: string, end?: string, serviceId?: string) {
  const pending = await list(
    'waitlist_entry',
    'where not notified and event_date>=$1 and ($2::date is null or event_date<=$2) and ($3::uuid is null or service_id=$3) for update',
    [start < today() ? today() : start, end, serviceId],
  )
  for (const e of pending) {
    if (e.service_id && !(await find('services', 'where id=$1 and active', [e.service_id]))) continue
    if (!(await availability(e.event_date, e.event_date, e.service_id ?? undefined))[0].available) continue
    await email(
      e.email,
      'Good news — ' + e.event_date + ' just opened up!',
      'Hello ' + (e.name || 'there') + ', book now at ' + cfg.PUBLIC_ORIGIN + '/services',
      undefined,
      'waitlist:' + e.id,
    )
    await update('waitlist_entry', e.id, { notified: true })
  }
}
const slot = z.object({
  startDate: day,
  endDate: day,
  capacity: z.coerce.number().int().positive().default(5),
  status: z.enum(['OPEN', 'BLOCKED', 'BOOKED']).default('OPEN'),
})
async function saveSlot(c: Ctx) {
  return transaction(async () => {
    const item = await byId('calendar_slot', c.p.id, true)
    const x = slot.parse({
      startDate: item.start_date,
      endDate: item.end_date,
      capacity: item.capacity,
      status: item.status,
      ...c.body,
    })
    check(x.endDate >= x.startDate, 'Invalid range', 400)
    const saved = await update('calendar_slot', item.id, {
      start_date: x.startDate,
      end_date: x.endDate,
      capacity: x.capacity,
      status: x.status,
      updated_at: now(),
    })
    if (x.status === 'OPEN') await releaseWaitlist(x.startDate, x.endDate)
    await insert('system_audit_log', {
      action: 'AVAILABILITY_UPDATED',
      entity_id: item.id,
      entity_name: 'calendar_slot',
      user_name: c.user.email,
      details: JSON.stringify(x),
    })
    return saved
  })
}
export default [
  controller('availability/calendar', {
    // The calendar preview never holds capacity. Only successful capture reserves a slot.
    block: ({ body }) => ({
      eventId: 'cal_mock_' + String(body.referenceNo || 'DRAFT'),
      date: day.parse(body.date),
      location: String(body.location || ''),
    }),
    availability: async ({ q }) =>
      Object.fromEntries(
        (await availability(...monthRange(q.month)))
          .filter((d) => d.available)
          .map((d) => [d.date, d.remaining]),
      ),
    heatmap: ({ q }) => availability(...monthRange(q.month)),
    getSlots: () => list('calendar_slot', 'order by start_date,end_date'),
    createSlot: ({ body }) =>
      transaction(async () => {
        const x = slot.parse(body),
          end = x.endDate < x.startDate ? x.startDate : x.endDate
        await lock('calendar')
        const added = await query(
          `insert into calendar_slot(start_date,end_date,capacity,status)
    select d,d,$3,'OPEN' from generate_series($1::date::timestamp,$2::date::timestamp,interval '1 day') d where not exists(select from calendar_slot where start_date=d and end_date=d) returning *`,
          [x.startDate, end, x.capacity],
        )
        check(added.length, 'These dates already exist.', 409)
        await releaseWaitlist(x.startDate, end)
        return { ...added[0], created: added.length }
      }),
    updateSlotStatus: saveSlot,
    updateSlotDetails: saveSlot,
    deleteSlot: ({ p }) => remove('calendar_slot', p.id),
  }),
  controller('availability/waitlist', {
    join: async ({ body }) =>
      transaction(async () => {
        const date = day.parse(body.date),
          mail = address.parse(body.email)
        check(date >= today(), 'Date has passed', 400)
        if (body.serviceId) await byId('services', id.parse(body.serviceId))
        await lock('wait:' + date + mail)
        if (
          await find('waitlist_entry', 'where event_date=$1 and lower(email)=$2 and not notified', [
            date,
            mail,
          ])
        )
          return { status: 'already', message: 'You are already on the waitlist.' }
        await insert('waitlist_entry', {
          event_date: date,
          email: mail,
          service_id: body.serviceId || null,
          name: body.name,
        })
        return { status: 'joined', message: 'We will email you if ' + date + ' opens up.' }
      }),
  }),
]
