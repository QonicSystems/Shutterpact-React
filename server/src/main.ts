import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import cookie from '@fastify/cookie'
import { resolve } from 'node:path'
import { cfg, get, origins, root } from './config/env'
import { registerPhotography } from './integrations/photography'
import { pool } from './db'
import auth from './modules/identity/auth'
import catalog from './modules/catalog'
import availability from './modules/availability'
import { promotions } from './modules/booking/core'
import customer from './modules/booking/customer'
import admin from './modules/booking/admin'
import workforce from './modules/workforce'
import operations from './modules/operations'
import delivery from './modules/delivery'
import payments from './modules/payments'
import messaging, { listen } from './modules/messaging'
import { reminders } from './jobs/scheduler'
export const controllers = [
  ...auth,
  ...catalog,
  ...availability,
  ...promotions,
  ...customer,
  ...admin,
  ...workforce,
  ...operations,
  ...delivery,
  ...payments,
  ...messaging,
  reminders,
]
@Module({ controllers })
class AppModule {}
export async function createApp() {
  const adapter = new FastifyAdapter({
    bodyLimit: 1400000,
    genReqId: (req: import('node:http').IncomingMessage) => {
      const id = req.headers['x-request-id']
      return typeof id === 'string' && /^[\w.-]{1,64}$/.test(id) ? id : randomUUID()
    },
  })
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: ['error', 'warn'],
  })
  await app.register(cookie)
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key', 'X-Console-Token'],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
  })
  adapter.getInstance().addHook('onRequest', async (req, res) => {
    res
      .header('X-Request-Id', req.id)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
  })
  registerPhotography(
    adapter.getInstance(),
    resolve(root, '../.local/drive-photos'),
    get('GOOGLE_PHOTO_SERVICE_ACCOUNT_FILE') || get('GOOGLE_SERVICE_ACCOUNT_FILE'),
  )
  const stop = await listen()
  await app.init()
  return {
    app,
    close: async () => {
      await stop()
      await app.close()
    },
  }
}
async function start() {
  const { app, close } = await createApp()
  await app.listen(cfg.PORT, process.env.HOST || '127.0.0.1')
  console.log('ShutterPact API listening on ' + cfg.PORT)
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.once(sig, async () => {
      await close()
      await pool.end()
    })
}
if (require.main === module) void start()
