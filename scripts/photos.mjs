import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { URLSearchParams } from 'node:url'
import { resolve } from 'node:path'
import { config } from 'dotenv'
import sharp from 'sharp'
import {
  driveFiles as endpoint,
  folderMetadata,
  folderType,
  googleToken,
} from '../server/src/integrations/google-api.ts'

const directory = '.local/drive-photos'
const groups = ['weddings', 'events', 'portraits', 'drone', 'studio']
const indexPath = 'docs/drive-photos.json'
const mode = process.argv[2]
const collection = 'Application_Development_Data'
const upload = 'https://www.googleapis.com/upload/drive/v3/files'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

if (!['thumbnails', 'upload', 'verify', 'pull'].includes(mode))
  throw Error('Choose thumbnails, upload, verify or pull')
const indexed = mode === 'pull' || mode === 'verify'
if (mode !== 'thumbnails') config({ path: 'server/.env', quiet: true })
const libraryId = process.env.SHUTTERPACT_PHOTO_FOLDER_ID?.trim() || '18uyuBS8CdgcI0znqAcmSJlt7F4UNryl1'
if (!/^[\w-]+$/.test(libraryId)) throw Error('Invalid Drive photo folder ID.')
const account =
  (mode !== 'upload' && process.env.GOOGLE_PHOTO_SERVICE_ACCOUNT_FILE?.trim()) ||
  process.env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim()
const accessToken = process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim()

async function driveToken() {
  if (accessToken) return accessToken
  if (!account)
    throw Error(
      'Set GOOGLE_SERVICE_ACCOUNT_FILE in server/.env or provide GOOGLE_DRIVE_ACCESS_TOKEN in the shell.',
    )
  try {
    return await googleToken(resolve('server', account), mode === 'upload' ? 'drive' : 'drive.readonly')
  } catch {
    throw Error('Google Drive authentication failed. Check GOOGLE_SERVICE_ACCOUNT_FILE and account access.')
  }
}

async function drive(url, init = {}) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(60_000),
    headers: { ...init.headers, Authorization: 'Bearer ' + (await driveToken()) },
  })
  if (!response.ok) {
    const details = await response.json().catch(() => null)
    const reason = details?.error?.errors?.[0]?.reason
    if (response.status === 404)
      throw Error('Drive item unavailable. Check the ID and grant the uploading account access.')
    if (reason === 'storageQuotaExceeded')
      throw Error(
        'Drive storage quota exceeded. For My Drive, use a user OAuth token. Service accounts need a Shared Drive for file uploads.',
      )
    throw Error('Google Drive request failed (HTTP ' + response.status + '). Check account permissions.')
  }
  return response
}

// Only reuse an exact child. Never overwrite an unrelated asset or alter sharing.
async function findChild(parent, name) {
  const params = new URLSearchParams({
    q: `'${parent}' in parents and name = '${name}' and trashed = false`,
    fields: 'nextPageToken,files(id,mimeType,sha256Checksum)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })
  const { files, nextPageToken } = await (await drive(endpoint + '?' + params)).json()
  if (files.length > 1 || nextPageToken) throw Error('Ambiguous Drive name: ' + name)
  return files[0]
}

async function folder(parent, name) {
  const existing = await findChild(parent, name)
  if (existing) {
    if (existing.mimeType !== folderType) throw Error('Expected a Drive folder: ' + name)
    return existing.id
  }
  if (mode === 'verify') throw Error('Missing Drive folder: ' + name)
  const result = await drive(endpoint + '?supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(folderMetadata(name, parent)),
  })
  const { id } = await result.json()
  if (!id) throw Error('Missing Drive folder ID for ' + name)
  return id
}

async function publish(parent, name, bytes) {
  const existing = await findChild(parent, name)
  if (existing) return existing
  const boundary = randomUUID()
  const metadata = JSON.stringify({ name, parents: [parent], mimeType: 'image/webp' })
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: image/webp\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  const response = await drive(
    upload + '?uploadType=multipart&supportsAllDrives=true&fields=id,sha256Checksum',
    { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body },
  )
  return response.json()
}

const index = indexed
  ? JSON.parse(await readFile(indexPath, 'utf8'))
  : {
      collection: { name: collection, id: libraryId },
      folders: {},
      files: {},
    }
if (index.collection?.id !== libraryId) throw Error('Unexpected Drive collection')
if (mode === 'upload' || mode === 'verify') {
  const response = await drive(
    endpoint +
      '/' +
      libraryId +
      '?supportsAllDrives=true&fields=name,mimeType,trashed,capabilities(canAddChildren)',
  )
  const target = await response.json()
  if (target.mimeType !== folderType || target.trashed || target.name !== collection)
    throw Error('Expected the active Application_Development_Data folder.')
  if (mode === 'upload' && !target.capabilities?.canAddChildren)
    throw Error('The Drive destination requires write access.')
  console.log('Photo library https://drive.google.com/drive/folders/' + libraryId)
  for (const group of groups) {
    const id = await folder(libraryId, group)
    if (mode === 'verify' && index.folders[group] !== id) throw Error('Drive folder changed: ' + group)
    index.folders[group] = id
  }
}
for (const group of groups) {
  if (mode === 'pull' || mode === 'thumbnails')
    await mkdir(`${directory}/thumbs/${group}`, { recursive: true })
  const names = indexed
    ? Object.keys(index.files)
        .filter((key) => key.startsWith(group + '/'))
        .map((key) => key.slice(group.length + 1))
    : await readdir(directory + '/' + group)
  if (mode === 'pull') await mkdir(directory + '/' + group, { recursive: true })
  for (const name of names.sort()) {
    if (!/^[a-z0-9-]+\.webp$/.test(name)) continue
    const key = group + '/' + name
    const path = directory + '/' + key
    if (mode === 'verify') {
      const ref = await findChild(index.folders[group], name)
      const saved = index.files[key]
      if (
        !ref ||
        saved.id !== ref.id ||
        saved.folder !== index.folders[group] ||
        saved.sha256 !== ref.sha256Checksum
      )
        throw Error('Drive file differs: ' + key)
      continue
    }
    let bytes
    if (mode === 'pull') {
      const ref = index.files[key]
      const data = await drive(
        endpoint + '/' + encodeURIComponent(ref.id) + '?alt=media&supportsAllDrives=true',
      )
      bytes = Buffer.from(await data.arrayBuffer())
      if (sha(bytes) !== ref.sha256) throw Error('Unexpected image data: ' + key)
      await writeFile(path, bytes)
    } else bytes = await readFile(path)
    if (mode === 'upload') {
      const parent = index.folders[group]
      const ref = await publish(parent, name, bytes)
      if (!ref) throw Error('Missing Drive file: ' + key)
      if (!ref.id || ref.sha256Checksum !== sha(bytes)) throw Error('Drive file differs: ' + key)
      index.files[key] = { id: ref.id, folder: parent, sha256: ref.sha256Checksum }
    } else {
      await sharp(bytes)
        .resize({ width: 384, withoutEnlargement: true })
        .webp({ quality: 83 })
        .toFile(directory + '/thumbs/' + key)
    }
  }
  console.log(group, mode, 'complete')
}
if (mode === 'upload') {
  const previous = JSON.parse(await readFile(indexPath, 'utf8'))
  const missing = Object.keys(previous.files).filter((name) => !index.files[name])
  if (missing.length)
    throw Error('Incomplete local library. Restore the missing photos before updating the index.')
  await writeFile(indexPath, JSON.stringify(index, null, 2) + '\n')
}
if (mode === 'upload' || mode === 'verify')
  console.log(Object.keys(index.files).length, 'verified Drive photos')
