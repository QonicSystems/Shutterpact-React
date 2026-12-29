import { useQuery, QueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { base, native, secret, saveFile } from '../platform'
import { profile, type Profile } from '../../shared/contracts'
export const cache = new QueryClient({
  defaultOptions: { queries: { staleTime: 15000, retry: false, refetchOnWindowFocus: false } },
})
export const useIdentity = create<{ user?: Profile; loading: boolean }>(() => ({ loading: true }))
export const useToast = create<{ message: string; error: boolean }>(() => ({ message: '', error: false }))
export function toast(message: string, error = false) {
  useToast.setState({ message, error })
}
export function explain(e: unknown) {
  return e instanceof Error ? e.message : 'Could not complete that action.'
}
export type Session = Profile & {
  accessToken: string
  refreshToken?: string
  challenge?: string
  requiresTwoFactor?: boolean
  returnUrl?: string
}
let token = '',
  renewing: Promise<boolean> | null = null,
  epoch = 0
export function safePath(path?: string | null) {
  if (!path || !/^\/(?![\\/])/.test(path)) return ''
  const url = new URL(path, location.origin)
  return url.origin === location.origin ? url.pathname + url.search + url.hash : ''
}
export function read<T>(key: string, fallback: T, tab = false): T {
  try {
    return JSON.parse((tab ? sessionStorage : localStorage).getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function store(key: string, value: unknown, tab = false) {
  try {
    const target = tab ? sessionStorage : localStorage
    if (value === null) target.removeItem(key)
    else target.setItem(key, JSON.stringify(value))
  } catch {
    toast('Storage unavailable. This change will only last for this visit.', true)
  }
}
export async function setSession(session: Session) {
  const u = profile.parse(session)
  const old = useIdentity.getState().user?.id || read<string>('spIdentity', '')
  if (old && old !== u.id) {
    cache.clear()
    store('spBell:' + old, null)
    store('shutterpactCheckout', null, true)
    store('lastBooking', null, true)
    if (native) await secret('draft', null)
  }
  token = session.accessToken
  if (native && session.refreshToken) await secret('refresh', session.refreshToken)
  store('spIdentity', u.id)
  useIdentity.setState({ user: u, loading: false })
}
async function refresh() {
  const version = epoch
  const perform = async () => {
    if (epoch !== version) return false
    try {
      const res = await fetch(base + '/api/auth/' + (native ? 'mobile/' : '') + 'refresh', {
        credentials: 'include',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(native ? { refreshToken: await secret('refresh') } : {}),
      })
      if (!res.ok || epoch !== version) return false
      const s = (await res.json()) as Session
      if (!s.email) {
        const me = await fetch(base + '/api/auth/me', {
          headers: { Authorization: 'Bearer ' + s.accessToken },
        })
        if (!me.ok) return false
        Object.assign(s, await me.json())
      }
      await setSession(s)
      return true
    } catch {
      return false
    }
  }
  renewing ??= (
    navigator.locks ? navigator.locks.request('shutterpact.session', perform).then(Boolean) : perform()
  ).finally(() => {
    renewing = null
  })
  return renewing
}
export async function bootstrap() {
  store('shutterpactUser', null)
  store('shutterpactNotifications', null)
  if ((native && (await secret('refresh'))) || (!native && read('spIdentity', ''))) await refresh()
  useIdentity.setState({ loading: false })
}
export async function signOut() {
  epoch++
  const id = useIdentity.getState().user?.id
  const payload = native ? { refreshToken: await secret('refresh') } : {}
  token = ''
  useIdentity.setState({ user: undefined, loading: false })
  cache.clear()
  for (const k of ['spIdentity', 'shutterpactCart', 'spBell:' + id]) store(k, null)
  for (const k of ['shutterpactCheckout', 'lastBooking', 'postLoginRedirect']) store(k, null, true)
  if (native) {
    await secret('refresh', null)
    await secret('draft', null)
  }
  await fetch(base + '/api/auth/logout', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    signal: AbortSignal.timeout(4000),
  }).catch(() => {})
  location.assign('/')
}
export async function request(path: string, init: RequestInit = {}) {
  const send = () =>
    fetch(base + '/api/' + path, {
      ...init,
      credentials: 'include',
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...init.headers },
      signal: init.signal || AbortSignal.timeout(30000),
    })
  let res = await send()
  if (
    res.status === 401 &&
    token &&
    !/^auth\/(login|mobile|admin-login|otp|challenge|register|exchange)/.test(path)
  ) {
    if (await refresh()) res = await send()
    else {
      token = ''
      useIdentity.setState({ user: undefined })
      cache.clear()
    }
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string; error?: string } | null
    throw Error(data?.message || data?.error || 'Request failed (' + res.status + ')')
  }
  return res
}
export async function api<T = unknown>(
  path: string,
  method = 'GET',
  body?: unknown,
  options: RequestInit = {},
): Promise<T> {
  const r = await request(path, {
    ...options,
    method,
    ...(body !== undefined
      ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...options.headers } }
      : {}),
  })
  const text = await r.text()
  return (text ? JSON.parse(text) : undefined) as T
}
export function useData<T>(
  path: string,
  enabled = true,
  interval?: number,
  headers?: Record<string, string>,
) {
  const id = useIdentity((s) => s.user?.id)
  return useQuery<T>({
    queryKey: [path, id],
    queryFn: ({ signal }) => api<T>(path, 'GET', undefined, { signal, headers }),
    enabled: !!path && enabled,
    refetchInterval: interval,
  })
}
export function invalidate() {
  return cache.invalidateQueries()
}
export async function download(path: string, filename: string) {
  await saveFile(await (await request(path)).blob(), filename)
}
export type Config = {
  paymentMode: string
  google: boolean
  siteKey: string
  whatsapp: string
  today: string
  maxRevisions: number
}
export const useConfig = () => useData<Config>('config/public')
