import { NavLink, useLocation, useNavigate } from 'react-router'
import { useIdentity } from '../../services/http'
import { Missing } from '../../components/ui'
import { Detail } from '../bookings/Dashboard'
import Workspace from '../employee/Workspace'
import { Management } from './Management'
import { Overview, Analytics, Integrations, Console } from './Operations'
import { Bookings, BookingDatabase, Payments } from './Bookings'
const groups: Record<string, string> = {
  '': 'Studio',
  bookings: 'Production',
  services: 'Catalogue',
  employees: 'People',
  'employee-db': 'Records',
  'system-logs': 'System',
}
const screens: Record<string, string> = {
  '': 'Overview',
  analytics: 'Analytics',
  bookings: 'Bookings',
  calendar: 'Calendar',
  tasks: 'My tasks',
  milestones: 'Milestones',
  services: 'Services',
  promos: 'Promotions',
  reviews: 'Reviews',
  employees: 'Employees',
  positions: 'Positions',
  applications: 'Applications',
  users: 'Customers',
  'employee-db': 'Employee records',
  'booking-db': 'Booking records',
  'payment-db': 'Payment records',
  'application-db': 'Application archive',
  'task-db': 'Completed tasks',
  'system-logs': 'System logs',
  integrations: 'Integrations',
  'data-console': 'Data console',
}
export default function Admin() {
  const [, , section = '', id, rest] = useLocation().pathname.split('/'),
    go = useNavigate(),
    admin = useIdentity((s) => s.user?.role === 'SUPER_ADMIN')
  const keys = Object.keys(screens).filter((k) => k !== 'data-console' || admin)
  if (!keys.includes(section) || (id && section !== 'bookings') || rest) return <Missing />
  const path = (key: string) => '/admin' + (key ? '/' + key : '')
  const pages: Record<string, React.ReactNode> = {
    '': <Overview />,
    analytics: <Analytics />,
    bookings: id ? <Detail id={id} admin /> : <Bookings />,
    tasks: <Workspace tasksOnly />,
    'booking-db': <BookingDatabase />,
    'payment-db': <Payments />,
    integrations: <Integrations />,
    'data-console': <Console />,
  }
  return (
    <main className="wrap sp-admin">
      <nav aria-label="Administration">
        {keys.map((k) => (
          <div key={k}>
            {groups[k] && <h2>{groups[k]}</h2>}
            <NavLink end={!k} to={path(k)}>
              {screens[k]}
            </NavLink>
          </div>
        ))}
      </nav>
      <section className="sp-stack">
        <select
          className="sp-section"
          aria-label="Admin section"
          value={section}
          onChange={(e) => go(path(e.target.value))}
        >
          {keys.map((k) => (
            <option key={k} value={k}>
              {screens[k]}
            </option>
          ))}
        </select>
        {!id && <h1>{screens[section]}</h1>}
        {pages[section] || <Management section={section} />}
      </section>
    </main>
  )
}
