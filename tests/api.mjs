import assert from 'node:assert/strict'

import pg from 'pg'
import { URI } from 'otpauth'
import { hash } from 'bcryptjs'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
const base = process.env.API_ORIGIN
if (
  process.env.NODE_ENV !== 'test' ||
  !process.env.DATABASE_URL?.endsWith('/studio_suite') ||
  !base.startsWith('http://127.0.0.1:')
)
  throw Error('Run with npm run test:integration')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
const require = createRequire(import.meta.url)
const { queue } = require('../server/src/jobs/events.ts')
const { expire, processNext } = require('../server/src/jobs/scheduler.ts')
const { pool } = require('../server/src/db/index.ts')
async function request(path, token = '', body, method = body ? 'POST' : 'GET', expected = 200) {
  const response = await fetch(base + '/api/' + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    redirect: 'manual',
  })
  const text = await response.text()
  if (response.status !== expected) {
    throw Error(path + ' returned ' + response.status + ', expected ' + expected)
  }
  if (expected === 302) return response.headers.get('location')
  if (!text || (!text.startsWith('{') && !text.startsWith('['))) return text
  return JSON.parse(text)
}
try {
  const reg = (i) =>
    request('auth/register', '', {
      name: 'Test ' + i,
      email: i + randomUUID() + '@example.invalid',
      password: randomUUID(),
      mobile: true,
    })
  const a = await reg('admin'),
    u = await reg('customer'),
    other = await reg('other'),
    employee = await reg('crew')
  await client.query("update users set role='SUPER_ADMIN' where id=$1", [a.id])
  await client.query("update users set role='EMPLOYEE' where id=$1", [employee.id])
  const t = u.accessToken,
    h = a.accessToken,
    e = employee.accessToken
  assert.equal((await request('auth/me', h)).role, 'SUPER_ADMIN')
  const services = await request('services')
  const date = '2035-10-12'
  await client.query("update promo_code set expires_at=now()+interval '1 day' where code='WELCOME10'")
  await request('calendar/slots', h, {
    startDate: '2035-10-01',
    endDate: '2035-10-31',
    capacity: 5,
    status: 'OPEN',
  })
  const item = services[0]
  const calendar = await request('calendar/availability?month=2035-10')
  assert.equal(Object.keys(calendar).length, 31)
  const b = await request('bookings', t, {
    customerName: u.name,
    customerEmail: u.email,
    customerPhone: '8000000000',
    venueAddress: 'Delhi',
    city: 'Delhi',
    eventName: 'Event',
    eventType: 'Wedding',
    eventDate: date,
    services: [{ serviceId: item.id, quantity: 1 }],
    promoCode: 'WELCOME10',
  })
  assert.equal(b.status, 'DRAFT')
  assert.ok(b.totalAmount > 0 && b.totalAmount < item.price * 1.18)
  await request('bookings/' + b.id, other.accessToken, undefined, 'GET', 403)
  const pay = async (purpose) => {
    const init = await request('payments/paytm/initiate', t, { bookingId: b.id, purpose })
    const orderId = new URL(init.redirect, base).searchParams.get('orderId')
    const send = () =>
      request('payments/paytm/simulate-complete', '', { orderId, outcome: 'SUCCESS' }, 'POST', 302)
    for (let i = 0; i < 2; i++) assert.match(await send(), /paid=1/)
  }
  await pay('ADVANCE')
  const path = 'bookings/' + b.id
  const b2 = await request(path, t)
  assert.equal(b2.status, 'PENDING_CONFIRMATION')
  assert.equal(b2.advancePaid, b.advanceDue)
  await request('admin/' + path + '/confirm', h, {}, 'POST', 409)
  await request(path + '/contract/sign', t, {
    signerName: 'Demo',
    signature:
      'data:image/png;base64,' +
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  })
  await request('admin/' + path + '/confirm', h, {})
  for (const doc of ['contract.pdf', 'invoice', 'calendar.ics'])
    assert.ok((await request(path + '/' + doc, t)).length > 150, doc)
  await request(path + '/reschedule-request', t, { newDate: '2035-10-13' })
  await request('admin/' + path + '/reschedule/reject', h, {})
  await request(path + '/reschedule-request', t, { newDate: '2035-10-14' })
  await request('admin/' + path + '/reschedule/approve', h, {})
  assert.equal((await request(path, t)).eventDate, '2035-10-14')
  await request(path + '/messages', t, { message: 'Hi' })
  await request(path + '/messages', h, { message: 'Hi again' })
  const checklist = await request(path + '/checklist', t)
  assert.equal(checklist.length, 12)
  for (const i of checklist.filter((x) => !x.completed)) {
    await request('admin/' + path + '/checklist/' + i.id + '/assign', h, { employeeId: employee.id })
    await request('checklist/' + i.id, e, { note: 'Done' }, 'PATCH')
  }
  await request('drive/upload-link', h, {
    bookingId: b.id,
    link: 'https://drive.google.com/drive/folders/example',
  })
  assert.equal((await request(path, t)).deliveryDriveLink, null)
  await pay('BALANCE')
  const payment = (await request('payments/my-payments', t))[0]
  await request('payments/' + payment.id + '/confirm', t, {}, 'POST', 403)
  await request('payments/' + payment.id + '/confirm', h, {})
  assert.ok((await request(path, t)).deliveryDriveLink)
  const rev = await request('revisions', t, { bookingId: b.id, notes: 'Fix' })
  await request('revisions/' + rev.id, h, { status: 'RESOLVED' }, 'PATCH')
  await request('testimonials', t, { bookingId: b.id, message: 'Great', rating: 5 })
  for (const p of [
    'admin/analytics',
    'admin/bookings/page',
    'admin/bookings/export',
    'admin/users',
    'employees',
    'admin/system-audit-logs',
    'admin/positions',
    'admin/staff',
    'admin/integrations',
    'admin/payments',
    'employees/me/tasks',
    'admin/completed-tasks',
    'calendar/slots',
    'calendar/heatmap?month=2027-12',
    'admin/analytics',
    'admin/reschedule-requests',
    'admin/milestone-templates',
    'admin/testimonials',
    'careers/applications',
    'notifications/my',
  ])
    await request(p, h)
  assert.equal((await request(path + '/messages', t)).length, 2)
  assert.equal((await request('admin/reconciliation', h)).length, 0)
  await request('admin/bookings', t, undefined, 'GET', 403)
  await request('admin/data-console/tables', h, undefined, 'GET', 403)
  const access = await request('admin/data-console/unlock', h, {
    password: process.env.DATA_CONSOLE_PASSWORD,
  })
  const table = await fetch(base + '/api/admin/data-console/tables/booking', {
    headers: { authorization: 'Bearer ' + h, 'X-Console-Token': access.ticket },
  })
  assert.equal(table.status, 200)
  assert.equal((await table.json()).rows[0].contract_signature, '••••••')
  const newSession = await request('auth/mobile/refresh', '', { refreshToken: other.refreshToken })
  assert.ok(newSession.accessToken && newSession.refreshToken !== other.refreshToken)
  await request('auth/mobile/refresh', '', { refreshToken: other.refreshToken }, 'POST', 401)
  await request('auth/me', newSession.accessToken, undefined, 'GET', 401)
  const fixture = {
    customerName: u.name,
    customerEmail: u.email,
    customerPhone: '8000000000',
    venueAddress: 'Delhi',
    city: 'Delhi',
    eventName: 'Single slot',
    eventType: 'Portrait',
    eventDate: '2035-11-01',
    services: [{ serviceId: item.id, quantity: 1 }],
  }
  await request('calendar/slots', h, {
    startDate: fixture.eventDate,
    endDate: fixture.eventDate,
    capacity: 1,
  })
  const pending = await Promise.all([1, 2].map(() => request('bookings', t, fixture)))
  const orders = await Promise.all(
    pending.map((b) => request('payments/paytm/initiate', t, { bookingId: b.id, purpose: 'ADVANCE' })),
  )
  const returns = await Promise.all(
    orders.map((init) =>
      request(
        'payments/paytm/simulate-complete',
        '',
        { orderId: new URL(init.redirect, base).searchParams.get('orderId'), outcome: 'SUCCESS' },
        'POST',
        302,
      ),
    ),
  )
  assert.equal(returns.filter((s) => s.includes('paid=1')).length, 1)
  assert.equal(returns.filter((s) => s.includes('review')).length, 1)
  assert.equal((await request('admin/reconciliation', h)).length, 1)
  const current = pending[returns.findIndex((s) => s.includes('paid=1'))]
  await request('waitlist', '', { email: u.email, date: fixture.eventDate, serviceId: item.id })
  await client.query("update booking set contract_deadline=now()-interval '2 minutes' where id=$1", [
    current.id,
  ])
  assert.equal(await expire(), 1)
  assert.equal(await expire(), 0)
  assert.equal((await request('bookings/' + current.id, t)).status, 'CANCELLED')
  // Exercise the encrypted worker queue without contacting an external provider.
  const dedup = randomUUID()
  await queue('calendar', { id: current.id }, dedup)
  await queue('calendar', { id: current.id }, dedup)
  assert.equal(await processNext(), true)
  const jobs = await client.query('select status,attempts,payload from outbox where dedup=$1', [dedup])
  assert.deepEqual(jobs.rows, [{ status: 'SENT', attempts: 1, payload: {} }])

  assert.equal((await request('calendar/availability?month=2035-11'))[fixture.eventDate], 1)
  const otp = String(100000 + Math.floor(Math.random() * 900000))
  await client.query(
    "insert into email_otp(email,code_hash,expires_at) values ($1,$2,now()+interval '1 minute')",
    [u.email, await hash(otp, 10)],
  )
  await request('auth/otp/verify', '', { email: u.email, code: '000000' }, 'POST', 400)
  assert.ok((await request('auth/otp/verify', '', { email: u.email, code: otp })).accessToken)
  await request('auth/otp/verify', '', { email: u.email, code: otp }, 'POST', 400)
  const setup = await request('auth/2fa/setup', t, {}),
    codes = await request('auth/2fa/enable', t, { code: URI.parse(setup.otpauthUri).generate() })
  assert.equal(codes.backupCodes.length, 10)
  await request('auth/2fa/disable', t, { code: codes.backupCodes[0] })
  assert.equal((await request('auth/2fa/status', t)).enabled, false)
  const position = await request('admin/positions', h, {
    title: 'Test photographer',
    type: 'Full time',
    location: 'Mumbai',
    role: 'EMPLOYEE',
    description: '<p>Apply</p><script>alert(1)</script>',
  })
  assert.equal(position.description, '<p>Apply</p>')
  const submission = {
    applicantName: 'Applicant',
    email: randomUUID() + '@example.invalid',
    position: position.title,
    phone: '9000000000',
  }
  const app = await request('careers/apply', '', submission)
  assert.equal((await request('careers/apply', '', submission)).id, app.id)
  const hire = () =>
    request('admin/applications/' + app.id + '/approve', h, { salary: 550000, doj: '2035-01-01' })
  assert.equal((await hire()).status, 'HIRED')
  const emp = (await request('employees', h)).find((person) => person.email === submission.email)
  await request('employees/' + emp.id + '/fire', h, undefined, 'DELETE')
  assert.equal((await hire()).status, 'HIRED')
  await request('admin/positions/' + position.id + '/toggle', h, {}, 'PATCH')
  await request('admin/positions/' + position.id, h, undefined, 'DELETE')
  console.log(
    'Booking, race recovery, expiry, rescheduling, receipt verification, document, delivery, OTP, TOTP and hiring assertions passed',
  )
} finally {
  await client.end()
  await pool.end()
}
