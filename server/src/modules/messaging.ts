import { z } from 'zod'
import type { FastifyReply } from 'fastify'
import { controller, type Ctx } from '../http/controller'
import { pool, list, query, find, check, insert, transaction, byId, type Row, type Fields } from '../db'
import { notify, admins, emit, email, sms, queue } from '../jobs/events'
import { owned } from './booking/core'
import { closed } from '../../../shared/contracts'
const clients = new Map<string, Set<FastifyReply>>()
// Separate the public invalidation signal from all user-specific event payloads.
const catalogClients = new Set<FastifyReply>()
function catalogChanged() {
  for (const res of catalogClients) {
    if (!res.raw.destroyed) res.raw.write('event: CATALOG\ndata: {}\n\n')
  }
}
const typing = new Map<string, { until: number; name: string }>()
export async function listen() {
  let current: import('pg').PoolClient | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let closing = false
  const reconnect = () => {
    if (!closing && !retry)
      retry = setTimeout(() => {
        retry = undefined
        void connect().catch(reconnect)
      }, 3000)
  }
  async function connect() {
    const conn = await pool.connect()
    if (closing) {
      conn.release(true)
      return
    }
    current = conn
    function disconnect() {
      if (current !== conn) return
      current = undefined
      conn.release(true)
      reconnect()
    }
    conn.once('error', disconnect)
    conn.on('notification', (msg) => {
      if (msg.channel === 'studio_catalog') return catalogChanged()
      if (msg.channel !== 'studio_events' || !msg.payload) return
      let payload: { userId: string; event: string; data: Fields }
      try {
        payload = JSON.parse(msg.payload)
      } catch {
        return
      }
      if (!payload?.data || !['NOTIFICATION', 'TYPING', 'BOOKING_MESSAGE'].includes(payload.event)) return
      const { userId, event, data } = payload
      if (event === 'TYPING')
        typing.set(userId + data.bookingId, { name: String(data.name), until: Date.now() + 5000 })
      if (event === 'BOOKING_MESSAGE') typing.delete(userId + data.bookingId)
      for (const res of clients.get(userId) || [])
        if (!res.raw.destroyed)
          res.raw.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
    })
    try {
      await conn.query('listen studio_events')
      await conn.query('listen studio_catalog')
      catalogChanged()
    } catch {
      disconnect()
    }
  }
  await connect()
  const timer = setInterval(() => {
    for (const [k, v] of typing) if (v.until < Date.now()) typing.delete(k)
  }, 5000)
  return async () => {
    closing = true
    clearTimeout(retry)
    clearInterval(timer)
    for (const group of clients.values()) for (const res of group) res.raw.end()
    for (const res of catalogClients) res.raw.end()
    const conn = current
    current = undefined
    conn?.release(true)
  }
}
function stream({ user, res }: Ctx) {
  const group = clients.get(user.id) || new Set<FastifyReply>()
  clients.set(user.id, group)
  openStream(res, group, () => clients.delete(user.id))
}
function openStream(res: FastifyReply, group: Set<FastifyReply>, empty?: () => void) {
  group.add(res)
  res.hijack()
  res.raw.writeHead(200, {
    ...(res.getHeaders() as import('node:http').OutgoingHttpHeaders),
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  })
  res.raw.write('event: INIT\ndata: {"message":"Connected"}\n\n')
  const beat = setInterval(() => res.raw.write(': heartbeat\n\n'), 20000),
    timeout = setTimeout(() => res.raw.end(), 600000)
  res.raw.once('close', () => {
    clearInterval(beat)
    clearTimeout(timeout)
    group.delete(res)
    if (!group.size) empty?.()
  })
}
function view(m: Row<'booking_message'>, viewer: string) {
  return {
    id: m.id,
    bookingId: m.booking_id,
    senderName: m.sender_name,
    senderRole: m.sender_role,
    fromTeam: m.sender_role !== 'CUSTOMER',
    mine: viewer === m.sender_email,
    body: m.body,
    createdAt: Date.parse(m.created_at),
  }
}
export async function thread({ p, user }: Ctx) {
  await owned(p.id, user)
  return (await list('booking_message', 'where booking_id=$1 order by created_at', [p.id])).map((m) =>
    view(m, user.email),
  )
}
export async function typingStatus({ p, user }: Ctx) {
  await owned(p.id, user)
  const t = typing.get(user.id + p.id)
  return t && t.until > Date.now()
    ? { typing: true, name: t.name, label: t.name + ' is typing…' }
    : { typing: false }
}
export async function message({ p, user, body }: Ctx, isTyping = false) {
  const b = await owned(p.id, user)
  check(!closed(b.status) && b.status !== 'DRAFT', 'Conversation is read-only', 409)
  const recipients = user.id === b.customer_id ? await admins() : [await byId('users', b.customer_id)]
  if (isTyping) {
    for (const r of recipients) await emit(r.id, 'TYPING', { bookingId: p.id, name: user.name })
    return { ok: true }
  }
  const text = z.string().trim().min(1).max(2000).parse(body.message)
  return transaction(async () => {
    const m = await insert('booking_message', {
      booking_id: p.id,
      sender_email: user.email,
      sender_name: user.name,
      sender_role: user.role,
      body: text,
    })
    for (const r of recipients) {
      await emit(r.id, 'BOOKING_MESSAGE', { ...view(m, r.email), body: text.slice(0, 1100) })
      await notify(r.id, 'New message on ' + b.reference_no, text.slice(0, 140), 'MESSAGE')
      if (r.id === b.customer_id) await email(r.email, 'New reply on ' + b.reference_no, text.slice(0, 140))
    }
    return view(m, user.email)
  })
}
export default [
  controller('messaging/catalog', { changes: ({ res }) => openStream(res, catalogClients) }),
  controller('messaging/notifications', {
    stream,
    getMyNotifications: ({ user }) =>
      list('notification', "where user_id=$1 and channel='IN_APP' order by sent_at desc", [user.id]),
    deleteMyNotification: async ({ p, user }) => {
      await query('delete from notification where id=$1 and user_id=$2', [p.id, user.id])
    },
    clearMyNotifications: async ({ user }) => {
      await query("delete from notification where user_id=$1 and channel='IN_APP'", [user.id])
    },
    send: async ({ body }) => {
      const channel = z.enum(['EMAIL', 'SMS', 'WHATSAPP', 'IN_APP']).default('IN_APP').parse(body.channel),
        to = z.string().min(1).parse(body.recipient),
        text = z.string().min(1).max(2000).parse(body.message)
      if (channel === 'EMAIL') await email(to, 'Notification', text)
      else if (channel === 'SMS') await sms(to, text)
      else if (channel === 'WHATSAPP') await queue('whatsapp', { to, message: text })
      else {
        const u = await find('users', 'where lower(email)=lower($1)', [to])
        check(u, 'Unknown recipient', 404)
        await notify(u.id, 'Notification', text)
      }
      return { status: 'sent', channel, recipient: to }
    },
  }),
]
