import { afterEach, expect, test, vi } from 'vitest'
import { files, share, createFolder, download } from '../server/src/integrations/google'
import { driveReady } from '../server/src/integrations/delivery-auth'
import { folderType } from '../server/src/integrations/google-api'

const config: Record<string, string> = {
  GOOGLE_DRIVE_CLIENT_ID: 'client',
  GOOGLE_DRIVE_CLIENT_SECRET: 'secret',
  GOOGLE_DRIVE_REFRESH_TOKEN: 'refresh',
  GOOGLE_DRIVE_FOLDER_ID: 'rootId',
  GOOGLE_DRIVE_READER_FILE: 'reader.json',
  GOOGLE_SERVICE_ACCOUNT_FILE: 'legacy',
}
vi.mock('../server/src/config/env', () => ({
  get: (key: string) => config[key],
  ready: (...keys: string[]) => keys.every((k) => config[k]),
}))
vi.mock('../server/src/db', () => ({
  check: (ok: boolean, msg: string) => {
    if (!ok) throw Error(msg)
  },
}))
vi.mock('node:fs/promises', () => ({
  readFile: async () => JSON.stringify({ client_email: 'reader@example.com' }),
}))
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    setCredentials() {}
    async getAccessToken() {
      return { token: 'owner' }
    }
  },
  GoogleAuth: class {
    async getAccessToken() {
      return 'viewer'
    }
  },
}))
const link = 'https://drive.google.com/drive/folders/abc'
const folder = {
  ownedByMe: true,
  trashed: false,
  parents: ['rootId'],
  mimeType: folderType,
  appProperties: { bookingId: 'a' },
  owners: [{ emailAddress: 'owner@example.com' }],
}
const root = {
  ...folder,
  appProperties: { purpose: 'shutterpact-deliveries' },
  permissions: [{ role: 'reader', type: 'user', emailAddress: 'reader@example.com' }],
}
function responses(...values: object[]) {
  const fetch = vi.fn()
  for (const value of values) fetch.mockResolvedValueOnce(Response.json(value))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
afterEach(() => vi.unstubAllGlobals())
test('partial owner configuration never falls back to legacy access', async () => {
  config.GOOGLE_DRIVE_REFRESH_TOKEN = ''
  try {
    expect(driveReady()).toBe(false)
    await expect(share(link, 'customer@example.com', 'reader', 'a')).rejects.toThrow('incomplete')
  } finally {
    config.GOOGLE_DRIVE_REFRESH_TOKEN = 'refresh'
  }
})
test('private booking folder skips a redundant owner grant', async () => {
  const fetch = responses(root, { id: 'abc' }, folder)
  expect(await createFolder('test', 'owner@example.com', 'a')).toBe(link)
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    parents: ['rootId'],
    appProperties: { bookingId: 'a' },
    writersCanShare: false,
  })
  expect(fetch).toHaveBeenCalledTimes(3)
})
test('root exposed by link cannot receive new deliveries', async () => {
  const fetch = responses({
    ...root,
    permissions: [...root.permissions, { type: 'anyone', role: 'reader' }],
  })
  await expect(createFolder('test', 'owner@example.com', 'a')).rejects.toThrow('private')
  expect(fetch).toHaveBeenCalledTimes(1)
})
test.each([
  { ...folder, parents: ['other'] },
  { ...folder, trashed: true },
  { ...folder, appProperties: { bookingId: 'b' } },
  root,
])('rejects unrelated folders before sharing', async (metadata) => {
  const fetch = responses(metadata)
  await expect(share(link, 'customer@example.com', 'reader', 'a')).rejects.toThrow('booking')
  expect(fetch).toHaveBeenCalledTimes(1)
})
test('customer permissions use owner authorization', async () => {
  const fetch = responses(folder, {})
  await share(link, 'customer@example.com', 'reader', 'a')
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer owner')
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    role: 'reader',
    emailAddress: 'customer@example.com',
  })
})
test('staff uploads are listed with the viewer across pages', async () => {
  const fetch = responses(
    folder,
    { files: Array(200).fill({ id: 'x' }), nextPageToken: 'next' },
    { files: [{ id: 'y' }] },
  )
  expect(await files(link, 'a')).toHaveLength(201)
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer viewer')
  expect(fetch.mock.calls[2][0]).toContain('pageToken=next')
})
test('outside file cannot be downloaded', async () => {
  const fetch = responses(folder, { files: [{ id: 'x' }] })
  await expect(download(link, 'y', 'a')).rejects.toThrow('outside')
  expect(fetch).toHaveBeenCalledTimes(2)
})
