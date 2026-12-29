import { GoogleAuth } from 'google-auth-library'
import { DateTime } from 'luxon'
import { get, ready } from '../config/env'
import { check, byId, update } from '../db'
import { closed } from '../../../shared/contracts'
const drive = 'https://www.googleapis.com/drive/v3/files'
const clients = new Map<string, GoogleAuth>()
async function request(url: string, method = 'GET', body?: object) {
  check(ready('GOOGLE_SERVICE_ACCOUNT_FILE'), 'Google service account is not configured.', 503)
  const scope = 'https://www.googleapis.com/auth/' + (url.includes('/drive/') ? 'drive' : 'calendar.events')
  const auth =
    clients.get(scope) || new GoogleAuth({ keyFile: get('GOOGLE_SERVICE_ACCOUNT_FILE'), scopes: [scope] })
  clients.set(scope, auth)
  const token = await auth.getAccessToken()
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
export async function share(link: string, emailAddress: string, role: 'reader' | 'writer') {
  const res = await request(
    drive + '/' + folderId(link) + '/permissions?supportsAllDrives=true&sendNotificationEmail=false',
    'POST',
    { type: 'user', emailAddress, role },
  )
  check(res.ok, 'Google Drive could not grant access.', 502)
}
export async function createFolder(name: string, email: string) {
  const parent = get('GOOGLE_DRIVE_FOLDER_ID')
  const res = await request(drive + '?supportsAllDrives=true&fields=id', 'POST', {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    parents: parent ? [parent] : undefined,
  })
  check(res.ok, 'Google Drive could not create a folder.', 502)
  const link = 'https://drive.google.com/drive/folders/' + ((await res.json()) as { id: string }).id
  await share(link, email, 'writer')
  return link
}
export type DriveFile = { id: string; name: string; mimeType: string; size: string; webViewLink: string }
export async function files(link: string) {
  const params = new URLSearchParams({
    q: "'" + folderId(link) + "' in parents and trashed=false",
    fields: 'files(id,name,mimeType,size,thumbnailLink,webViewLink)',
    pageSize: '200',
    orderBy: 'name',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })
  const res = await request(drive + '?' + params)
  check(res.ok, 'Unable to load Drive files.', 502)
  return ((await res.json()) as { files: DriveFile[] }).files || []
}
export async function download(link: string, id: string) {
  const item = (await files(link)).find((f) => f.id === id)
  check(item, 'File is outside the booking folder.')
  const res = await request(drive + '/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true')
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
  const b = await byId('booking', id)
  if (closed(b.status)) return
  const eventId = b.google_cal_event_id || b.id.replaceAll('-', '')
  const event = {
    summary: b.reference_no + ' • ' + b.event_name,
    location: [b.venue_name, b.venue_address, b.city].filter(Boolean).join(', '),
    start: { date: b.event_date },
    end: { date: DateTime.fromISO(b.event_date).plus({ days: 1 }).toISODate() },
  }
  const response = b.google_cal_event_id
    ? await request(base + '/' + eventId, 'PATCH', event)
    : await request(base, 'POST', { ...event, id: eventId })
  check(response.ok || response.status === 409, 'Calendar sync failed.', 502)
  await update('booking', id, { google_cal_event_id: eventId })
}
