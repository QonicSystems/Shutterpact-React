import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import library from '../../../docs/drive-photos.json'
import { driveFiles, googleToken } from './google-api'

const files = new Map(Object.entries(library.files))
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')

export function registerPhotography(app: FastifyInstance, cacheDir: string, keyFile: string) {
  // Only paths from the checked-in studio index may reach Drive. Never accept a caller's file ID.
  // The cache is bounded by the index (one master and one thumbnail per photo).
  const cache = new Map<string, Promise<Buffer>>()
  function once(path: string, load: () => Promise<Buffer>) {
    let result = cache.get(path)
    if (!result) {
      result = load().catch((error) => {
        cache.delete(path)
        throw error
      })
      cache.set(path, result)
    }
    return result
  }

  app.get<{ Params: { '*': string } }>('/images/*', async (request, reply) => {
    const path = request.params['*']
    const key = path.replace(/^thumbs\//, '')
    const ref = files.get(key)
    if (!ref) return reply.code(404).send()
    const etag = '"' + ref.sha256 + (path === key ? '' : '-384-v1') + '"'
    try {
      const master = await once(key, async () => {
        const local = await readFile(resolve(cacheDir, key)).catch(() => null)
        if (local && digest(local) === ref.sha256) return local
        if (!keyFile) throw Error('Photo credentials unavailable')
        const token = await googleToken(keyFile, 'drive.readonly')
        const response = await fetch(
          driveFiles + '/' + encodeURIComponent(ref.id) + '?alt=media&supportsAllDrives=true',
          {
            headers: { Authorization: 'Bearer ' + token },
            signal: AbortSignal.timeout(20000),
          },
        )
        if (!response.ok) throw Error('Drive returned ' + response.status)
        const bytes = Buffer.from(await response.arrayBuffer())
        if (digest(bytes) !== ref.sha256) throw Error('Photo checksum mismatch')
        return bytes
      })
      const data =
        path === key
          ? master
          : await once(path, () =>
              sharp(master)
                .resize({ width: 384, withoutEnlargement: true })
                .webp({ quality: 83 })
                .toBuffer(),
            )
      reply.header('Cache-Control', 'public, max-age=3600').header('ETag', etag)
      if (request.headers['if-none-match'] === etag) return reply.code(304).send()
      return reply.type('image/webp').send(data)
    } catch {
      return reply.header('Cache-Control', 'no-store').code(503).send()
    }
  })
}
