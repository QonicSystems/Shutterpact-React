import { useState } from 'react'
import { Link } from 'react-router'
import { closed } from '../../../shared/contracts'
import { api, invalidate, useData } from '../../services/http'
import { Button, mutate, formData, Notice, useAction } from '../../components/ui'
import type { Booking, Task } from './types'
export function Assign({ b, t }: { b: Booking; t: Task }) {
  const [id, set] = useState(t.assignedToId || ''),
    path = 'admin/bookings/' + b.id + '/checklist/' + t.id
  const crew = useData<{ id: string; name: string; role: string }[]>('admin/staff')
  const conflicts = useData<{ bookingId: string; eventName: string }[]>(
    'admin/employees/' + id + '/conflicts?date=' + b.eventDate + '&excludeBooking=' + b.id,
    !!id && !t.completed,
  )
  return (
    <div className="sp-stack">
      {!t.completed && (
        <>
          <select aria-label={'Assign ' + t.milestone} value={id} onChange={(e) => set(e.target.value)}>
            <option value="">Unassigned</option>
            {crew.data?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.role}
              </option>
            ))}
          </select>
          <Notice>{crew.error?.message || conflicts.error?.message}</Notice>
          {!!conflicts.data?.length && (
            <Notice>
              Also assigned on this date{' '}
              {conflicts.data.map((x) => (
                <Link key={x.bookingId} to={'/admin/bookings/' + x.bookingId}>
                  {x.eventName} ↗{' '}
                </Link>
              ))}
            </Notice>
          )}
          <Button
            disabled={!!id && !conflicts.data}
            confirm={conflicts.data?.length ? 'Assign despite the conflict?' : undefined}
            action={() => mutate(path + '/assign', 'POST', { employeeId: id || null })}
          >
            Save assignment
          </Button>
        </>
      )}
      <Button variant="danger" confirm="Delete this milestone?" action={() => mutate(path, 'DELETE')}>
        Remove
      </Button>
    </div>
  )
}
export function AddTask({ id }: { id: string }) {
  const { run, error, pending } = useAction()
  return (
    <details>
      <summary>Add milestone</summary>
      <form
        className="sp-stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget,
            data = formData(e)
          void run(async () => {
            await mutate('admin/bookings/' + id + '/checklist', 'POST', {
              ...data,
              requiresDriveLink: !!data.requiresDriveLink,
            })
            form.reset()
          })
        }}
      >
        <label>
          Milestone
          <input required name="milestone" />
        </label>
        <label>
          Responsible role
          <input required name="responsibleRole" />
        </label>
        <label className="check">
          <input type="checkbox" name="requiresDriveLink" /> Require Drive link
        </label>
        <Notice>{error}</Notice>
        <button className="btn btn-primary" disabled={pending}>
          Add milestone
        </button>
      </form>
    </details>
  )
}
export function Control({ b }: { b: Booking }) {
  const [value, set] = useState(b.deliveryDriveLink || ''),
    path = 'admin/bookings/' + b.id
  if (closed(b.status)) return null
  return (
    <>
      <div className="sp-row">
        {['PENDING_CONFIRMATION', 'DRAFT'].includes(b.status) && (
          <Button variant="primary" action={() => mutate(path + '/confirm')}>
            Confirm booking
          </Button>
        )}
        <Button variant="danger" confirm="Reject this booking?" action={() => mutate(path + '/reject')}>
          Reject booking
        </Button>
      </div>
      <label>
        Delivery folder
        <input type="url" value={value} onChange={(e) => set(e.target.value)} />
      </label>
      <div className="sp-row">
        <Button
          action={async () => {
            const r = await api<{ link: string }>(path + '/drive-folder', 'POST')
            set(r.link)
            await invalidate()
          }}
        >
          Create folder
        </Button>
        <Button
          disabled={!value}
          confirm="Submit folder for delivery?"
          action={() => mutate('drive/upload-link', 'POST', { bookingId: b.id, link: value })}
        >
          Submit Drive link
        </Button>
        {value.startsWith('https://drive.google.com/') && (
          <a target="_blank" rel="noreferrer" href={value}>
            Open folder ↗
          </a>
        )}
      </div>
    </>
  )
}
