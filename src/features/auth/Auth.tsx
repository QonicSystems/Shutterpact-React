import { studioPhoto } from '../catalog/photography'
import { Brand } from '../../components/Brand'
import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  api,
  setSession,
  useConfig,
  useIdentity,
  read,
  safePath,
  store,
  type Session,
} from '../../services/http'
import { browse, native, origin, secret } from '../../platform'
import { isAdmin, register } from '../../../shared/contracts'
import { Dialog, formData, Notice, useAction, Button } from '../../components/ui'
export const landing = (role?: string) =>
  isAdmin(role) ? '/admin' : role === 'EMPLOYEE' ? '/employee' : '/dashboard'
function encode(buf: Uint8Array) {
  return btoa(String.fromCharCode(...buf))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}
async function google(path: string) {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = encode(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  )
  await secret('oauth', verifier)
  await browse(
    (native ? origin : '') +
      '/oauth2/authorization/google?' +
      new URLSearchParams({ challenge, mobile: String(native), returnUrl: path }),
  )
}
type Captcha = {
  ready: (fn: () => void) => void
  execute: (site: string, args: { action: string }) => Promise<string>
}
async function captcha(site: string | undefined) {
  if (!site) return
  const win = window as Window & { grecaptcha?: Captcha }
  if (!win.grecaptcha)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(site)
      script.onload = () => resolve()
      script.onerror = () => reject(Error('Unable to load verification.'))
      document.head.append(script)
    })
  return new Promise<string>((resolve, reject) =>
    win.grecaptcha!.ready(() => win.grecaptcha!.execute(site, { action: 'signin' }).then(resolve, reject)),
  )
}
export function PasswordForm({ forced = false, onSaved }: { forced?: boolean; onSaved?: () => void }) {
  const { run, error, pending } = useAction()
  return (
    <form
      className="sp-stack"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget,
          { password, confirm } = formData(e)
        void run(async () => {
          if (password !== confirm) throw Error('Passwords must match.')
          await setSession(
            await api<Session>('auth/change-password', 'POST', { newPassword: password, mobile: native }),
          )
          form.reset()
          onSaved?.()
        }, 'Password updated')
      }}
    >
      <label>
        New password
        <input
          name="password"
          type="password"
          minLength={forced ? 8 : 6}
          required
          autoComplete="new-password"
        />
      </label>
      <label>
        Repeat password
        <input name="confirm" type="password" required autoComplete="new-password" />
      </label>
      <Notice>{error}</Notice>
      <button className="btn btn-primary" disabled={pending}>
        Change password
      </button>
    </form>
  )
}
export function ForcedReset() {
  const user = useIdentity((s) => s.user)
  return user?.requiresPasswordReset ? (
    <Dialog title="Choose a new password">
      <PasswordForm forced />
    </Dialog>
  ) : null
}
export default function Auth({ mode }: { mode: 'register' | 'login' | 'admin' | 'oauth' }) {
  const [params, changeParams] = useSearchParams(),
    navigate = useNavigate()
  const registering = mode === 'register',
    admin = mode === 'admin',
    callback = mode === 'oauth'
  const [otp, setOtp] = useState(false),
    [sent, setSent] = useState(false),
    [challenge, setChallenge] = useState(''),
    [mail, setMail] = useState('')
  const { pending, error, run } = useAction(),
    config = useConfig(),
    started = useRef(false)
  const back = safePath(params.get('returnUrl') || read('postLoginRedirect', '', true))
  async function finish(data: Session) {
    if (data.returnUrl) store('postLoginRedirect', safePath(data.returnUrl), true)
    if (data.requiresTwoFactor && data.challenge) {
      setChallenge(data.challenge)
      return
    }
    await setSession(data)
    const path =
      safePath(data.returnUrl) ||
      back ||
      safePath(read('postLoginRedirect', '', true)) ||
      (registering ? '/' : landing(data.role))
    store('postLoginRedirect', null, true)
    navigate(path, { replace: true })
  }
  useEffect(() => {
    if (!callback || started.current) return
    started.current = true
    const code = params.get('code')
    changeParams({}, { replace: true })
    void run(async () => {
      const verifier = await secret('oauth')
      await secret('oauth', null)
      if (!code || !verifier) throw Error('This sign-in link is invalid or has expired.')
      await finish(await api<Session>('auth/exchange', 'POST', { code, verifier }))
    })
  }, [])
  async function requestCode() {
    await api('auth/otp/request', 'POST', {
      email: mail,
      recaptchaToken: await captcha(config.data?.siteKey),
    })
    setSent(true)
  }
  return (
    <main className="wrap auth-screen">
      <img className="print" src={studioPhoto('/images/portraits/fashion.webp')} alt="" />
      <section className="box narrow sp-stack">
        <Brand stacked />
        {admin && <p className="eyebrow">Staff</p>}
        <h1>
          {challenge
            ? 'Two-step verification'
            : registering
              ? 'Create account'
              : callback
                ? 'Google sign-in'
                : admin
                  ? 'Admin sign-in'
                  : 'Welcome back'}
        </h1>
        {params.has('error') && <Notice>Google sign-in failed. Please try again.</Notice>}
        {(!callback || challenge) && (
          <form
            className="sp-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const data = formData(e)
              void run(async () => {
                if (challenge)
                  return finish(
                    await api<Session>('auth/challenge', 'POST', { challenge, code: data.code.trim() }),
                  )
                if (otp && !sent) return requestCode()
                const path = registering
                  ? 'register'
                  : otp
                    ? 'otp/verify'
                    : admin
                      ? 'admin-login'
                      : native
                        ? 'mobile/login'
                        : 'login'
                const payload = registering ? register.parse(data) : data
                await finish(
                  await api<Session>('auth/' + path, 'POST', {
                    ...payload,
                    mobile: native,
                    recaptchaToken: admin ? undefined : await captcha(config.data?.siteKey),
                  }),
                )
              })
            }}
          >
            {challenge ? (
              <label>
                Authenticator or backup code
                <input key="second" name="code" required autoComplete="one-time-code" />
              </label>
            ) : (
              <>
                {registering && (
                  <label>
                    Full name
                    <input name="name" required autoComplete="name" />
                  </label>
                )}
                <label>
                  Email
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                    value={mail}
                    readOnly={sent}
                    onChange={(e) => setMail(e.target.value)}
                  />
                </label>
                {registering && (
                  <label>
                    Phone (optional)
                    <input type="tel" name="phone" autoComplete="tel" />
                  </label>
                )}
                {otp ? (
                  sent && (
                    <label>
                      Six-digit code
                      <input
                        name="code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        required
                        autoComplete="one-time-code"
                      />
                    </label>
                  )
                ) : (
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      minLength={registering ? 8 : 1}
                      required
                      autoComplete={registering ? 'new-password' : 'current-password'}
                    />
                  </label>
                )}
              </>
            )}
            <button className="btn btn-primary" disabled={pending}>
              {pending
                ? 'Please wait…'
                : registering
                  ? 'Create account'
                  : otp && !sent
                    ? 'Email a code'
                    : challenge || otp
                      ? 'Verify code'
                      : 'Sign in'}
            </button>
          </form>
        )}
        <Notice>{error}</Notice>
        {challenge || callback ? (
          <a href={admin ? '/admin/login' : '/auth/login'}>Restart sign-in</a>
        ) : (
          <>
            {!admin && !registering && (
              <Button
                action={() => {
                  setOtp(!otp)
                  setSent(false)
                }}
              >
                {otp ? 'Use password' : 'Sign in with email code'}
              </Button>
            )}
            {sent && (
              <Button action={requestCode} message="New code sent">
                Resend code
              </Button>
            )}
            {!admin && config.data?.google && (
              <Button action={() => google(back)}>Continue with Google</Button>
            )}
            {admin ? (
              <details>
                <summary>Need access?</summary>Contact your super administrator to restore access or reset
                your second factor.
              </details>
            ) : (
              <Link
                to={
                  (registering ? '/auth/login' : '/auth/register') +
                  (back ? '?returnUrl=' + encodeURIComponent(back) : '')
                }
              >
                {registering ? 'Already registered? Sign in' : 'Create an account'}
              </Link>
            )}
          </>
        )}
      </section>
    </main>
  )
}
