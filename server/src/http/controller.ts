import '@fastify/cookie'
import { Controller, Get, Post, Patch, Delete, Put, Req, Res, HttpException } from '@nestjs/common'
import type { FastifyRequest, FastifyReply } from 'fastify'
import { ZodError } from 'zod'
import { routes } from './routes'
import { authorize } from '../security'
import { insert, check, wire, fail, type User, type Fields } from '../db'
import { origins } from '../config/env'
export type Ctx = {
  req: FastifyRequest
  res: FastifyReply
  user: User
  p: Record<string, string>
  q: Record<string, string>
  body: Fields
}
export type Handlers<K extends keyof typeof routes> = {
  [A in keyof (typeof routes)[K]]: (ctx: Ctx) => unknown
}
type Action = (ctx: Ctx) => unknown
type Endpoint = readonly [string, string, string]
const methods: Record<string, typeof Get> = { GET: Get, POST: Post, PATCH: Patch, DELETE: Delete, PUT: Put }
export function errorDetails(e: unknown): [number, string] {
  if (e instanceof ZodError)
    return [400, e.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ')]
  if (e instanceof HttpException) return [e.getStatus(), e.message]
  const code = (e as { code?: string })?.code
  if (code === '23505') return [409, 'This record already exists.']
  if (code === '23503') return [409, 'This record is linked to other data.']
  if (code?.startsWith('22') || code === '23502') return [400, 'Invalid or missing field.']
  console.error(
    'Request failed',
    e instanceof Error ? e.name : 'Unknown',
    code,
    e instanceof Error ? e.stack?.split('\n')[1] : undefined,
  )
  return [500, 'Request could not be completed. Please retry.']
}
// Declare the HTTP method and access policy once per operation. Nest registers
// each individual route, including static paths competing with ID parameters.
export function controller<K extends keyof typeof routes>(key: K, handlers: Handlers<K>) {
  @Controller()
  class FeatureController {}
  Object.defineProperty(FeatureController, 'name', { value: key.replace(/\W/g, '_') + 'Controller' })
  for (const [name, [method, path, policy]] of Object.entries(routes[key]) as [string, Endpoint][]) {
    const run = (handlers as Record<string, Action>)[name]
    const handle = async function (req: FastifyRequest, res: FastifyReply) {
      res.status(200)
      let identity: User | undefined
      res.header('Cache-Control', 'no-store').header('X-Request-Id', req.id)
      try {
        if (method !== 'GET' && req.headers.origin && !['paytmCallback', 'webhook'].includes(name))
          check(origins.includes(req.headers.origin), 'Untrusted origin')
        identity = await authorize(req.headers.authorization, policy, path)
        const ctx: Ctx = {
          req,
          res,
          get user() {
            return identity ?? fail('Sign-in required', 401)
          },
          p: req.params as Ctx['p'],
          q: req.query as Ctx['q'],
          body: (req.body ?? {}) as Fields,
        }
        const data = await run(ctx)
        if (!res.sent && data !== res) res.status(200).send(wire(data ?? { success: true }))
      } catch (err) {
        const [status, error] = errorDetails(err)
        if (!res.sent) res.status(status).send({ error, message: error, requestId: req.id })
      } finally {
        if (method !== 'GET' && !path.includes('system-audit-logs') && path !== '/api/visits') {
          await insert('system_audit_log', {
            action: method + ' ' + name,
            entity_name: key,
            user_name: identity?.email || req.ip,
            details: req.id + ' ' + res.statusCode,
            entity_id: Object.values(req.params as Record<string, string>).find((v) =>
              /^[\da-f-]{36}$/i.test(v),
            ),
          }).catch(() => console.error('Audit write failed', req.id))
        }
      }
    }
    const proto = FeatureController.prototype
    Object.defineProperty(proto, name, { value: handle, configurable: true })
    Req()(proto, name, 0)
    Res()(proto, name, 1)
    methods[method](path)(proto, name, Object.getOwnPropertyDescriptor(proto, name)!)
  }
  return FeatureController
}
export function binary(res: FastifyReply, bytes: Buffer | string, type: string, file: string) {
  return res
    .type(type)
    .header('Content-Disposition', 'attachment; filename="' + file.replace(/[^a-z0-9_.-]/gi, '') + '"')
    .send(bytes)
}
