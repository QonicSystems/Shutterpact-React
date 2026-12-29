import { Pool, types, type PoolClient, type QueryResultRow } from 'pg'
import { AsyncLocalStorage } from 'node:async_hooks'
import { drizzle } from 'drizzle-orm/node-postgres'
import { getTableColumns } from 'drizzle-orm'
import { cfg } from '../config/env'
import * as schema from './schema'
import { DateTime } from 'luxon'
import { HttpException } from '@nestjs/common'
types.setTypeParser(1082, (s) => s)
types.setTypeParser(1184, (s) => new Date(s).toISOString())
export const pool = new Pool({
  connectionString: cfg.DATABASE_URL,
  max: 12,
  connectionTimeoutMillis: 10_000,
  options: '-c timezone=UTC -c statement_timeout=30000',
})
// A dropped idle connection is discarded by pg. Avoid logging the client object or its credentials.
pool.on('error', (err: Error & { code?: string }) => {
  if (err.code !== '57P01') console.error('Database connection interrupted', err.code ?? err.name)
})
export const orm = drizzle(pool, { schema })
export const tables = {
  ...schema.domain,
  orders: schema.orders,
  outbox: schema.outbox,
  handoff: schema.handoff,
}
export type Table = keyof typeof tables
export type Row<T extends Table> = (typeof tables)[T]['$inferSelect']
export type User = Row<'users'>
export type Booking = Row<'booking'>
export type Fields = Record<string, unknown>
export function fail(message: string, status = 400): never {
  throw new HttpException(message, status)
}
export function check(ok: unknown, message = 'Access denied', status = 403): asserts ok {
  if (!ok) fail(message, status)
}
const unit = new AsyncLocalStorage<PoolClient>()
export async function query<T extends QueryResultRow = Fields>(
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  return (await (unit.getStore() ?? pool).query<T>(sql, values)).rows
}
export async function first<T extends QueryResultRow = Fields>(
  sql: string,
  values: unknown[] = [],
): Promise<T | undefined> {
  return (await query<T>(sql, values))[0]
}
export async function count(sql: string, values: unknown[] = []) {
  return Number(Object.values((await first(sql, values)) || {})[0] || 0)
}
export async function transaction<R>(action: () => Promise<R>) {
  if (unit.getStore()) return action()
  const conn = await pool.connect()
  try {
    await conn.query('BEGIN')
    const result = await unit.run(conn, action)
    await conn.query('COMMIT')
    return result
  } catch (error) {
    await conn.query('ROLLBACK')
    throw error
  } finally {
    conn.release()
  }
}
export async function lock(key: string) {
  check(unit.getStore(), 'Lock outside transaction', 500)
  await query('select pg_advisory_xact_lock(hashtextextended($1,0))', [key])
}
export function quote(t: string) {
  if (!/^[a-z][a-z0-9_]*$/.test(t)) fail('Invalid identifier')
  return '"' + t + '"'
}
export function list<T extends Table>(t: T, clause = '', values: unknown[] = []) {
  return query<Row<T>>('select * from ' + quote(t) + ' ' + clause, values)
}
export async function find<T extends Table>(
  t: T,
  clause: string,
  values: unknown[] = [],
): Promise<Row<T> | undefined> {
  return (await list(t, clause, values))[0]
}
export async function byId<T extends Table>(t: T, id: unknown, forUpdate = false): Promise<Row<T>> {
  return (
    (await find(t, 'where id=$1' + (forUpdate ? ' for update' : ''), [id])) ?? fail('Record not found', 404)
  )
}
function cols(t: Table, data: Fields) {
  const allowed = getTableColumns(tables[t])
  const keys = Object.keys(data).filter((k) => data[k] !== undefined && Object.hasOwn(allowed, k))
  check(keys.length, 'No valid fields supplied', 400)
  return keys
}
export async function insert<T extends Table>(t: T, data: Fields): Promise<Row<T>> {
  const keys = cols(t, data)
  const sql =
    'insert into ' +
    quote(t) +
    ' (' +
    keys.map(quote) +
    ') values (' +
    keys.map((_, i) => '$' + (i + 1)) +
    ') returning *'
  return (
    await query<Row<T>>(
      sql,
      keys.map((k) => data[k]),
    )
  )[0]
}
export async function update<T extends Table>(t: T, id: unknown, data: Fields): Promise<Row<T>> {
  const keys = cols(t, data).filter((k) => k !== 'id')
  check(keys.length, 'No changes', 400)
  return (
    (await first<Row<T>>(
      'update ' +
        quote(t) +
        ' set ' +
        keys.map((k, i) => quote(k) + '=$' + (i + 2)) +
        ' where id=$1 returning *',
      [id, ...keys.map((k) => data[k])],
    )) ?? fail('Record not found', 404)
  )
}
export async function remove(t: Table, id: unknown) {
  check(await first('delete from ' + quote(t) + ' where id=$1 returning id', [id]), 'Record not found', 404)
  return { success: true }
}
export const today = () => DateTime.now().setZone(cfg.BUSINESS_ZONE).toISODate()!
export const now = () => new Date().toISOString()
export const snake = (v: string) => v.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase())
export function fields(data: Fields, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => Object.hasOwn(data, k)).map((k) => [snake(k), data[k]]))
}
const money = new Set([
  'price',
  'salary_amount',
  'price_at_booking',
  'total_amount',
  'advance_paid',
  'amount',
  'discount_value',
  'min_order_value',
  'bundle_price',
  'advance_amount',
  'remaining_amount',
  'total_paid_amount',
  'outstanding_amount',
])
export function wire(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(wire)
  if (v instanceof Date) return v.toISOString()
  if (v === null || typeof v !== 'object') return v
  return Object.fromEntries(
    Object.entries(v)
      .filter(
        ([k]) =>
          ![
            'password_hash',
            'totp_secret',
            'code_hash',
            'session_version',
            'submission_key',
            'contract_signature',
            'gateway_response',
            'released_link',
          ].includes(k),
      )
      .map(([k, x]) => [
        k.replace(/_([a-z])/g, (_, s) => s.toUpperCase()),
        money.has(k) && x != null ? Number(x) : wire(x),
      ]),
  )
}
