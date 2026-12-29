import { createCipheriv, createDecipheriv, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { cfg } from './config/env'
import { byId, check, fail, find, query, insert, type User, type Fields } from './db'
import { isAdmin, isCrew } from '../../shared/contracts'
const key = Buffer.from(cfg.ENCRYPTION_KEY, 'hex')
const jwtKey = Buffer.from(cfg.JWT_SECRET)
export const random = () => randomBytes(32).toString('base64url')
export const digest = (v: string) => createHash('sha256').update(v).digest('hex')
export const same = (a: string, b: string) =>
  !!a && !!b && timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
export function seal(s: string) {
  const salt = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, salt)
  const data = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()])
  return Buffer.concat([salt, cipher.getAuthTag(), data]).toString('base64')
}
export function open(s: string) {
  const value = Buffer.from(s, 'base64'),
    decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12))
  decipher.setAuthTag(value.subarray(12, 28))
  return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString()
}
export function access(u: User) {
  return new SignJWT({ v: u.session_version, limited: u.requires_password_reset })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setSubject(u.id)
    .setIssuer('shutterpact')
    .setAudience('client')
    .setExpirationTime(cfg.ACCESS_TTL_SECONDS + 's')
    .sign(jwtKey)
}
export async function authorize(header: string | undefined, policy: string, path: string) {
  if (policy === 'public') return undefined
  const token = header?.match(/^Bearer (\S+)$/)?.[1]
  if (!token) fail('Please sign in.', 401)
  const { payload } = await jwtVerify(token, jwtKey, {
    issuer: 'shutterpact',
    audience: 'client',
    algorithms: ['HS256'],
  }).catch(() => fail('Session expired', 401))
  const u = await find('users', 'where id=$1 and active', [payload.sub])
  check(u && payload.v === u.session_version, 'Session expired', 401)
  if (u.requires_password_reset || payload.limited)
    check(['/api/auth/me', '/api/auth/change-password'].includes(path), 'Password change required')
  if (policy === 'admin') check(isAdmin(u.role))
  if (policy === 'super') check(u.role === 'SUPER_ADMIN')
  if (policy === 'crew') check(isCrew(u.role))
  return u
}
export async function invalidate(userId: string) {
  await query('update users set session_version=session_version+1 where id=$1', [userId])
  await query('update refresh_token set revoked=true where user_id=$1', [userId])
  await query("delete from handoff where payload->>'userId'=$1", [userId])
  return byId('users', userId)
}
export async function issueTicket(purpose: string, payload: Fields, seconds = 120) {
  const code = random()
  await insert('handoff', {
    id: digest(code),
    purpose,
    payload,
    expires_at: new Date(Date.now() + seconds * 1000),
  })
  return code
}
export async function redeem(purpose: string, code: string) {
  const [t] = await query<{ payload: Fields }>(
    'delete from handoff where id=$1 and purpose=$2 and expires_at>now() returning payload',
    [digest(code), purpose],
  )
  return t?.payload ?? fail('This link is invalid or expired.', 401)
}
export function localPath(path: unknown, defaultPath = '/') {
  if (typeof path !== 'string' || !/^\/(?![\\/])/.test(path)) return defaultPath
  const parsed = new URL(path, cfg.PUBLIC_ORIGIN)
  return parsed.origin === cfg.PUBLIC_ORIGIN ? parsed.pathname + parsed.search + parsed.hash : defaultPath
}
