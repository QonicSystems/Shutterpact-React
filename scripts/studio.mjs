import EmbeddedPostgres from 'embedded-postgres'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const shutdown = new Promise((resolveStop) => {
  process.once('SIGINT', resolveStop)
  process.once('SIGTERM', resolveStop)
  if (process.send) {
    process.once('message', resolveStop)
    process.once('disconnect', resolveStop)
  }
})
const mode = process.argv[2],
  local = mode === 'local'
if (!['integration', 'browser', 'local'].includes(mode)) throw Error('Choose local, integration or browser')
const dir = local ? resolve('.local') : mkdtempSync(resolve(tmpdir(), 'studio-suite-'))
mkdirSync(dir, { recursive: true, mode: 0o700 })
const secret = () => randomBytes(32).toString('hex')
const credentials = resolve(dir, 'access.json')
if (!existsSync(credentials))
  writeFileSync(
    credentials,
    JSON.stringify(
      {
        user: 'studio@example.invalid',
        password: secret(),
        consolePassword: secret(),
        database: secret(),
        jwt: secret(),
        key: secret(),
      },
      null,
      2,
    ),
    { mode: 0o600 },
  )
const auth = JSON.parse(readFileSync(credentials, 'utf8'))
async function free() {
  const server = createServer()
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const port = server.address().port
  await new Promise((ok) => server.close(ok))
  return port
}
const port = await free(),
  api = local ? 4100 : await free(),
  web = local ? 5173 : await free(),
  origin = 'http://localhost:' + web
const db = new EmbeddedPostgres({
  port,
  user: 'studio',
  password: auth.database,
  databaseDir: resolve(dir, 'data'),
  authMethod: 'scram-sha-256',
  persistent: local,
  postgresFlags: ['-h', '127.0.0.1', '-c', 'unix_socket_directories='],
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: (message) => {
    if (/FATAL|PANIC/.test(message)) console.error(message.trim())
  },
  onError: (msg) => console.error(msg),
})
const blank = Object.fromEntries(
  readFileSync('server/.env.example', 'utf8')
    .trim()
    .split('\n')
    .filter((x) => x.includes('='))
    .map((x) => {
      const [k, ...rest] = x.split('=')
      return [k, rest.join('=')]
    }),
)
const env = {
  ...process.env,
  ...blank,
  GOOGLE_PHOTO_SERVICE_ACCOUNT_FILE: local ? process.env.GOOGLE_PHOTO_SERVICE_ACCOUNT_FILE || '' : '',
  HOST: '127.0.0.1',
  WEB_HOST: '127.0.0.1',
  WEB_PORT: String(web),
  PORT: String(api),
  PUBLIC_ORIGIN: origin,
  API_ORIGIN: 'http://127.0.0.1:' + api,
  VITE_PUBLIC_ORIGIN: origin,
  VITE_API_BASE_URL: '',
  ALLOWED_ORIGINS: origin + ',http://127.0.0.1:' + web + ',capacitor://localhost,https://localhost',
  NODE_ENV: local ? 'development' : 'test',
  ADMIN_NAME: 'Studio administrator',
  ADMIN_PASSWORD: auth.password,
  ADMIN_EMAIL: auth.user,
  DATA_CONSOLE_PASSWORD: auth.consolePassword,
  JWT_SECRET: auth.jwt,
  ENCRYPTION_KEY: auth.key,
  DATABASE_URL: 'postgresql://studio:' + auth.database + '@127.0.0.1:' + port + '/studio_suite',
}
delete env.NO_COLOR
const children = new Set()
function launch(...args) {
  const child = spawn(process.execPath, args, { stdio: 'inherit', env })
  children.add(child)
  const done = new Promise((resolve) =>
    child.once('exit', (code) => {
      children.delete(child)
      resolve(code)
    }),
  )
  return { child, done }
}
async function run(...args) {
  const code = await launch(...args).done
  if (code !== 0) throw Error('Failed command ' + args.join(' '))
}
const ts = (...args) => run('--import', 'tsx', ...args)
async function ready(url) {
  for (let n = 0; n < 90; n++) {
    if (
      await fetch(url)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return
    await delay(250)
  }
  throw Error('Service did not start at ' + url)
}
async function stop() {
  for (const child of children) child.kill('SIGTERM')
  for (let n = 0; children.size && n < 20; n++) await delay(100)
  await db.stop()
}
const marker = resolve(dir, 'installed')
const first = !existsSync(resolve(dir, 'data/PG_VERSION'))
try {
  if (first) await db.initialise()
  await db.start().catch(() => {
    throw Error('Embedded PostgreSQL could not start. Check for another local instance.')
  })
  const driver = db.getPgClient('postgres')
  await driver.connect()
  if (!(await driver.query("select 1 from pg_database where datname='studio_suite'")).rowCount)
    await driver.query('create database studio_suite')
  await driver.end()
  await ts('server/db/migrate.ts')
  if (!existsSync(marker)) {
    await ts('server/db/seed.ts')
    await ts('server/tools/admin.ts')
    writeFileSync(marker, '1')
  }
  const apiProcess =
    mode === 'browser'
      ? launch('server/dist/server/src/main.js')
      : launch('--import', 'tsx', 'server/src/main.ts')
  await ready(env.API_ORIGIN + '/api/config/public')
  if (mode === 'integration') await ts('tests/api.mjs')
  else if (mode === 'browser') {
    launch('web.mjs')
    await ready(origin + '/careers')
    await run('node_modules/@playwright/test/cli.js', 'test')
  } else {
    console.log('Local sign-in details are in .local/access.json. Keep this file private.')
    const worker = launch('--import', 'tsx', 'server/src/worker.ts'),
      client = launch('node_modules/vite/bin/vite.js')
    await Promise.race([apiProcess.done, worker.done, client.done, shutdown])
  }
} finally {
  await stop()
  if (process.connected) process.disconnect()
}
