import { test, expect } from 'vitest'
import {
  booking,
  register,
  service,
  isAdmin,
  isCrew,
  closed,
  delivered,
  price,
  discount,
  type Offer,
} from '../shared/contracts'
import { csv } from '../src/features/admin/Table'
import { routes } from '../server/src/http/routes'
import { shift } from '../src/features/availability/Calendar'
test('customer onboarding rejects malformed credentials and normalizes email', () => {
  const base = { email: 'STUDIO@example.org', name: ' Ada ', password: 'a useful passphrase' }
  expect(register.parse(base).email).toBe('studio@example.org')
  for (const change of [{ email: 'invalid' }, { phone: 'abc' }, { password: '1' }, { name: ' ' }])
    expect(register.safeParse({ ...base, ...change }).success).toBe(false)
})
test('booking validates dates, line quantities, identities and event data', () => {
  const line = { serviceId: crypto.randomUUID() }
  const good = {
    eventName: 'Event',
    eventType: 'Portrait',
    customerEmail: 'a@example.org',
    customerPhone: '+91 8000000000',
    customerName: 'Ada',
    city: 'Pune',
    venueAddress: 'Sample studio',
    eventDate: '2028-02-29',
    services: [line],
  }
  expect(booking.parse(good).services[0].quantity).toBe(1)
  for (const change of [
    { services: [] },
    { eventDate: '2027-02-29' },
    { services: [{ ...line, quantity: 0 }] },
    { services: [{ ...line, quantity: 1.5 }] },
    { city: ' ' },
  ])
    expect(booking.safeParse({ ...good, ...change }).success).toBe(false)
})
test('service price and category', () => {
  expect(service.safeParse({ name: 'Camera', price: -1, category: 'DRONE' }).success).toBe(false)
  expect(price(123456, 2)).toContain('1,23,456.00')
  expect(discount(260, { discountType: 'PERCENTAGE', discountValue: 10 } as Offer)).toBe(26)
  expect(discount(200, { discountType: 'FLAT', discountValue: 250 } as Offer)).toBe(200)
})
test('roles, terminal and delivery states remain distinct', () => {
  expect(['CUSTOMER', 'HR', 'DEVELOPER', 'EMPLOYEE', 'ADMIN', 'SUPER_ADMIN'].filter(isCrew)).toEqual([
    'EMPLOYEE',
    'ADMIN',
    'SUPER_ADMIN',
  ])
  expect(isAdmin('EMPLOYEE')).toBe(false)
  expect(closed('REJECTED')).toBe(true)
  expect(delivered('PAID')).toBe(false)
  expect(delivered('CLOSED')).toBe(true)
})
test('calendar rolls across year boundaries', () => {
  expect(shift('2027-12', 1)).toBe('2028-01')
  expect(shift('2028-01', -1)).toBe('2027-12')
})
test('spreadsheet exports quote cells, protect formulas and include a BOM', () => {
  const output = csv([{ id: '1', name: '=1+2', note: '"ok"' }], ['name', 'note'])
  expect(output.startsWith('\uFEFF')).toBe(true)
  expect(output).toContain("'=1+2")
  expect(output).toContain('""ok""')
})
test('every registered HTTP method and path is unique and permissioned', () => {
  const ops = Object.values(routes).flatMap((g) => Object.values(g))
  const ids = ops.map(([m, p]) => m + ' ' + p)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids.length).toBeGreaterThanOrEqual(169)
  for (const [, path, role] of ops)
    if (path.startsWith('/api/admin/')) expect(['admin', 'super']).toContain(role)
})
