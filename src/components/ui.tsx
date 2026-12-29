import {
  Component,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type FormEvent,
} from 'react'
import { X, LoaderCircle } from 'lucide-react'
import { explain, toast, invalidate, useToast, api } from '../services/http'
export const label = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .replace(/-/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
export const date = (s?: string | null) =>
  s
    ? new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'
export const stamp = (s?: string | number | null) =>
  s ? new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
export const formData = (e: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
export function useAction() {
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    busy = useRef(false)
  async function run(fn: () => Promise<unknown>, message?: string) {
    if (busy.current) return
    setError('')
    setPending(true)
    busy.current = true
    try {
      await fn()
      if (message) toast(message)
      return true
    } catch (e) {
      setError(explain(e))
      toast(explain(e), true)
      return false
    } finally {
      setPending(false)
      busy.current = false
    }
  }
  return { run, pending, error }
}
export function Button({
  action,
  children,
  confirm: prompt,
  message,
  variant = 'outline',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  action: () => unknown
  confirm?: string
  message?: string
  variant?: 'primary' | 'outline' | 'danger' | 'plain'
}) {
  const { pending, run } = useAction()
  return (
    <button
      type="button"
      className={'btn btn-' + variant}
      {...props}
      disabled={pending || props.disabled}
      onClick={() => {
        if (!prompt || confirm(prompt)) void run(async () => action(), message)
      }}
    >
      {pending ? <LoaderCircle className="spin" size={17} /> : null}
      {children}
    </button>
  )
}
export async function mutate(path: string, method = 'POST', body?: unknown) {
  const result = await api(path, method, body)
  await invalidate()
  return result
}
export function Status({ value }: { value: string }) {
  return <span className={'sp-status ' + value}>{label(value)}</span>
}
export function Notice({ children }: { children?: ReactNode }) {
  return children ? (
    <div className="sp-error" role="alert">
      {children}
    </div>
  ) : null
}
export function Loading() {
  return (
    <div className="sp-loading" role="status">
      <LoaderCircle className="spin" /> Loading…
    </div>
  )
}
export function Result<T>({
  query,
  children,
  empty = 'Nothing here yet.',
}: {
  query: {
    isPending: boolean
    isError: boolean
    error: Error | null
    data: T | undefined
    refetch: () => unknown
  }
  children: (value: T) => ReactNode
  empty?: ReactNode
}) {
  if (query.isPending) return <Loading />
  if (query.isError || query.data === undefined)
    return (
      <Notice>
        {query.error?.message || 'Unable to load.'} <Button action={query.refetch}>Try again</Button>
      </Notice>
    )
  if (Array.isArray(query.data) && query.data.length === 0) return <div className="sp-empty">{empty}</div>
  return children(query.data)
}
export function Toast() {
  const { message, error } = useToast()
  useEffect(() => {
    const id = setTimeout(() => useToast.setState({ message: '' }), 4300)
    return () => clearTimeout(id)
  }, [message])
  return message ? (
    <button
      role="status"
      className={'sp-toast ' + (error ? 'bad' : '')}
      onClick={() => useToast.setState({ message: '' })}
    >
      {message} <X size={16} />
    </button>
  ) : null
}
export function Dialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close?: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <dialog
      className={wide ? 'sp-modal wide' : 'sp-modal'}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close?.()
      }}
    >
      <div className="sp-stack">
        <div className="sp-row spread">
          <h2>{title}</h2>
          {close && (
            <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
              <X />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
export class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <main className="wrap">
        <h1>This view couldn’t be opened</h1>
        <p>Please reload or return home.</p>
        <Button action={() => location.reload()}>Reload</Button> <a href="/">Home</a>
      </main>
    ) : (
      this.props.children
    )
  }
}
export function Counter({ amount, label: final }: { amount: number; label: string }) {
  const ref = useRef<HTMLElement>(null),
    [text, set] = useState(final)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !amount) return
    let frame = 0
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      const start = performance.now()
      function animate(now: number) {
        const k = Math.min(1, (now - start) / 2000)
        set(
          k === 1
            ? final
            : final.replace(
                /[\d.,]+/,
                (amount * (1 - (1 - k) ** 3)).toLocaleString('en-IN', {
                  maximumFractionDigits: amount % 1 ? 1 : 0,
                }),
              ),
        )
        if (k < 1) frame = requestAnimationFrame(animate)
      }
      frame = requestAnimationFrame(animate)
    })
    io.observe(ref.current!)
    return () => {
      io.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [amount, final])
  return <strong ref={ref}>{text}</strong>
}
export function Missing() {
  return (
    <main className="wrap sp-stack">
      <span className="eyebrow">404</span>
      <h1>Page not found</h1>
      <p>{typeof location !== 'undefined' ? location.pathname : ''}</p>
      <div className="sp-row">
        <a className="btn btn-primary" href="/">
          Home
        </a>
        <a className="btn btn-outline" href="/dashboard">
          Dashboard
        </a>
      </div>
    </main>
  )
}
