import { stringify } from 'csv-stringify/sync'
import { z } from 'zod'
import { name, isCrew, states } from '../../../../shared/contracts'
import { controller, type Ctx, binary } from '../../http/controller'
import { transaction, check, insert, byId, query, remove, list, count, update, fields } from '../../db'
import { working, folder, stage } from '../delivery'
import { logEvent, notify } from '../../jobs/events'
import { summary, details, deleteBooking, approveBooking, cancel, decide } from './core'
async function search(c: Ctx, csv = false) {
  const { q } = c
  const page = Math.max(0, Number(q.page) || 0),
    size = Math.max(1, Math.min(100, Number(q.size) || 12))
  const where = `where ($1::text is null or concat_ws(' ',reference_no,customer_name,customer_email,event_name,city) ilike $1)
 and ($2::text is null or status=$2) and ($3::date is null or event_date>=$3) and ($4::date is null or event_date<=$4)`
  const params = [q.search ? '%' + q.search + '%' : null, q.status || null, q.from || null, q.to || null]
  const sort =
    new Map(
      Object.entries({
        referenceNo: 'reference_no',
        customerName: 'customer_name',
        eventName: 'event_name',
        eventDate: 'event_date',
        city: 'city',
        totalAmount: 'total_amount',
        status: 'status',
      }),
    ).get(q.sort) || 'event_date'
  if (csv) {
    const rows = await query(
      'select reference_no,customer_name,customer_email,customer_phone,event_name,event_date,city,total_amount,status from booking ' +
        where +
        ' order by event_date desc',
      params,
    )
    return binary(
      c.res,
      stringify(rows, {
        bom: true,
        header: true,
        escape_formulas: true,
        columns: [
          'reference_no',
          'customer_name',
          'customer_email',
          'customer_phone',
          'event_name',
          'event_date',
          'city',
          'total_amount',
          'status',
        ],
      }),
      'text/csv',
      'bookings.csv',
    )
  }
  const totalElements = await count('select count(*) from booking ' + where, params)
  const content = (
    await list(
      'booking',
      where + ' order by ' + sort + (q.dir === 'asc' ? ' asc' : ' desc') + ',id limit $5 offset $6',
      [...params, size, page * size],
    )
  ).map((b) => summary(b, true))
  return { content, totalElements, page, size, totalPages: Math.ceil(totalElements / size) }
}
async function task(bookingId: string, itemId: string) {
  const b = await byId('booking', bookingId, true)
  working(b)
  const i = await byId('checklist_item', itemId, true)
  check(i.booking_id === bookingId)
  return i
}
export async function conflicts(employee: string, date: string, exclude?: string) {
  return query(
    "select distinct b.id booking_id,b.reference_no,b.event_name,b.event_date,b.status from booking b join checklist_item c on b.id=c.booking_id where assigned_to_id=$1 and event_date=$2 and b.id is distinct from $3 and b.status not in ('DRAFT','REJECTED','CANCELLED')",
    [employee, date, exclude],
  )
}
const milestone = z.object({
  milestone: name,
  responsibleRole: name,
  sortOrder: z.coerce.number().int().positive().optional(),
  requiresDriveLink: z.boolean().default(false),
})
async function template({ p, body }: Ctx) {
  const data = milestone
    .extend({ active: z.boolean().default(true), sortOrder: z.coerce.number().int().positive() })
    .parse(body)
  const values = fields(data, Object.keys(data))
  return p.id ? update('milestone_template', p.id, values) : insert('milestone_template', values)
}
const editor = z
  .object({
    eventName: name,
    eventType: name,
    eventDate: z.iso.date(),
    venueName: z.string().nullish(),
    venueAddress: z.string().nullish(),
    city: name,
    totalAmount: z.coerce.number().nonnegative(),
    advancePaid: z.coerce.number().nonnegative(),
    status: z.enum(states),
    deliveryDriveLink: z.string().nullish(),
  })
  .partial()
