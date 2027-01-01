import { readFile } from 'node:fs/promises'
import { deliveryToken, ownerMode } from './delivery-auth'
import { driveFiles as drive, folderMetadata, folderType, googleToken } from './google-api'
import { DateTime } from 'luxon'
import { get, ready } from '../config/env'
import { check, byId, update, transaction } from '../db'
import { closed } from '../../../shared/contracts'

async function request(url: string, method = 'GET', body?: object, readUploads = false) {
  const isDrive = url.startsWith(drive)
  if (!isDrive)
    check(ready('GOOGLE_SERVICE_ACCOUNT_FILE'), 'Google service account is not configured.', 503)
  const token = isDrive
    ? await deliveryToken(readUploads)
    : await googleToken(get('GOOGLE_SERVICE_ACCOUNT_FILE'), 'calendar.events')
  return fetch(url, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  })
}
export function folderId(link: string) {
  const u = new URL(link)
  check(
    u.protocol === 'https:' && u.hostname === 'drive.google.com',
    'Use a secure Google Drive folder link.',
    400,
  )
  const id = u.pathname.match(/\/folders\/([\w-]+)/)?.[1] || u.searchParams.get('id')
  check(id && /^[\w-]+$/.test(id), 'Invalid folder link.', 400)
  return id
}
export async function verifyFolder(link: string, bookingId: string) {
  const id = folderId(link)
  if (!ownerMode()) return
  const response = await request(
    drive + '/' + id + '?fields=parents,trashed,mimeType,appProperties,ownedByMe,owners(emailAddress)',
  )
  check(response.ok, 'Cannot verify this Google Drive folder.', 502)
  const folder = (await response.json()) as {
    parents?: string[]
    trashed: boolean
    mimeType: string
    appProperties?: { bookingId: string }
    ownedByMe: boolean
    owners?: { emailAddress: string }[]
  }
  check(
    folder.ownedByMe &&
      !folder.trashed &&
      folder.mimeType === folderType &&
      folder.parents?.includes(get('GOOGLE_DRIVE_FOLDER_ID')) &&
      folder.appProperties?.bookingId === bookingId,
    'Use the delivery folder created for this booking.',
    403,
  )
  return folder.owners?.[0]?.emailAddress
}
export async function share(
  link: string,
  emailAddress: string,
  role: 'reader' | 'writer',
  bookingId: string,
) {
  const owner = await verifyFolder(link, bookingId)
  if (owner && owner.toLowerCase() === emailAddress.trim().toLowerCase()) return
  const res = await request(
    drive + '/' + folderId(link) + '/permissions?supportsAllDrives=true&sendNotificationEmail=false',
    'POST',
    { type: 'user', emailAddress, role },
  )
  check(res.ok, 'Google Drive could not grant access.', 502)
}
export async function createFolder(name: string, email: string, bookingId: string) {
  const parent = get('GOOGLE_DRIVE_FOLDER_ID')
  if (ownerMode()) {
    check(/^[\w-]+$/.test(parent), 'Missing or invalid delivery root.', 503)
    const response = await request(
      drive +
        '/' +
        parent +
        '?fields=ownedByMe,trashed,mimeType,appProperties,permissions(type,role,emailAddress)',
    )
    check(response.ok, 'Cannot verify the delivery root.', 502)
    const root = (await response.json()) as {
      ownedByMe: boolean
      trashed: boolean
      mimeType: string
      appProperties?: { purpose: string }
      permissions?: { type: string; role: string; emailAddress?: string }[]
    }
    const reader = JSON.parse(await readFile(get('GOOGLE_DRIVE_READER_FILE'), 'utf8')).client_email
    check(
      reader &&
        root.ownedByMe &&
        !root.trashed &&
        root.mimeType === folderType &&
        root.appProperties?.purpose === 'shutterpact-deliveries' &&
        root.permissions?.some((p) => p.emailAddress === reader && p.role === 'reader') &&
        root.permissions.every(
          (p) =>
            p.role === 'owner' || (p.type === 'user' && p.role === 'reader' && p.emailAddress === reader),
        ),
      'Keep the delivery root private and grant only the delivery reader Viewer access.',
      503,
    )
  }
  const res = await request(drive + '?supportsAllDrives=true&fields=id', 'POST', {
    ...folderMetadata(name, parent),
    appProperties: { bookingId },
    ...(ownerMode() && { writersCanShare: false }),
  })
  check(res.ok, 'Google Drive could not create a folder.', 502)
  const link = 'https://drive.google.com/drive/folders/' + ((await res.json()) as { id: string }).id
  await share(link, email, 'writer', bookingId)
  return link
}
export type DriveFile = { id: string; name: string; mimeType: string; size: string; webViewLink: string }
export async function files(link: string, bookingId: string) {
  await verifyFolder(link, bookingId)
  const params = new URLSearchParams({
    q: "'" + folderId(link) + "' in parents and trashed=false",
    fields: 'nextPageToken,files(id,name,mimeType,size,thumbnailLink,webViewLink)',
    pageSize: '200',
    orderBy: 'name',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })
  const items: DriveFile[] = []
  for (;;) {
    const res = await request(drive + '?' + params, 'GET', undefined, true)
    check(res.ok, 'Unable to load Drive files.', 502)
    const page = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string }
    items.push(...(page.files || []))
    if (!page.nextPageToken) return items
    params.set('pageToken', page.nextPageToken)
  }
}
export async function download(link: string, id: string, bookingId: string) {
  const item = (await files(link, bookingId)).find((f) => f.id === id)
  check(item, 'File is outside the booking folder.')
  const res = await request(
    drive + '/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true',
    'GET',
    undefined,
    true,
  )
  check(res.ok, 'Unable to open this file.', 502)
  return { file: item, data: Buffer.from(await res.arrayBuffer()) }
}
export async function calendar(id: string, remove?: string) {
  const base =
    'https://www.googleapis.com/calendar/v3/calendars/' +
    encodeURIComponent(get('GOOGLE_CALENDAR_ID')) +
    '/events'
  if (remove) {
    const result = await request(base + '/' + encodeURIComponent(remove), 'DELETE')
    check(result.ok || [404, 410].includes(result.status), 'Calendar removal failed', 502)
    return
  }
  // Serialize with cancellation and rescheduling until the event ID is recorded.
  await transaction(async () => {
    const b = await byId('booking', id, true)
    if (closed(b.status)) return
    const eventId = b.google_cal_event_id || b.id.replaceAll('-', '')
    const event = {
      summary: b.reference_no + ' • ' + b.event_name,
      location: [b.venue_name, b.venue_address, b.city].filter(Boolean).join(', '),
      start: { date: b.event_date },
      end: { date: DateTime.fromISO(b.event_date).plus({ days: 1 }).toISODate() },
    }
    const patch = () => request(base + '/' + encodeURIComponent(eventId), 'PATCH', event)
    let response = b.google_cal_event_id
      ? await patch()
      : await request(base, 'POST', { ...event, id: eventId })
    // A previous insert may have succeeded before the worker recorded the event ID.
    if (!b.google_cal_event_id && response.status === 409) response = await patch()
    check(response.ok, 'Calendar sync failed.', 502)
    await update('booking', id, { google_cal_event_id: eventId })
  })
}
