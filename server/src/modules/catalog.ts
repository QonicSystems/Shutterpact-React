import { z } from 'zod'
import { DateTime } from 'luxon'
import { controller, type Ctx } from '../http/controller'
import { id, service, delivered } from '../../../shared/contracts'
import { check, fail, list, byId, update, insert, first, fields, today, transaction, query } from '../db'
import { and, eq, asc } from 'drizzle-orm'
import { orm } from '../db'
import { services } from '../db/schema'
import { availability, releaseWaitlist, day, monthRange } from './availability'
import { remove } from '../db'
async function save({ body, p }: Ctx) {
  const x = service.parse(body),
    slug = x.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  check(slug, 'Enter a valid name.', 400)
  const data = {
    ...fields(x, Object.keys(x)),
    slug,
    daily_capacity: (x.dailyCapacity ?? 0) > 0 ? x.dailyCapacity : null,
  }
  return transaction(async () => {
    if (!p.id) return insert('services', { ...data, active: true })
    const saved = await update('services', p.id, data)
    await releaseWaitlist(today(), undefined, p.id)
    return saved
  })
}
export default [
  controller('catalog/services', {
    activeServices: () =>
      orm
        .select()
        .from(services)
        .where(eq(services.active, true))
        .orderBy(asc(services.category), asc(services.name)),
    service: async ({ p }) =>
      (
        await orm
          .select()
          .from(services)
          .where(and(eq(services.slug, p.slug), eq(services.active, true)))
      )[0] ?? fail('Service unavailable', 404),
    rating: async ({ p }) =>
      first(
        "select coalesce(round(avg(rating),1),0)::float average,count(*)::int count from testimonial where status='APPROVED' and service_taken=(select name from services where slug=$1)",
        [p.slug],
      ),
    availability: async ({ p, q }) => (await availability(day.parse(q.date), q.date, p.id))[0],
    monthAvailability: async ({ p, q }) => {
      const days = await availability(...monthRange(q.month), p.id)
      return { serviceId: p.id, month: q.month, dailyCapacity: days[0].dailyCapacity, days }
    },
    nextAvailable: async ({ p, q }) => {
      const from = day.parse(q.from || today()),
        start = from < today() ? today() : from
      const dates = await availability(
        start,
        DateTime.fromISO(start).plus({ days: 180 }).toISODate()!,
        p.id,
      )
      return {
        dates: dates
          .filter((d) => d.available)
          .slice(0, Math.max(1, Math.min(10, Number(q.limit) || 3)))
          .map((d) => d.date),
      }
    },
    create: save,
    update: save,
    delete: ({ p }) => update('services', p.id, { active: false }),
  }),
  controller('portfolio/portfolio', {
    list: () => list('portfolio_project', 'order by display_order,title'),
  }),
  controller('reviews/testimonials', {
    list: ({ q }) =>
      query(
        "select id,client_name,client_photo_url,service_taken,rating,location,message,service_category from testimonial where status='APPROVED' and ($1::text is null or service_category=upper($1)) order by display_order,created_at",
        [q.category || null],
      ),
    submit: async ({ user, body }) => {
      const b = await byId('booking', id.parse(body.bookingId))
      check(b.customer_id === user.id && delivered(b.status))
      const line = await first(
        'select name,category from services join booking_service on services.id=booking_service.service_id where booking_id=$1 limit 1',
        [b.id],
      )
      await insert('testimonial', {
        booking_id: b.id,
        rating: z.coerce.number().int().min(1).max(5).parse(body.rating),
        message: z.string().trim().min(1).max(2000).parse(body.message),
        client_name: user.name,
        location: b.city,
        service_taken: line?.name || b.event_name,
        service_category: line?.category || b.event_type,
        status: 'PENDING',
      })
      return { status: 'PENDING' }
    },
  }),
  controller('reviews/moderation', {
    all: () => list('testimonial', 'order by created_at desc'),
    approve: ({ p }) => update('testimonial', p.id, { status: 'APPROVED' }),
    reject: ({ p }) => update('testimonial', p.id, { status: 'REJECTED' }),
    delete: ({ p }) => remove('testimonial', p.id),
  }),
  controller('operations/visits', {
    track: async ({ body }) => {
      await insert('page_visit', {
        path: String(body.path || '/')
          .split('?')[0]
          .slice(0, 300),
        visitor_id: String(body.visitorId || '').slice(0, 100),
      })
      return { ok: true }
    },
  }),
  controller('operations/health', {
    health: async () => {
      await query('select 1')
      return { status: 'UP' }
    },
    info: () => ({ name: 'ShutterPact' }),
    metrics: async () => ({
      uptime: process.uptime(),
      jobs: await query('select status,count(*) from outbox group by status'),
    }),
  }),
]
