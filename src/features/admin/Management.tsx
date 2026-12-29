import { useState } from 'react'
import { categories } from '../../../shared/contracts'
import { Button, mutate, date } from '../../components/ui'
import { Calendar, today } from '../availability/Calendar'
import { Delete, Edit, Records, type Field, type Row } from './Table'
const service: Field[] = [
  'name',
  ['category', categories],
  'price:number',
  'durationHours?:number',
  'dailyCapacity?:integer',
  'imageUrl?',
  'description?:area',
]
const position: Field[] = [
  'title',
  'type',
  'location',
  ['role', ['EMPLOYEE', 'HR', 'DEVELOPER']],
  'experience?',
  'salary?',
  'skills?',
  'eligibleDegrees?',
  'documentsRequired?',
  'jobRound?',
  'aboutCompany?:area',
  'description?:rich',
]
const template: Field[] = [
  'milestone',
  'responsibleRole',
  'sortOrder:integer',
  'requiresDriveLink:checkbox',
  'active:checkbox',
]
const slot: Field[] = [
  'startDate:date',
  'endDate:date',
  'capacity:integer',
  ['status', ['OPEN', 'BLOCKED', 'BOOKED']],
]
const promo: Field[] = [
  'code',
  ['discountType', ['PERCENTAGE', 'FLAT']],
  'discountValue:number',
  'expiresAt?:datetime-local',
  'minOrderValue?:number',
  'maxUses?:integer',
  'perUserLimit?:integer',
  'eligibilityNote?',
]
const staff: Field[] = [
  'name',
  'email:email',
  'phone?',
  'designation',
  'photoUrl?:url',
  ['role', ['EMPLOYEE', 'HR', 'DEVELOPER', 'ADMIN']],
  'active:checkbox',
  'salary:number',
  'specialisations?',
]
function Toggle({ path, row }: { path: string; row: Row }) {
  return (
    <Button action={() => mutate(path + '/' + row.id + '/toggle', 'PATCH')}>
      {row.active ? 'Deactivate' : 'Activate'}
    </Button>
  )
}
export function Management({ section }: { section: string }) {
  const [day, set] = useState(today),
    [group, choose] = useState('')
  if (section === 'services')
    return (
      <>
        <Edit title="New service" fields={service} path="services" />
        <Records
          path="services"
          cols="name category price durationHours dailyCapacity"
          filters="category"
          actions={(r) => (
            <>
              <Edit title="Edit" fields={service} row={r} path={'services/' + r.id} />
              <Delete path={'services/' + r.id} title="Deactivate" />
            </>
          )}
        />
      </>
    )
  if (section === 'positions')
    return (
      <>
        <Edit title="New position" fields={position} path="admin/positions" />
        <Records
          path="admin/positions"
          cols="title location type role active"
          filters="active"
          actions={(r) => (
            <>
              <Edit title="Edit" fields={position} row={r} path={'admin/positions/' + r.id} />
              <Toggle path="admin/positions" row={r} />
              {!r.active && <Delete path={'admin/positions/' + r.id} />}
            </>
          )}
        />
      </>
    )
  if (section === 'promos')
    return (
      <>
        <Edit title="Create promo" fields={promo} path="admin/promo-codes" />
        <Records
          path="admin/promo-codes"
          cols="code discountType discountValue usedCount maxUses minOrderValue perUserLimit eligibilityNote expiresAt active"
          filters="active"
          actions={(r) => <Toggle path="admin/promo-codes" row={r} />}
        />
      </>
    )
  if (section === 'calendar')
    return (
      <>
        <div className="box sp-stack">
          <Calendar admin value={day} onChange={set} />
          <div className="sp-row">
            <strong>{date(day)}</strong>
            <Edit
              title="Add date range"
              fields={slot.slice(0, 3)}
              path="calendar/slots"
              initial={{ startDate: day, endDate: day, capacity: 5 }}
            />
            <Button
              confirm="Run event reminders now?"
              message="Reminder run finished"
              action={() => mutate('admin/run-reminders')}
            >
              Run reminders
            </Button>
          </div>
        </div>
        <Records
          path="calendar/slots"
          cols="startDate endDate capacity status"
          filters="status"
          actions={(r) => (
            <>
              <Edit title="Edit" fields={slot} row={r} path={'calendar/slots/' + r.id} />
              <Button
                action={() =>
                  mutate('calendar/slots/' + r.id + '/status', 'PUT', {
                    status: r.status === 'OPEN' ? 'BLOCKED' : 'OPEN',
                  })
                }
              >
                {r.status === 'OPEN' ? 'Block' : 'Open'}
              </Button>
              <Delete path={'calendar/slots/' + r.id} />
            </>
          )}
        />
      </>
    )
  if (section === 'milestones') {
    const path = 'admin/milestone-templates'
    return (
      <>
        <Edit
          path={path}
          fields={template}
          title="New milestone"
          initial={{ active: true, sortOrder: 1 }}
        />
        <Records
          path={path}
          cols="sortOrder milestone responsibleRole requiresDriveLink active"
          top={(rows) => (
            <Button
              confirm="Resequence templates starting at one?"
              action={() =>
                mutate(
                  path + '/reorder',
                  'POST',
                  rows.map((r) => r.id),
                )
              }
            >
              Resequence
            </Button>
          )}
          actions={(r) => (
            <>
              <Edit path={path + '/' + r.id} fields={template} row={r} title="Edit" />
              <Delete path={path + '/' + r.id} />
            </>
          )}
        />
      </>
    )
  }
  if (section === 'reviews')
    return (
      <Records
        path="admin/testimonials"
        cols="clientName serviceTaken location rating message status"
        filters="status rating"
        actions={(r) => (
          <>
            {['approve', 'reject'].map((x) => (
              <Button key={x} action={() => mutate('admin/testimonials/' + r.id + '/' + x)}>
                {x}
              </Button>
            ))}
            <Delete path={'admin/testimonials/' + r.id} />
          </>
        )}
      />
    )
  if (section === 'users')
    return (
      <Records
        path="admin/users"
        cols="name email phone role active totpEnabled createdAt"
        filters="role active"
        actions={(r) => {
          const path = 'admin/users/' + r.id
          return (
            <>
              <Edit
                title="Edit"
                row={r}
                path={path}
                fields={['name', 'email:email', 'phone?', 'password?:password']}
              />
              {!!r.totpEnabled && (
                <Button
                  confirm="Remove second factor and recovery codes?"
                  action={() => mutate(path + '/reset-2fa')}
                >
                  Reset 2FA
                </Button>
              )}
              {!!r.active && <Delete path={path} title="Deactivate" />}
              <Delete path={path + '/hard'} />
            </>
          )
        }}
      />
    )
  if (section === 'applications' || section === 'application-db') {
    const db = section === 'application-db'
    return (
      <Records
        path="careers/applications"
        cols="applicantName email phone position experience city portfolioUrl status appliedAt"
        filters="status position"
        when={(r) => !db || ['REJECTED', 'FIRED'].includes(String(r.status))}
        actions={(r) => {
          const path = 'admin/applications/' + r.id
          return db ? (
            <Delete path={path} />
          ) : (
            <>
              {['NEW', 'SHORTLISTED', 'FIRED'].includes(String(r.status)) && (
                <Edit
                  title={r.status === 'FIRED' ? 'Rehire' : 'Hire'}
                  path={path + '/approve'}
                  fields={['doj:date', 'salary:number']}
                />
              )}
              {['NEW', 'SHORTLISTED'].includes(String(r.status)) && (
                <Edit title="Reject" path={path + '/reject'} fields={['note?:area']} />
              )}
            </>
          )
        }}
      />
    )
  }
  if (['employee-db', 'employees'].includes(section)) {
    const db = section === 'employee-db'
    return (
      <Records
        path={'employees?includeInactive=' + db}
        cols="name designation role email phone active salary specialisations"
        filters="role active designation"
        top={(items) =>
          !db && (
            <div className="sp-tabs">
              {['', ...new Set(items.map((r) => String(r.designation || 'Other')))].map((k) => (
                <button key={k} className={group === k ? 'active' : ''} onClick={() => choose(k)}>
                  {k || 'All'} · {items.filter((r) => !k || (r.designation || 'Other') === k).length}
                </button>
              ))}
            </div>
          )
        }
        when={(r) => !group || (r.designation || 'Other') === group}
        actions={(r) => {
          const path = 'employees/' + r.id
          return r.role === 'SUPER_ADMIN' ? (
            'Protected'
          ) : (
            <>
              <Edit title="Edit" fields={staff} row={r} path={path} />
              {r.role === 'ADMIN' ? (
                <Button confirm="Revoke admin access?" action={() => mutate(path + '/revoke-admin')}>
                  Revoke admin
                </Button>
              ) : (
                !!r.active &&
                (r.role === 'DEVELOPER' || String(r.designation).toLowerCase().includes('developer')) && (
                  <Button
                    confirm="Grant admin and issue temporary credentials?"
                    action={() => mutate(path + '/grant-admin')}
                  >
                    Grant admin
                  </Button>
                )
              )}
              {!!r.active && <Delete title="Terminate employment" path={path + '/fire'} />}
              {db && <Delete path={path} />}
            </>
          )
        }}
      />
    )
  }
  if (section === 'task-db')
    return (
      <Records
        path="admin/completed-tasks"
        cols="bookingReference milestone completedByName completedAt note"
        actions={(r) => <Delete timed path={'admin/completed-tasks/' + r.id} />}
      />
    )
  return (
    <>
      <Button
        variant="danger"
        confirm="Remove all audit entries?"
        action={() => mutate('admin/system-audit-logs', 'DELETE')}
      >
        Clear audit log
      </Button>
      <Records
        path="admin/system-audit-logs"
        cols="createdAt userName action entityName entityId details"
        size={20}
        actions={(r) => <Delete path={'admin/system-audit-logs/' + r.id} />}
      />
    </>
  )
}
