import { request as httpsRequest } from 'node:https'
import { createHash } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { render } from './dist/ssr/entry-server.mjs'

const shell = await readFile('dist/index.html', 'utf8')
const workerTemplate = await readFile('dist/sw.js', 'utf8')
// The mark, app icons and manifest have stable URLs. Include their contents in the offline version.
const brandAssets = new Set([
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-1024.png',
  '/manifest.json',
  '/images/brand.svg',
  '/images/brand-stacked.svg',
  '/images/chatbot.svg',
])
const release = createHash('sha256').update(shell).update(workerTemplate)
for (const asset of brandAssets) release.update(await readFile('dist' + asset))
const worker = workerTemplate.replace(/sp-public-v\d+/, 'sp-public-' + release.digest('hex').slice(0, 16))
if (process.env.NODE_ENV === 'production' && !process.env.SERVER_URL && !process.env.API_ORIGIN)
  throw Error('Missing server binding or local API_ORIGIN')
const upstream = new URL(process.env.SERVER_URL || process.env.API_ORIGIN || 'http://127.0.0.1:4100')
const request = upstream.protocol === 'https:' ? httpsRequest : httpRequest
const assets = {
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}
const pages =
  /^\/(?:services(?:\/[^/]+)?|careers|portfolio|team|terms|refund|privacy|cart|book(?:\/confirmation)?|oauth2\/redirect|payment\/paytm-sim|auth\/(?:register|login)|employee(?:\/events\/[^/]+)?|dashboard(?:\/(?:account|payments|bookings\/[^/]+(?:\/payment)?))?|admin(?:\/(?:login|analytics|bookings(?:\/[^/]+)?|employees|(?:employee|booking|payment|task|application)-db|services|applications|milestones|calendar|promos|reviews|users|positions|tasks|system-logs|integrations|data-console))?)?\/?$/
createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    if (
      /^\/(?:api|actuator|oauth2\/authorization|login\/oauth2)(?:\/|$)/.test(pathname) ||
      /^\/images\/.+\.webp$/.test(pathname)
    ) {
      const proxy = request(
        {
          hostname: upstream.hostname,
          port: upstream.port,
          method: req.method,
          path: req.url,
          headers: { ...req.headers, host: upstream.host },
        },
        (r) => {
          res.writeHead(r.statusCode, r.headers)
          r.pipe(res)
        },
      )
      proxy.on('error', () => {
        if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ message: 'Service unavailable' }))
      })
      res.on('close', () => proxy.destroy())
      req.pipe(proxy)
      return
    }
    if (!['HEAD', 'GET'].includes(req.method)) {
      res.writeHead(405)
      res.end()
      return
    }
    if (pathname === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' })
      res.end(worker)
      return
    }
    const team = process.env.APPLE_TEAM_ID,
      sha = process.env.ANDROID_SHA256,
      appId = 'com.shutterpact.studio'
    if (pathname === '/.well-known/apple-app-site-association' && team) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          applinks: {
            apps: [],
            details: [
              {
                appID: team + '.' + appId,
                paths: ['/dashboard/bookings/*', '/oauth2/redirect', '/cart', '/book/confirmation'],
              },
            ],
          },
        }),
      )
      return
    }
    if (pathname === '/.well-known/assetlinks.json' && sha) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify([
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: appId,
              sha256_cert_fingerprints: sha.split(',').map((s) => s.trim()),
            },
          },
        ]),
      )
      return
    }
    const file = pathname === '/favicon.ico' ? '/favicon.svg' : pathname
    if (
      /^\/(?:assets\/|images\/|\.well-known\/(?:apple-app-site-association|assetlinks\.json)$|(?:favicon\.svg|icon-\d+\.png|manifest\.json|sw\.js)$)/.test(
        file,
      ) &&
      !file.includes('..')
    ) {
      const local = resolve('dist', file.slice(1)),
        info = await stat(local).catch(() => null)
      if (!info?.isFile()) {
        res.writeHead(404)
        res.end()
        return
      }
      res.writeHead(200, {
        'Content-Type': assets[extname(file)] || 'application/json',
        'Content-Length': info.size,
        'Cache-Control': brandAssets.has(file)
          ? 'no-cache'
          : file.startsWith('/assets/')
            ? 'public,max-age=31536000,immutable'
            : 'public,max-age=604800',
      })
      createReadStream(local)
        .on('error', () => res.destroy())
        .pipe(res)
      return
    }
    let doc = shell
    if (['/', '/careers', '/privacy', '/terms', '/refund'].includes(pathname)) {
      try {
        const { html, state } = await render(pathname, upstream.href)
        doc = shell
          .replace('<!--app-->', () => html)
          .replace(
            '</body>',
            () => '<script type="application/json" id="initial-state">' + state + '</script></body>',
          )
      } catch {
        console.error('Server rendering unavailable for', pathname)
      }
    }
    res.writeHead(pages.test(pathname) ? 200 : 404, {
      'Content-Type': 'text/html;charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(doc)
  } catch {
    if (!res.headersSent) res.writeHead(400)
    res.end()
  }
}).listen(
  Number(process.env.WEB_PORT || process.env.PORT || 4173),
  process.env.WEB_HOST || '127.0.0.1',
  () => console.log('ShutterPact web server listening'),
)
