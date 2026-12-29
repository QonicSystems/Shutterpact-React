import { hash, compare } from 'bcryptjs'
import { randomInt, randomBytes, createHash } from 'node:crypto'
import { OAuth2Client } from 'google-auth-library'
import { TOTP, Secret } from 'otpauth'
import { z } from 'zod'
import { controller, type Ctx } from '../../http/controller'
import {
  query,
  first,
  insert,
  find,
  list,
  update,
  byId,
  transaction,
  check,
  fail,
  fields,
  lock,
  type User,
  type Fields,
} from '../../db'
import { cfg, get, ready } from '../../config/env'
import {
  random,
  access,
  digest,
  open,
  seal,
  issueTicket,
  redeem,
  invalidate,
  localPath,
  same,
} from '../../security'
import { email, register, isAdmin, name, phone } from '../../../../shared/contracts'
import { email as sendMail } from '../../jobs/events'
export function profile(u: User) {
  const {
    id,
    name,
    email,
    phone,
    role,
    address,
    city,
    state,
    pincode,
    avatar,
    totp_enabled,
    requires_password_reset,
  } = u
  return {
    id,
    userId: id,
    name,
    email,
    phone,
    role,
    address,
    city,
    state,
    pincode,
    avatar,
    totp_enabled,
    requires_password_reset,
  }
}
export async function uniquePhone(value: string | null | undefined, id?: string) {
  if (!value) return
  const normalized = phone.parse(value).replace(/\D/g, '').slice(-10)
  await lock('phone:' + normalized)
  check(
    !(await first(
      "select id from users where right(regexp_replace(phone,'[^0-9]','','g'),10)=$1 and id is distinct from $2",
      [normalized, id],
    )),
    'Phone number already exists.',
    409,
  )
}
const cookie = {
  httpOnly: true,
  secure: cfg.PUBLIC_ORIGIN.startsWith('https:'),
  sameSite: 'strict' as const,
  path: '/api/auth',
}
async function session(c: Ctx, u: User, mobile = false) {
  check(u.active, 'Account is inactive', 403)
  const token = random()
  await insert('refresh_token', {
    user_id: u.id,
    token: digest(token),
    expires_at: new Date(Date.now() + cfg.REFRESH_DAYS * 86400000),
  })
  if (!mobile) c.res.setCookie('refresh_token', token, { ...cookie, maxAge: cfg.REFRESH_DAYS * 86400 })
  return { ...profile(u), accessToken: await access(u), refreshToken: mobile ? token : null }
}
async function rotate(c: Ctx, mobile = false) {
  const token = String((!mobile && c.req.cookies.refresh_token) || c.body.refreshToken || '')
  const response = await transaction(async () => {
    const t = await find('refresh_token', 'where token=$1 for update', [digest(token)])
    if (!t || Date.parse(t.expires_at) < Date.now()) return
    if (t.revoked) {
      await invalidate(t.user_id)
      return
    }
    await update('refresh_token', t.id, { revoked: true })
    return session(c, await byId('users', t.user_id), mobile)
  })
  return response ?? fail('Your session expired. Please sign in.', 401)
}
async function captcha(c: Ctx) {
  if (!get('RECAPTCHA_SECRET')) return
  const params = new URLSearchParams({
    response: String(c.body.recaptchaToken || ''),
    secret: get('RECAPTCHA_SECRET'),
  })
  const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    body: params,
    signal: AbortSignal.timeout(8000),
  })
  const verdict = (await response.json()) as { success: boolean; score: number; hostname: string }
  check(
    verdict.success && verdict.score >= 0.5 && verdict.hostname === new URL(cfg.PUBLIC_ORIGIN).hostname,
    'Verification failed. Please try again.',
    400,
  )
}
const attempts = new Map<string, { first: number; count: number }>()
function attempt(key: string) {
  let row = attempts.get(key)
  if (!row || Date.now() - row.first > 900000) {
    row = { first: Date.now(), count: 0 }
    attempts.set(key, row)
  }
  check(row.count < 5, 'Too many attempts. Try again in 15 minutes.', 429)
  row.count++
}
function authenticator(u: User, secret: string) {
  return new TOTP({
    issuer: 'ShutterPact',
    label: u.email,
    secret: Secret.fromBase32(secret),
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  })
}
async function verifySecond(u: User, code: string) {
  if (u.totp_secret && authenticator(u, open(u.totp_secret)).validate({ token: code, window: 1 }) !== null)
    return
  for (const item of await list('user_backup_code', 'where user_id=$1 and not used', [u.id])) {
    if (
      (await compare(code, item.code_hash)) &&
      (await first('update user_backup_code set used=true where id=$1 and not used returning id', [
        item.id,
      ]))
    )
      return
  }
  fail('Invalid authenticator or recovery code.', 400)
}
async function codes(u: User) {
  const values = Array.from({ length: 10 }, () => randomBytes(6).toString('hex'))
  await query('delete from user_backup_code where user_id=$1', [u.id])
  for (const value of values)
    await insert('user_backup_code', { user_id: u.id, code_hash: await hash(value, 10) })
  return { backupCodes: values }
}
async function finish(c: Ctx, u: User, mobile: boolean) {
  check(u.active, 'Account inactive')
  if (u.totp_enabled) {
    if (c.body.totpCode) await verifySecond(u, String(c.body.totpCode))
    else
      return { requiresTwoFactor: true, challenge: await issueTicket('mfa', { userId: u.id, mobile }, 300) }
  }
  return session(c, u, mobile)
}
async function login(c: Ctx, admin = false, mobile = false) {
  const address = email.parse(c.body.email),
    key = (admin ? 'admin:' : 'login:') + address
  if (!admin) await captcha(c)
  attempt(key)
  const u = await find('users', 'where lower(email)=$1 and active', [address])
  check(
    u?.password_hash && (await compare(String(c.body.password || ''), u.password_hash)),
    'Incorrect email or password',
    401,
  )
  if (admin) check(isAdmin(u.role), 'Administrators only.')
  const result = await finish(c, u, mobile || c.body.mobile === true)
  attempts.delete(key)
  return result
}
const auth = controller('identity/auth', {
  register: async (c) => {
    await captcha(c)
    const dto = register.parse(c.body)
    return transaction(async () => {
      await uniquePhone(dto.phone)
      const u = await insert('users', {
        name: dto.name,
        email: dto.email,
        phone: dto.phone || null,
        password_hash: await hash(dto.password, 12),
        role: 'CUSTOMER',
      })
      return session(c, u, c.body.mobile === true)
    })
  },
  login: (c) => login(c),
  mobileLogin: (c) => login(c, false, true),
  adminLogin: (c) => login(c, true),
  requestOtp: async (c) => {
    await captcha(c)
    const address = email.parse(c.body.email)
    attempt('otp:' + address)
    check(
      await find('users', 'where lower(email)=$1 and active', [address]),
      'No active account for this email.',
      404,
    )
    check(ready('MAIL_USERNAME', 'MAIL_PASSWORD'), 'Email sign-in is unavailable. Use your password.', 503)
    const code = String(randomInt(100000, 1000000))
    await transaction(async () => {
      await lock('otp:' + address)
      await query('update email_otp set used=true where email=$1', [address])
      await insert('email_otp', {
        email: address,
        code_hash: await hash(code, 10),
        expires_at: new Date(Date.now() + cfg.OTP_EXPIRY_MINUTES * 60000),
      })
      await sendMail(
        address,
        'ShutterPact sign-in code',
        'Your sign-in code is ' + code + '. Valid for ' + cfg.OTP_EXPIRY_MINUTES + ' minutes.',
      )
    })
    return { status: 'sent' }
  },
  verifyOtp: async (c) => {
    await captcha(c)
    const address = email.parse(c.body.email)
    const result = await transaction(async () => {
      const otp = await find(
        'email_otp',
        'where email=$1 and not used order by created_at desc limit 1 for update',
        [address],
      )
      check(otp && Date.parse(otp.expires_at) > Date.now(), 'Request a fresh code.', 400)
      check(otp.attempt_count < cfg.OTP_MAX_ATTEMPTS, 'Too many attempts. Request a new code.', 429)
      if (!(await compare(String(c.body.code || ''), otp.code_hash))) {
        await update('email_otp', otp.id, { attempt_count: otp.attempt_count + 1 })
        return
      }
      await update('email_otp', otp.id, { used: true })
      const u = await find('users', 'where lower(email)=$1 and active', [address])
      check(u)
      return finish(c, u, c.body.mobile === true)
    })
    return result ?? fail('Incorrect code')
  },
  challenge: async (c) => {
    const data = await redeem('mfa', String(c.body.challenge))
    const u = await byId('users', data.userId)
    attempt('mfa:' + u.id)
    await verifySecond(u, String(c.body.code))
    attempts.delete('mfa:' + u.id)
    return session(c, u, data.mobile === true)
  },
  me: ({ user }) => profile(user),
  twofaStatus: ({ user }) => ({ enabled: user.totp_enabled }),
  twofaSetup: async ({ user }) => {
    check(!user.totp_enabled, 'Already enabled', 409)
    const otp = authenticator(user, new Secret({ size: 20 }).base32)
    await update('users', user.id, { totp_secret: seal(otp.secret.base32) })
    return { secret: otp.secret.base32, otpauthUri: otp.toString() }
  },
  twofaEnable: ({ user, body }) =>
    transaction(async () => {
      check(!user.totp_enabled && user.totp_secret, 'Start setup first', 400)
      await verifySecond(user, String(body.code))
      await update('users', user.id, { totp_enabled: true })
      return { enabled: true, ...(await codes(user)) }
    }),
  twofaDisable: ({ user, body }) =>
    transaction(async () => {
      await verifySecond(user, String(body.code))
      await resetTwoFactor(user.id)
      return { enabled: false }
    }),
  twofaRegenCodes: ({ user }) =>
    transaction(async () => {
      check(user.totp_enabled)
      return codes(user)
    }),
  updateProfile: ({ user, body }) =>
    transaction(async () => {
      const data = z
        .object({
          name,
          phone: phone.nullish().or(z.literal('')),
          address: z.string().max(1200).nullish(),
          city: name.nullish().or(z.literal('')),
          state: name.nullish().or(z.literal('')),
          pincode: z.string().max(15).nullish(),
          avatar: z
            .string()
            .max(700000)
            .regex(/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/)
            .nullish()
            .or(z.literal('')),
        })
        .parse(body)
      await uniquePhone(data.phone, user.id)
      return profile(await update('users', user.id, fields(data, Object.keys(data))))
    }),
  changePassword: (c) =>
    transaction(async () => {
      const password = z
        .string()
        .min(c.user.requires_password_reset ? 8 : 6)
        .max(72)
        .parse(c.body.newPassword)
      await update('users', c.user.id, {
        password_hash: await hash(password, 12),
        requires_password_reset: false,
      })
      return session(c, await invalidate(c.user.id), c.body.mobile === true)
    }),
  refresh: (c) => rotate(c),
  mobileRefresh: (c) => rotate(c, true),
  logout: async ({ req, res, body }) => {
    await query('update refresh_token set revoked=true where token=$1', [
      digest(req.cookies.refresh_token || String(body.refreshToken || '')),
    ])
    res.clearCookie('refresh_token', cookie)
    return { status: 'logged out' }
  },
  google: () => ({ url: '/oauth2/authorization/google' }),
})
export async function resetTwoFactor(id: string) {
  await update('users', id, { totp_enabled: false, totp_secret: null })
  await query('delete from user_backup_code where user_id=$1', [id])
}
const oauth = () =>
  new OAuth2Client(
    get('GOOGLE_CLIENT_ID'),
    get('GOOGLE_CLIENT_SECRET'),
    cfg.PUBLIC_ORIGIN + '/login/oauth2/code/google',
  )
