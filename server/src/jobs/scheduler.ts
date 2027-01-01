import { DateTime } from 'luxon'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { transaction, byId, list, update, first, query, lock, check, today, type Row } from '../db'
import { cfg, get, root } from '../config/env'
import { open } from '../security'
import { email, sms } from './events'
import { cancel, entitlement } from '../modules/booking/core'
import { document } from '../integrations/documents'
import { calendar, share } from '../integrations/google'
import { completeRelease } from '../modules/delivery'
import { controller } from '../http/controller'
export async function expire() {
  return transaction(async () => {
    const pending = await list(
      'booking',
      "where status='PENDING_CONFIRMATION' and contract_signed_at is null and contract_deadline<now() order by id for update skip locked",
    )
    for (const b of pending) await cancel(b, 'CANCELLED', 'Agreement signing window expired')
    return pending.length
  })
}
export async function remind(manual = false) {
  return transaction(async () => {
    await lock('reminders')
    const all = await list(
      'booking',
      "where status in ('CONFIRMED','PENDING_CONFIRMATION','IN_PROGRESS','READY') and event_date>=$1 order by event_date for update",
      [today()],
    )
    let sent = 0
    for (const b of all) {
      const remaining = DateTime.fromISO(b.event_date).diff(DateTime.fromISO(today()), 'days').days
      if (!manual && !((remaining === 7 && !b.reminder7_sent) || (remaining === 1 && !b.reminder1_sent)))
        continue
      const message =
        b.event_name +
        ' • ' +
        b.event_date +
        ' • ' +
        b.reference_no +
        ' — ' +
        [b.venue_name, b.city].filter(Boolean).join(', ')
      await email(b.customer_email, 'Your upcoming shoot', message)
      await sms(b.customer_phone, message)
      if (!manual)
        await update('booking', b.id, remaining === 7 ? { reminder7_sent: true } : { reminder1_sent: true })
      sent++
    }
    return { sent, message: sent + ' reminder(s) queued.' }
  })
}
export const reminders = controller('availability/reminders', { runReminders: () => remind(true) })
const mail = z.object({
  to: z.email(),
  subject: z.string(),
  message: z.string(),
  doc: z.object({ kind: z.string(), id: z.string() }).optional(),
})
async function execute(job: Row<'outbox'>) {
  const data = JSON.parse(open(z.object({ cipher: z.string() }).parse(job.payload).cipher)) as Record<
    string,
    string
  >
  if (job.kind === 'calendar' || job.kind === 'calendar-delete') return calendar(data.id, data.event)
  if (job.kind === 'release')
    return transaction(async () => {
      const b = await byId('booking', data.id, true)
      if (!entitlement(b) || b.delivery_drive_link !== data.link) return
      const address = b.customer_email || (await byId('users', b.customer_id)).email
      await share(data.link, address, 'reader', b.id)
      await completeRelease(b, data.link)
    })
  if (job.kind === 'mail') {
    const { to, subject, message, doc } = mail.parse(data)
    const port = Number(get('SMTP_PORT') || 587)
    const transport = nodemailer.createTransport({
      host: get('SMTP_HOST'),
      port,
      secure: port === 465,
      requireTLS: true,
      connectionTimeout: 12000,
      socketTimeout: 20000,
      auth: { user: get('MAIL_USERNAME'), pass: get('MAIL_PASSWORD') },
    })
    const safe = message
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('\n', '<br>')
    await transport.sendMail({
      from: get('MAIL_USERNAME'),
      to,
      subject,
      messageId: '<' + job.id + '@shutterpact>',
      text: message,
      html:
        '<div style="font:16px Arial;color:#191823;background:#fff;padding:24px;border-top:3px solid #7024ce"><img src="cid:logo@shutterpact" width="194" alt="ShutterPact"><p>' +
        safe +
        '</p></div>',
      attachments: [
        { filename: 'ShutterPact.png', path: root + '/resources/brand/logo.png', cid: 'logo@shutterpact' },
        ...(doc ? [{ filename: doc.kind + '.pdf', content: await document(doc.kind, doc.id) }] : []),
      ],
    })
    return
  }
  const phone = data.to.replace(/\D/g, '').slice(-10)
  const whats = job.kind === 'whatsapp'
  const path = whats
    ? 'whatsapp-session?phone_number_id=' +
      encodeURIComponent(get('FAST2SMS_WHATSAPP_PHONE_NUMBER_ID')) +
      '&to=91' +
      phone
    : 'bulkV2'
  const res = await fetch('https://www.fast2sms.com/dev/' + path, {
    method: 'POST',
    headers: { authorization: get('FAST2SMS_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify(
      whats
        ? { type: 'text', text: { body: data.message } }
        : { route: 'q', message: data.message, numbers: phone },
    ),
    signal: AbortSignal.timeout(10000),
  })
  check(
    res.ok && ((await res.json()) as { return?: boolean }).return !== false,
    'Message provider failed',
    502,
  )
}
export async function processNext() {
  const job = await first<
    Row<'outbox'>
  >(`update outbox set status='RUNNING',due=now()+interval '2 minutes',attempts=attempts+1
 where id=(select id from outbox where status in ('QUEUED','RUNNING') and due<=now() order by due limit 1 for update skip locked) returning *`)
  if (!job) return false
  try {
    await execute(job)
    await update('outbox', job.id, { status: 'SENT', error: null, payload: {} })
  } catch {
    await update('outbox', job.id, {
      status: job.attempts >= 5 ? 'FAILED' : 'QUEUED',
      due: new Date(Date.now() + 5000 * 2 ** job.attempts),
      error: 'Delivery failed. Verify the provider and resource before retrying.',
    })
  }
  return true
}
export async function maintenance() {
  await expire()
  if (DateTime.now().setZone(cfg.BUSINESS_ZONE).hour >= cfg.REMINDER_HOUR) await remind()
  await query('delete from handoff where expires_at<now()')
  await query("delete from email_otp where expires_at<now()-interval '1 day'")
  await query("delete from outbox where status='SENT' and created_at<now()-interval '30 days'")
}
