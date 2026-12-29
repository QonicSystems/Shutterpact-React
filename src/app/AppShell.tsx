import { useState, useSyncExternalStore } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  CreditCard,
  House,
  Images,
  LogOut,
  ShoppingBag,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { isAdmin, isCrew } from '../../shared/contracts'
import { native, android } from '../platform'
import { useIdentity, signOut } from '../services/http'
import { Brand } from '../components/Brand'
import { Button, Dialog } from '../components/ui'
import { useCart } from '../features/cart/store'
import { landing } from '../features/auth/Auth'
import { Assistant, Inbox } from './Live'

const mode = '(display-mode: standalone)'
function subscribe(refresh: () => void) {
  const media = matchMedia(mode)
  media.addEventListener('change', refresh)
  return () => media.removeEventListener('change', refresh)
}
export function useAppMode() {
  return useSyncExternalStore(
    subscribe,
    () =>
      native || matchMedia(mode).matches || ('standalone' in navigator && navigator.standalone === true),
    () => false,
  )
}
function AccountMenu({ close }: { close: () => void }) {
  const user = useIdentity((s) => s.user)
  const { pathname, search } = useLocation()
  const back = ['/cart', '/book'].includes(pathname)
    ? '?returnUrl=' + encodeURIComponent(pathname + search)
    : ''
  const row = (path: string, title: string, Icon?: LucideIcon) => (
    <Link to={path} onClick={close}>
      {Icon && <Icon size={19} />}
      {title}
      <ChevronRight size={17} />
    </Link>
  )
  return (
    <Dialog title={user?.name || 'Profile'} close={close}>
      <div className="account-list">
        {user ? (
          <>
            {row('/dashboard/account', 'Account settings', CircleUserRound)}
            {row('/dashboard', 'My bookings', CalendarDays)}
            {row('/dashboard/payments', 'Payments', CreditCard)}
            {isAdmin(user.role) && row('/admin', 'Administration', BriefcaseBusiness)}
            {isCrew(user.role) && row('/employee', 'My assignments', Camera)}
          </>
        ) : (
          <>
            <Link className="btn btn-primary" to={'/auth/login' + back} onClick={close}>
              Sign in
            </Link>
            {row('/auth/register' + back, 'Create account', CircleUserRound)}
            {row('/admin/login', 'Staff sign in', BriefcaseBusiness)}
          </>
        )}
        <h3>Studio</h3>
        {row('/team', 'Team', UsersRound)}
        {row('/careers', 'Careers', BriefcaseBusiness)}
        {row('/terms', 'Terms')}
        {row('/privacy', 'Privacy')}
        {row('/refund', 'Refund policy')}
      </div>
      {user && (
        <Button
          variant="danger"
          action={async () => {
            await signOut()
            close()
          }}
        >
          <LogOut size={16} />
          Sign out
        </Button>
      )}
    </Dialog>
  )
}
const titles: Record<string, string> = {
  cart: 'Cart',
  book: 'Booking',
  auth: 'Account',
  payment: 'Payment',
  dashboard: 'Bookings',
  employee: 'My work',
  admin: 'Studio',
  services: 'Services',
  careers: 'Careers',
  portfolio: 'Portfolio',
  team: 'Team',
  terms: 'Terms',
  refund: 'Refunds',
  privacy: 'Privacy',
}
export function AppShell() {
  const { pathname } = useLocation()
  const go = useNavigate()
  const count = useCart((s) => s.items.reduce((sum, item) => sum + item.quantity, 0))
  const user = useIdentity((s) => s.user)
  const [profile, setProfile] = useState(false)
  const work = landing(user?.role)
  const tabs: [string, string, LucideIcon][] = [
    ['/', 'Home', House],
    ['/services', 'Services', Camera],
    ['/portfolio', 'Portfolio', Images],
    [work, work === '/dashboard' ? 'Bookings' : 'Work', CalendarDays],
  ]
  const detail = !tabs.some(([path]) => path === pathname)
  const title = titles[pathname.split('/')[1]]
  return (
    <>
      <header className="app-bar">
        {detail ? (
          <>
            <button
              className="icon-btn"
              aria-label="Back"
              onClick={() => (history.state?.idx > 0 ? go(-1) : go('/', { replace: true }))}
            >
              {android ? <ArrowLeft /> : <ChevronLeft size={28} />}
            </button>
            <strong>{title || 'ShutterPact'}</strong>
          </>
        ) : (
          <Link to="/" className="brand">
            <Brand />
          </Link>
        )}
        <div className="app-actions">
          <Assistant inline />
          {user && <Inbox key={user.id} id={user.id} />}
          <Link to="/cart" className="icon-btn" aria-label={'Cart, ' + count + ' items'}>
            <ShoppingBag size={22} />
            {count > 0 && <b>{count}</b>}
          </Link>
        </div>
      </header>
      <nav className="app-tabs" aria-label="App navigation">
        {tabs.map(([path, text, Icon]) => (
          <NavLink
            key={path}
            to={path}
            onClick={() => {
              if (pathname === path) window.scrollTo(0, 0)
            }}
          >
            <span>
              <Icon />
            </span>
            {text}
          </NavLink>
        ))}
        <button aria-haspopup="dialog" onClick={() => setProfile(true)}>
          <span>
            <CircleUserRound />
          </span>
          Profile
        </button>
      </nav>
      {profile && <AccountMenu close={() => setProfile(false)} />}
    </>
  )
}
