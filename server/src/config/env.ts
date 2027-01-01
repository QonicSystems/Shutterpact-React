import { config } from 'dotenv'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
export const root = existsSync('server/src') ? 'server' : '.'
config({ path: root + '/.env', quiet: true })
// Vercel supplies credentials at runtime. Keep them out of the image and browser builds.
for (const prefix of ['GOOGLE_SERVICE_ACCOUNT', 'GOOGLE_PHOTO_SERVICE_ACCOUNT', 'GOOGLE_DRIVE_READER']) {
  const raw = process.env[prefix + '_JSON']
  if (!raw || process.env[prefix + '_FILE']) continue
  const credential = join(mkdtempSync(join(tmpdir(), 'sp-google-')), 'account.json')
  writeFileSync(credential, raw, { mode: 0o600 })
  process.env[prefix + '_FILE'] = credential
}
const env = z
  .object({
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(32),
    ENCRYPTION_KEY: z.string().regex(/^[a-f0-9]{64}$/i),
    NODE_ENV: z.enum(['production', 'development', 'test']).default('development'),
    BUSINESS_ZONE: z.string().default('Asia/Kolkata'),
    PORT: z.coerce.number().int().default(4100),
    PUBLIC_ORIGIN: z.url().transform((s) => new URL(s).origin),
    PAYMENT_MODE: z.enum(['disabled', 'mock', 'simulator', 'paytm']).default('disabled'),
    ACCESS_TTL_SECONDS: z.coerce.number().positive().default(3600),
    REFRESH_DAYS: z.coerce.number().positive().default(30),
    OTP_EXPIRY_MINUTES: z.coerce.number().positive().default(10),
    OTP_MAX_ATTEMPTS: z.coerce.number().positive().default(5),
    MAX_REVISIONS: z.coerce.number().int().nonnegative().default(2),
    SWEEP_MS: z.coerce.number().positive().default(60000),
    REMINDER_HOUR: z.coerce.number().int().min(0).max(23).default(9),
  })
  .parse(process.env)
export const cfg = { ...process.env, ...env }
export const production = cfg.NODE_ENV === 'production'
if (
  production &&
  (['mock', 'simulator'].includes(cfg.PAYMENT_MODE) || !cfg.PUBLIC_ORIGIN.startsWith('https://'))
)
  throw Error('Production requires HTTPS and a live or disabled gateway')
export const origins = [
  cfg.PUBLIC_ORIGIN,
  ...(process.env.ALLOWED_ORIGINS || '').split(',').filter(Boolean),
]
export const get = (key: string) => process.env[key]?.trim() || ''
export const ready = (...keys: string[]) => keys.every((k) => get(k))