export default [
  controller('booking/admin', {
    listAllBookings: async () =>
      (await list('booking', "where status!='DRAFT' order by created_at desc")).map((b) =>
        summary(b, true),
      ),
    listEveryBooking: async () =>
      (await list('booking', 'order by created_at desc')).map((b) => summary(b, true)),
    pageBookings: (c) => search(c),
    exportBookings: (c) => search(c, true),
    getBookingDetail: async ({ p }) => details(await byId('booking', p.id), true),
    assignTask: ({ p, body }) =>
      transaction(async () => {
        const i = await task(p.bookingId, p.itemId)
        const next = body.employeeId ? z.uuid().parse(body.employeeId) : null
        if (next) {
          const user = await byId('users', next)
          check(isCrew(user.role) && user.active, 'Invalid assignment', 400)
          if (next !== i.assigned_to_id) await notify(next, 'New assignment', i.milestone, 'TASK')
        }
        if (i.assigned_to_id && i.assigned_to_id !== next)
          await notify(i.assigned_to_id, 'Assignment removed', i.milestone, 'TASK')
        return update('checklist_item', i.id, {
          assigned_to_id: next,
          responsible_role: body.role ? name.parse(body.role) : i.responsible_role,
        })
      }),
    addBookingMilestone: ({ p, body }) =>
      transaction(async () => {
        const b = await byId('booking', p.bookingId, true)
        working(b)
        const data = milestone.parse(body)
        const sort =
          data.sortOrder ||
          1 + (await count('select max(sort_order) from checklist_item where booking_id=$1', [b.id]))
        await logEvent(b.id, 'MILESTONE_ADDED', data.milestone)
        return insert('checklist_item', {
          ...fields(data, Object.keys(data)),
          booking_id: b.id,
          sort_order: sort,
        })
      }),
    deleteBookingMilestone: ({ p }) =>
      transaction(async () => {
        const i = await task(p.bookingId, p.itemId)
        await logEvent(i.booking_id, 'MILESTONE_REMOVED', i.milestone)
        return remove('checklist_item', i.id)
      }),
    confirmBooking: ({ p }) => approveBooking(p.id),
    rejectBooking: ({ p }) =>
      transaction(async () => cancel(await byId('booking', p.id, true), 'REJECTED', 'Booking rejected')),
    createDriveFolder: ({ p, user }) =>
      transaction(async () => folder(await byId('booking', p.id, true), user, false, true)),
    deleteConversation: async ({ p }) => ({
      deleted: (await query('delete from booking_message where booking_id=$1 returning id', [p.id])).length,
    }),
    updateBooking: ({ p, body }) =>
      transaction(async () => {
        const data = editor.parse(body),
          b = await byId('booking', p.id, true)
        const next = await update('booking', p.id, fields(data, Object.keys(data)))
        if (data.deliveryDriveLink && data.deliveryDriveLink !== b.delivery_drive_link)
          await stage(next, data.deliveryDriveLink)
        else if (data.deliveryDriveLink === '')
          await update('booking', b.id, { delivery_drive_link: null, released_link: null })
        await logEvent(b.id, 'UPDATED', 'Record edited by admin')
        return summary(await byId('booking', p.id), true)
      }),
    deleteBooking: ({ p }) => transaction(() => deleteBooking(p.id, true)),
    rescheduleRequests: () =>
      query(
        "select id booking_id,reference_no,customer_name,event_name,event_date as current_event_date,reschedule_requested_date requested_date from booking where reschedule_status='PENDING' and status not in ('CANCELLED','REJECTED')",
      ),
    approveReschedule: ({ p }) => decide(p.id, true),
    rejectReschedule: ({ p }) => decide(p.id, false),
  }),
  controller('tasks/archive', {
    getCompletedTasks: () => list('completed_task', 'order by completed_at desc'),
    deleteCompletedTask: ({ p }) => remove('completed_task', p.id),
  }),
  controller('tasks/templates', {
    getAll: () => list('milestone_template', 'order by sort_order'),
    create: template,
    update: template,
    delete: ({ p }) => remove('milestone_template', p.id),
    reorder: ({ body }) =>
      transaction(async () => {
        const ids = z.array(z.uuid()).parse(body)
        check(
          new Set(ids).size === ids.length &&
            ids.length === (await count('select count(*) from milestone_template')),
          'Refresh templates before reordering.',
          409,
        )
        for (const [i, id] of ids.entries()) await update('milestone_template', id, { sort_order: i + 1 })
      }),
  }),
]
