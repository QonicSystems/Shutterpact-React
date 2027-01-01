import { afterEach, expect, test, vi } from 'vitest'
import { calendar } from '../server/src/integrations/google'
const { booking, update } = vi.hoisted(() => ({
  booking: vi.fn(),
  update: vi.fn(),
}))
vi.mock('../server/src/config/env', () => ({
  get: (key: string) => (key === 'GOOGLE_CALENDAR_ID' ? 'studio@example.invalid' : 'calendar.json'),
  ready: () => true,
}))
vi.mock('../server/src/db', () => ({
  transaction: (fn: () => Promise<void>) => fn(),
  byId: booking,
  update,
  check: (ok: boolean, msg: string) => {
    if (!ok) throw Error(msg)
  },
}))
vi.mock('../server/src/integrations/google-api', () => ({
  driveFiles: 'https://www.googleapis.com/drive/v3/files',
  googleToken: async () => 'test',
}))
const event = {
  id: 'aa-bb',
  status: 'CONFIRMED',
  event_date: '2028-02-29',
  reference_no: 'SP',
  event_name: 'Test',
}
const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/studio%40example.invalid/events'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
test('a retried insert synchronizes the latest all-day date before recording success', async () => {
  booking.mockResolvedValue(event)
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(new Response())
  vi.stubGlobal('fetch', send)
  await calendar(event.id)
  expect(send.mock.calls[0][0]).toBe(endpoint)
  expect(send.mock.calls[0][1].method).toBe('POST')
  expect(send.mock.calls[1][0]).toBe(endpoint + '/aabb')
  expect(send.mock.calls[1][1].method).toBe('PATCH')
  expect(JSON.parse(send.mock.calls[1][1].body)).toMatchObject({
    start: { date: '2028-02-29' },
    end: { date: '2028-03-01' },
  })
  expect(update).toHaveBeenCalledWith('booking', event.id, { google_cal_event_id: 'aabb' })
})
test('a failed update stays retryable', async () => {
  booking.mockResolvedValue({ ...event, google_cal_event_id: 'aabb' })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 409 })))
  await expect(calendar(event.id)).rejects.toThrow('Calendar sync failed')
  expect(update).not.toHaveBeenCalled()
})
test('removing an already deleted event is safe', async () => {
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 410 }))
  vi.stubGlobal('fetch', send)
  await calendar(event.id, 'aabb')
  expect(send).toHaveBeenCalledWith(endpoint + '/aabb', expect.objectContaining({ method: 'DELETE' }))
})
