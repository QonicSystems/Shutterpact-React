import { insert, query, list, type Fields, type User } from '../db'
import { seal } from '../security'
import { ready } from '../config/env'
export async function queue(kind: string, data: Fields, dedup?: string) {
  await query('insert into outbox(kind,payload,dedup) values($1,$2,$3) on conflict(dedup) do nothing', [
    kind,
    { cipher: seal(JSON.stringify(data)) },
    dedup,
  ])
}
export function email(
  to: string | null | undefined,
  subject: string,
  message: string,
  doc?: { kind: string; id: string },
  dedup?: string,
) {
  if (!to || to.endsWith('.invalid') || !ready('MAIL_USERNAME', 'MAIL_PASSWORD')) return
  return queue('mail', { to, subject, message, doc }, dedup)
}
export function sms(to: string | null | undefined, message: string) {
  if (to && ready('FAST2SMS_API_KEY')) return queue('sms', { to, message })
}
export async function emit(userId: string, event: string, data: Fields) {
  await query("select pg_notify('studio_events',$1)", [JSON.stringify({ userId, event, data })])
}
export async function notify(userId: string, title: string, body: string, type = 'BOOKING') {
  const row = await insert('notification', {
    user_id: userId,
    type,
    title,
    body,
    channel: 'IN_APP',
    read: false,
  })
  await emit(userId, 'NOTIFICATION', { id: row.id, title, body: body.slice(0, 1200), sentAt: row.sent_at })
}
export const admins = () => list('users', "where active and role in ('ADMIN','SUPER_ADMIN')")
export async function broadcast(title: string, body: string, type = 'BOOKING', mail = false) {
  for (const user of await admins()) {
    await notify(user.id, title, body, type)
    if (mail) await email(user.email, title, body)
  }
}
export async function inform(
  user: Pick<User, 'id' | 'email' | 'phone'>,
  title: string,
  text: string,
  sendSms = false,
) {
  await notify(user.id, title, text)
  await email(user.email, title, text)
  if (sendSms) await sms(user.phone, text)
}
export const logEvent = (bookingId: string, status: string, note: string) =>
  insert('booking_event_log', { booking_id: bookingId, status, note })
