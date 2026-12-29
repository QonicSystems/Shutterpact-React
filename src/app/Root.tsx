import { useEffect, useRef, useState, lazy, Suspense, type ReactNode } from 'react'
import { Routes, Route, Link, NavLink, useLocation, useNavigate, Navigate, useParams } from 'react-router'
import { Brand } from '../components/Brand'
import { Menu, X, ShoppingBag, LogOut } from 'lucide-react'
import { isAdmin, isCrew } from '../../shared/contracts'
import { bootstrap, api, read, store, signOut, invalidate, useIdentity, toast } from '../services/http'
import { android, native, origin } from '../platform'
import { Boundary, Button, Toast, Missing, Loading } from '../components/ui'
import { AppShell, useAppMode } from './AppShell'
import Home, { AppHome } from '../features/marketing/Home'
import Careers from '../features/careers/Careers'
import Privacy from '../features/legal/Privacy'
import Terms from '../features/legal/Terms'
import Refund from '../features/legal/Refund'
import { Portfolio, Team } from '../features/portfolio/Public'
import { useCatalogUpdates } from '../features/catalog/useCatalogUpdates'
import Catalog, { ServiceDetail } from '../features/catalog/Catalog'
import Auth, { ForcedReset, landing } from '../features/auth/Auth'
import { useCart, loadCart } from '../features/cart/store'
import Checkout, { Confirmation } from '../features/checkout/Checkout'
import { Balance, Simulator, MyPayments } from '../features/payments/Payments'
import { Assistant, Inbox } from './Live'
const Dashboard = lazy(() => import('../features/bookings/Dashboard'))
const Account = lazy(() => import('../features/account/Account'))
const Workspace = lazy(() => import('../features/employee/Workspace'))
const Admin = lazy(() => import('../features/admin/Admin'))
interface InstallEvent extends Event {
  prompt: () => Promise<void>
}
function Install() {
  const [event, set] = useState<InstallEvent>()
  useEffect(() => {
    const offer = (e: Event) => {
      e.preventDefault()
      set(e as InstallEvent)
    }
    const clear = () => set(undefined)
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', clear)
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', clear)
    }
  }, [])
  return event ? (
    <Button
      action={async () => {
        try {
          await event.prompt()
        } finally {
          set(undefined)
        }
      }}
    >
      Install app
    </Button>
  ) : null
}
function Header() {
  const root = useRef<HTMLElement>(null),
    [profile, toggle] = useState(false),
    [scrolled, shadow] = useState(false)
  const { pathname, search } = useLocation(),
    [open, set] = useState(false),
    user = useIdentity((s) => s.user),
    count = useCart((s) => s.items.reduce((n, x) => n + x.quantity, 0))
  const signIn =
    count && ['/cart', '/book'].includes(pathname)
      ? '/auth/login?returnUrl=' + encodeURIComponent(pathname + search)
      : '/auth/login'
  useEffect(() => {
    set(false)
    toggle(false)
  }, [pathname, search])
  useEffect(() => {
    const outside = (e: Event) => {
      const target = e.target as Element
      if (!target.closest('.menu-toggle,.nav-links')) set(false)
      if (!target.closest('.profile-links,.sp-profile')) toggle(false)
    }
    const scroll = () => shadow(window.scrollY >= 30)
    window.addEventListener('scroll', scroll, { passive: true })
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('scroll', scroll)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        set(false)
        toggle(false)
      }
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <header ref={root} className={'site-header' + (scrolled ? ' scrolled' : '')}>
      <Link className="brand" to="/">
        <Brand />
      </Link>
      <nav aria-label="Main" className={'nav-links ' + (open ? 'open' : '')} onClick={() => set(false)}>
        <NavLink to="/">Home</NavLink>
        {['Services', 'Portfolio', 'Team', 'Careers'].map((x) => (
          <NavLink key={x} to={'/' + x.toLowerCase()}>
            {x}
          </NavLink>
        ))}
        {user && <NavLink to={landing(user.role)}>Dashboard</NavLink>}
        {isAdmin(user?.role) && <NavLink to="/employee">Crew</NavLink>}
      </nav>
      <div className="header-actions">
        <Link aria-label={'Cart, ' + count + ' items'} className="icon-btn" to="/cart">
          <ShoppingBag size={20} />
          {count > 0 && <b>{count}</b>}
        </Link>
        {user ? (
          <>
            <Inbox key={user.id} id={user.id} />
            <button
              aria-expanded={profile}
              aria-label="Profile"
              className="icon-btn sp-profile"
              onClick={() => {
                toggle(!profile)
                set(false)
              }}
            >
              {user.avatar ? (
                <img src={user.avatar} alt="" />
              ) : (
                <b>{user.name.slice(0, 1).toUpperCase()}</b>
              )}
              <span>{user.name.split(' ')[0]}</span>
            </button>
            {profile && (
              <div className="box sp-stack profile-links" onClick={() => toggle(false)}>
                <strong>{user.email}</strong>
                <Link to="/dashboard/account">Account</Link>
                <Link to="/dashboard">My bookings</Link>
                <Link to="/dashboard/payments">Payments</Link>
                {isAdmin(user.role) && <Link to="/admin">Administration</Link>}
                {isCrew(user.role) && <Link to="/employee">My assignments</Link>}
                <Button action={signOut}>
                  <LogOut size={16} /> Sign out
                </Button>
              </div>
            )}
          </>
        ) : (
          <Link className="btn btn-primary" to={signIn}>
            Sign in
          </Link>
        )}
        <button
          className="menu-toggle"
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => {
            set(!open)
            toggle(false)
          }}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
function Guard({ role, children }: { role?: 'admin' | 'crew'; children: ReactNode }) {
  const { user, loading } = useIdentity(),
    loc = useLocation()
  if (loading) return <Loading />
  if (!user)
    return (
      <Navigate
        replace
        to={
          (role === 'admin' ? '/admin/login' : '/auth/login') +
          '?returnUrl=' +
          encodeURIComponent(loc.pathname + loc.search)
        }
      />
    )
  if ((role === 'admin' && !isAdmin(user.role)) || (role === 'crew' && !isCrew(user.role)))
    return <Navigate replace to={landing(user.role)} />
  if (user.requiresPasswordReset) return null
  return children
}
function Customer() {
  const { id } = useParams()
  return (
    <main className="wrap sp-stack">
      <nav className="sp-tabs">
        <NavLink end to="/dashboard">
          Bookings
        </NavLink>
        <NavLink to="/dashboard/payments">Payments</NavLink>
        <NavLink to="/dashboard/account">Account</NavLink>
      </nav>
      <Routes>
        <Route index element={<Dashboard />} />
        <Route path="account" element={<Account />} />
        <Route path="payments" element={<MyPayments />} />
        <Route path="bookings/:id" element={<Dashboard />} />
        <Route path="bookings/:id/payment" element={<PaymentPage key={id} />} />
        <Route path="*" element={<Missing />} />
      </Routes>
    </main>
  )
}
function PaymentPage() {
  return <Balance id={useParams().id!} />
}
function useNavigation() {
  const { pathname, hash } = useLocation(),
    go = useNavigate()
  useEffect(() => {
    const id = read('spVisitor', '') || crypto.randomUUID()
    store('spVisitor', id)
    void api('visits', 'POST', { path: pathname, visitorId: id }).catch(() => {})
    if (hash) requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView())
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash])
  useEffect(() => {
    const wake = () => {
      if (!document.hidden) void invalidate()
    }
    const sync = (e: StorageEvent) => {
      if (e.key === 'shutterpactCart') loadCart()
      if (e.key === 'spIdentity' && e.newValue !== e.oldValue) location.reload()
    }
    window.addEventListener('storage', sync)
    const offline = () => toast('You’re offline. Reconnect to save changes.', true)
    window.addEventListener('offline', offline)
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    const listeners: Promise<{ remove: () => Promise<void> }>[] = []
    if (native) {
      const handle = ({ url }: { url: string }) => {
        const u = new URL(url)
        if (
          u.origin !== origin ||
          !/^\/(oauth2\/redirect|dashboard\/bookings\/|book\/confirmation|cart)/.test(u.pathname)
        )
          return
        void import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => {})
        go(u.pathname + u.search, { replace: true })
        wake()
      }
      // Keep the module in the promise. The native App proxy treats "then" as a plugin call.
      const app = import('@capacitor/app')
      void app
        .then(({ App }) => App.getLaunchUrl())
        .then((u) => {
          if (u) handle(u)
        })
        .catch(() => toast('Could not open the incoming link.', true))
      listeners.push(
        app.then(({ App }) => App.addListener('appUrlOpen', handle)),
        app.then(({ App }) =>
          App.addListener('appStateChange', ({ isActive }) => {
            if (isActive) wake()
          }),
        ),
      )
      if (android) {
        listeners.push(
          app.then(({ App }) =>
            App.addListener('backButton', (e) => {
              const dialog = document.querySelector('dialog[open]')
              const menu = document.querySelector<HTMLButtonElement>(
                '.site-header button[aria-expanded="true"]',
              )
              if (dialog) dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
              else if (menu) menu.click()
              // Android may skip entries created via pushState when reporting canGoBack.
              else if (history.state?.idx > 0 || e.canGoBack) history.back()
              else if (location.pathname !== '/') go('/', { replace: true })
              else void App.minimizeApp()
            }),
          ),
        )
      }
    }
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
      for (const l of listeners) void l.then((s) => s.remove())
    }
  }, [])
}
export default function Root() {
  const { pathname } = useLocation()
  useEffect(() => {
    loadCart()
    if (native) {
      // The native splash has a timeout if the web view cannot start.
      void import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide())
        .catch(() => toast('The launch screen could not be dismissed.', true))
    }
    void bootstrap().catch(() => useIdentity.setState({ loading: false }))
  }, [])
  useNavigation()
  useCatalogUpdates(['/', '/services', '/admin/services'].includes(pathname))
  const app = useAppMode()
  return (
    <div className={app ? 'app-shell ' + (android ? 'is-android' : 'is-ios') : 'web-shell'}>
      {app ? <AppShell /> : <Header />}
      <Boundary key={pathname}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={app ? <AppHome /> : <Home />} />
            <Route path="/services" element={<Catalog />} />
            <Route path="/services/:slug" element={<ServiceDetail />} />
            <Route path="/careers" element={<Careers />} />
            <Route path="/team" element={<Team />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/refund" element={<Refund />} />
            <Route path="/auth/login" element={<Auth mode="login" />} />
            <Route path="/auth/register" element={<Auth mode="register" />} />
            <Route path="/admin/login" element={<Auth mode="admin" />} />
            <Route path="/oauth2/redirect" element={<Auth mode="oauth" />} />
            <Route path="/cart" element={<Checkout />} />
            <Route path="/book" element={<Checkout />} />
            <Route path="/book/confirmation" element={<Confirmation />} />
            <Route path="/payment/paytm-sim" element={<Simulator />} />
            <Route
              path="/dashboard/*"
              element={
                <Guard>
                  <Customer />
                </Guard>
              }
            />
            {['/employee', '/employee/events/:id'].map((path) => (
              <Route
                key={path}
                path={path}
                element={
                  <Guard role="crew">
                    <Workspace />
                  </Guard>
                }
              />
            ))}
            <Route
              path="/admin/*"
              element={
                <Guard role="admin">
                  <Admin />
                </Guard>
              }
            />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </Boundary>
      {!app && (
        <footer className="sp-row spread sp-footer">
          <Link className="brand" to="/">
            <Brand />
          </Link>
          <div className="sp-row">
            <Install />
            <Link to="/services">Services</Link>
            <Link to="/careers">Careers</Link>
            <Link to="/portfolio">Portfolio</Link>
            <Link to="/book">Book</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/refund">Refund policy</Link>
            <Link to="/admin/login">Staff</Link>
          </div>
        </footer>
      )}
      {!app && !/^\/(admin|employee|payment)/.test(pathname) && <Assistant />}
      <ForcedReset />
      <Toast />
    </div>
  )
}
