import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fastify from 'fastify'
import sharp from 'sharp'
import { test, expect, vi } from 'vitest'
import { registerPhotography } from '../server/src/integrations/photography'
import drive from '../docs/drive-photos.json'

vi.mock('../server/src/integrations/google-api', () => ({
  driveFiles: 'https://www.googleapis.com/drive/v3/files',
  googleToken: async () => 'test-only',
}))

test('only indexed files with matching bytes are served, including on a cold cache', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sp-photos-'))
  const app = fastify()
  const path = 'weddings/udaipur.webp'
  const ref = drive.files[path]
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: 'black' } })
    .webp()
    .toBuffer()
  const fetchFile = vi
    .fn()
    .mockResolvedValueOnce(new Response('invalid'))
    .mockResolvedValue(new Response(new Uint8Array(bytes)))
  vi.stubGlobal('fetch', fetchFile)
  const previous = ref.sha256
  try {
    ref.sha256 = createHash('sha256').update(bytes).digest('hex')
    await mkdir(join(dir, 'weddings'))
    await writeFile(join(dir, path), 'corrupt cache')
    registerPhotography(app, dir, 'test-only')
    expect((await app.inject('/images/customer/private.webp')).statusCode).toBe(404)
    expect(fetchFile).not.toHaveBeenCalled()
    expect((await app.inject('/images/' + path)).statusCode).toBe(503)
    const [full, small] = await Promise.all([
      app.inject('/images/' + path),
      app.inject('/images/thumbs/' + path),
    ])
    expect(fetchFile).toHaveBeenCalledTimes(2)
    expect(fetchFile.mock.calls[1][0]).toContain('/files/' + ref.id + '?alt=media')
    expect(full.rawPayload.equals(bytes)).toBe(true)
    expect((await sharp(small.rawPayload).metadata()).width).toBe(384)
    expect(small.headers.etag).not.toBe(full.headers.etag)
    expect(
      (
        await app.inject({
          url: '/images/' + path,
          headers: { 'if-none-match': String(full.headers.etag) },
        })
      ).statusCode,
    ).toBe(304)
  } finally {
    ref.sha256 = previous
    vi.unstubAllGlobals()
    await app.close()
    await rm(dir, { recursive: true, force: true })
  }
})
