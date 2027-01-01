import { z } from 'zod'
import { isAdmin, closed, delivered } from '../../../shared/contracts'
import {
  check,
  byId,
  list,
  insert,
  update,
  transaction,
  count,
  type User,
  type Booking,
  type Row,
  now,
} from '../db'
import { email, notify, queue, logEvent } from '../jobs/events'
import * as drive from '../integrations/google'
import { driveReady, ownerMode } from '../integrations/delivery-auth'
import { owned, entitlement, customerLink } from './booking/core'
import { controller, type Ctx } from '../http/controller'
export function working(b: Booking) {
  check(
    !closed(b.status) && !['DRAFT', 'PENDING_CONFIRMATION'].includes(b.status),
    'Booking is not open for work.',
    409,
  )
}
export async function release(b: Booking) {
  check(entitlement(b) && b.delivery_drive_link, 'Final approval required', 409)
  const link = b.delivery_drive_link
  if (ownerMode()) check(driveReady(), 'Drive configuration is incomplete', 503)
  if (driveReady() && (ownerMode() || b.customer_email)) await queue('release', { id: b.id, link })
  else {
    check(!b.working_drive_link, 'Drive integration is unavailable', 503)
    await completeRelease(b, link)
  }
}
export async function completeRelease(b: Booking, link: string) {
  check(entitlement(b) && b.delivery_drive_link === link)
  await update('booking', b.id, { released_link: link })
  await notify(
    b.customer_id,
    'Final files available',
    b.reference_no + ' • Access your files from your dashboard.',
  )
  await email(
    b.customer_email,
    'Your final files • ' + b.reference_no,
    'Your files are available at ' + link,
  )
}
export async function stage(b: Booking, link: string) {
  working(b)
  await drive.verifyFolder(z.url().parse(link), b.id)
  const saved = await update('booking', b.id, {
    delivery_drive_link: link,
    status: delivered(b.status) ? b.status : 'READY',
  })
  await logEvent(b.id, 'DRIVE_LINK_UPDATED', 'Deliverables prepared')
  if (entitlement(saved)) await release(saved)
  else {
    await notify(
      b.customer_id,
      'Deliverables prepared',
      b.reference_no + ' • Complete the payment and await confirmation.',
    )
    await email(
      b.customer_email,
      'Deliverables prepared',
      'Review your balance and payment status at ' + customerLink(b.id),
    )
  }
  return { success: true, link }
}
export async function manual(id: string, link: string) {
  return transaction(async () => {
    const b = await byId('booking', id, true)
    const items = await list('checklist_item', 'where booking_id=$1', [id])
    check(
      items.length && items.every((i) => i.completed_at),
      'Finish all tasks before sharing a delivery.',
      409,
    )
    return stage(b, link)
  })
}
export async function finishTask(
  i: Row<'checklist_item'>,
  user: User,
  b: Booking,
  note?: string,
  link?: string,
) {
  working(b)
  check(user.id === i.assigned_to_id || isAdmin(user.role))
  check(!i.completed_at, 'Already complete', 409)
  if (isAdmin(user.role) && i.requires_drive_link) check(link, 'A Drive link is required', 400)
  const updated = await update('checklist_item', i.id, {
    note: note || null,
    completed_at: now(),
    completed_by_id: user.id,
  })
  await insert('completed_task', {
    checklist_item_id: i.id,
    booking_id: b.id,
    booking_reference: b.reference_no,
    milestone: i.milestone,
    completed_by_name: user.name,
    note,
  })
  await logEvent(b.id, 'TASK_COMPLETED', i.milestone)
  if (
    !delivered(b.status) &&
    !(await count('select count(*) from checklist_item where booking_id=$1 and completed_at is null', [
      b.id,
    ]))
  )
    await update('booking', b.id, { status: 'READY' })
  if (link) await stage(b, link)
  return updated
}
async function state(b: Booking, u: User) {
  const assigned = await list(
    'checklist_item',
    "where assigned_to_id=$1 and booking_id=$2 and milestone not like 'Upload %'",
    [u.id, b.id],
  )
  return {
    bookingId: b.id,
    eventName: b.event_name,
    eventDate: b.event_date,
    referenceNo: b.reference_no,
    workingLink: b.working_drive_link,
    deliveredLink: b.delivery_drive_link,
    revision: b.deliverable_revision,
    myTasksDone: assigned.length > 0 && assigned.every((i) => i.completed_at),
  }
}
export async function mine({ user }: Ctx) {
  const bookings = await list(
    'booking',
    "where status not in ('CANCELLED','REJECTED') and id in(select booking_id from checklist_item where assigned_to_id=$1) order by event_date",
    [user.id],
  )
  return Promise.all(bookings.map((b) => state(b, user)))
}
export async function folder(b: Booking, user: User, revision = false, adminPrepare = false) {
  working(b)
  const old = b.working_drive_link
  check(!old || revision, 'This folder already exists.', 409)
  check(
    isAdmin(user.role) || old || (await state(b, user)).myTasksDone,
    'Finish your assigned tasks first.',
    409,
  )
  const n = old ? b.deliverable_revision + 1 : 0
  const suffix = n ? 'Revision_' + String(n).padStart(2, '0') : ''
  const link = await drive.createFolder('ShutterPact — ' + b.reference_no + ' ' + suffix, user.email, b.id)
  const saved = await update('booking', b.id, { working_drive_link: link, deliverable_revision: n })
  if (n)
    await insert('checklist_item', {
      booking_id: b.id,
      assigned_to_id: user.id,
      milestone: 'Upload ' + suffix,
      responsible_role: 'Editor',
      sort_order:
        1 + (await count('select max(sort_order) from checklist_item where booking_id=$1', [b.id])),
    })
  await logEvent(b.id, 'DELIVERABLE_FOLDER_CREATED', user.name + ' ' + suffix)
  if (adminPrepare) await stage(saved, link)
  return { ...(await state(saved, user)), link }
}
export async function delivery(c: Ctx, action: 'status' | 'create' | 'recreate' | 'send') {
  return transaction(async () => {
    const b = await owned(c.p.bookingId, c.user, 'staff', true)
    working(b)
    if (action === 'create' || action === 'recreate') return folder(b, c.user, action === 'recreate')
    const link = b.working_drive_link,
      n = link ? (await drive.files(link, b.id)).length : 0
    if (n)
      for (const item of await list(
        'checklist_item',
        "where booking_id=$1 and assigned_to_id=$2 and completed_at is null and milestone like 'Upload %'",
        [b.id, c.user.id],
      ))
        await finishTask(item, c.user, b)
    const canSend = n > 0 && link !== b.delivery_drive_link
    if (action === 'send') {
      check(canSend && link, 'The folder is empty or already delivered.', 409)
      await stage(b, link)
    }
    const saved = await byId('booking', b.id)
    return {
      ...(await state(saved, c.user)),
      fileCount: n,
      hasContent: n > 0,
      delivered: !!saved.delivery_drive_link,
      canSend: action === 'status' && canSend,
      sendLabel: saved.delivery_drive_link ? 'Resend link' : 'Send link',
    }
  })
}
export async function gallery({ p, user, res }: Ctx) {
  const b = await owned(p.id, user)
  const link = user.id === b.customer_id ? entitlement(b) && b.released_link : b.delivery_drive_link
  check(link, 'No verified delivery yet.')
  if (!p.fileId) return { folderLink: link, files: await drive.files(link, b.id) }
  const file = await drive.download(link, p.fileId, b.id)
  const isImage = /^image\/(jpeg|png|gif|webp|avif)$/.test(file.file.mimeType)
  if (!isImage) res.header('Content-Disposition', 'attachment')
  return res.type(isImage ? file.file.mimeType : 'application/octet-stream').send(file.data)
}
export default [
  controller('delivery/drive', {
    uploadLink: ({ body }) => manual(z.uuid().parse(body.bookingId), z.string().parse(body.link)),
  }),
  controller('tasks/checklist', {
    complete: ({ user, p, body }) =>
      transaction(async () => {
        const item = await byId('checklist_item', p.id, true)
        const b = await byId('booking', item.booking_id, true)
        return finishTask(
          item,
          user,
          b,
          z.string().max(1200).nullish().parse(body.note) || '',
          String(body.driveLink || ''),
        )
      }),
  }),
]