const google = controller('identity/google', {
  start: async ({ q, res }) => {
    check(ready('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'), 'Google sign-in is unavailable', 503)
    const nonce = random(),
      browser = random()
    const state = await issueTicket(
      'oauth',
      {
        nonce,
        browser: digest(browser),
        challenge: z
          .string()
          .regex(/^[\w-]{43}$/)
          .parse(q.challenge),
        returnUrl: localPath(q.returnUrl, ''),
        mobile: q.mobile === 'true',
      },
      600,
    )
    res.setCookie('oauth_browser', browser, {
      ...cookie,
      sameSite: 'lax',
      path: '/login/oauth2/code/google',
      maxAge: 600,
    })
    const opts = { scope: ['email', 'profile', 'openid'], state, nonce }
    return res.status(302).redirect(oauth().generateAuthUrl(opts))
  },
  callback: async ({ q, res, req }) => {
    try {
      const data = await redeem('oauth', q.state)
      check(same(String(data.browser), digest(req.cookies.oauth_browser || '')))
      res.clearCookie('oauth_browser', { path: '/login/oauth2/code/google' })
      const client = oauth(),
        result = await client.getToken(q.code)
      const identity = (
        await client.verifyIdToken({ idToken: result.tokens.id_token!, audience: get('GOOGLE_CLIENT_ID') })
      ).getPayload()
      check(
        identity?.email_verified && identity.email && (identity as unknown as Fields).nonce === data.nonce,
      )
      const address = identity.email.toLowerCase()
      let u = await find('users', 'where lower(email)=$1', [address])
      check(!u || (u.active && (!u.google_id || u.google_id === identity.sub)))
      if (!u)
        u = await insert('users', {
          email: address,
          name: identity.name || address,
          google_id: identity.sub,
          role: 'CUSTOMER',
        })
      else if (!u.google_id) await update('users', u.id, { google_id: identity.sub })
      const code = await issueTicket('google', { userId: u.id, ...data })
      return res.status(302).redirect(cfg.PUBLIC_ORIGIN + '/oauth2/redirect?code=' + code)
    } catch {
      return res.status(302).redirect(cfg.PUBLIC_ORIGIN + '/auth/login?error=google')
    }
  },
  exchange: async (c) => {
    const data = await redeem('google', String(c.body.code))
    check(
      same(
        String(data.challenge),
        createHash('sha256').update(String(c.body.verifier)).digest('base64url'),
      ),
    )
    return {
      ...(await finish(c, await byId('users', data.userId), data.mobile === true)),
      returnUrl: data.returnUrl,
    }
  },
})
export default [auth, google]
