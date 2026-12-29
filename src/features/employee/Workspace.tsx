import { useState } from 'react'
import { api, invalidate, useData, useIdentity } from '../../services/http'
import { Button, Result, mutate, date } from '../../components/ui'
import { isAdmin } from '../../../shared/contracts'
import type { Task } from '../bookings/types'
interface Folder {
  bookingId: string
  referenceNo: string
  eventName: string
  eventDate: string
  workingLink?: string
  deliveredLink?: string
  revision: number
  myTasksDone: boolean
  hasContent?: boolean
  fileCount?: number
  canSend?: boolean
  sendLabel?: string
}
function Drive({ item }: { item: Folder }) {
  const [info, set] = useState<Folder>()
  const root = 'employees/me/deliverables/' + item.bookingId + '/',
    f = info || item
  async function update(action: string) {
    const result = await api<Folder>(root + action, action === 'status' ? 'GET' : 'POST')
    set(result)
    await invalidate()
  }
  return (
    <article className="box sp-stack">
      <h3>{item.eventName}</h3>
      <p>
        {item.referenceNo} · {date(item.eventDate)} · Revision {f.revision}
      </p>
      {f.workingLink ? (
        <>
          <a target="_blank" rel="noreferrer" href={f.workingLink}>
            Open working folder ↗
          </a>
          <Button action={() => update('status')}>Check uploads</Button>
          {f.fileCount !== undefined && (
            <p>
              {f.fileCount} files ·{' '}
              {f.deliveredLink === f.workingLink
                ? 'Submitted'
                : f.canSend
                  ? 'Ready to send'
                  : 'Upload files to continue'}
            </p>
          )}
          {f.canSend && (
            <Button variant="primary" confirm="Submit these files?" action={() => update('send')}>
              {f.sendLabel}
            </Button>
          )}
          <Button confirm="Create a new revision folder?" action={() => update('recreate-folder')}>
            Recreate folder
          </Button>
        </>
      ) : (
        <Button disabled={!item.myTasksDone} action={() => update('create-folder')}>
          {item.myTasksDone ? 'Create folder' : 'Finish assigned tasks first'}
        </Button>
      )}
      {f.deliveredLink && (
        <a target="_blank" rel="noreferrer" href={f.deliveredLink}>
          Submitted folder ↗
        </a>
      )}
    </article>
  )
}
function Assignment({ t }: { t: Task }) {
  const [note, set] = useState(''),
    [link, drive] = useState(''),
    required = isAdmin(useIdentity((s) => s.user?.role)) && t.requiresDriveLink
  return (
    <article className="box sp-stack">
      <small>
        {t.referenceNo} · {date(t.eventDate)}
      </small>
      <h2>{t.eventName}</h2>
      <strong>{t.milestone}</strong>
      {t.estimatedCompletionDate && <p>Due {date(t.estimatedCompletionDate)}</p>}
      <label>
        Completion note
        <textarea maxLength={1200} value={note} onChange={(e) => set(e.target.value)} />
      </label>
      {required && (
        <label>
          Drive folder
          <input type="url" value={link} onChange={(e) => drive(e.target.value)} />
        </label>
      )}
      <Button
        disabled={required && !link.trim()}
        variant="primary"
        confirm="Mark this task complete?"
        action={() => mutate('checklist/' + t.id, 'PATCH', { note, driveLink: link })}
      >
        Mark complete
      </Button>
    </article>
  )
}
export default function Workspace({ tasksOnly = false }: { tasksOnly?: boolean }) {
  const tasks = useData<Task[]>('employees/me/tasks', true, 30000),
    folders = useData<Folder[]>('employees/me/deliverables', !tasksOnly, 30000)
  const content = (
    <>
      <h2>My assignments</h2>
      <div className="sp-grid">
        <Result query={tasks} empty="You're all caught up.">
          {(rows) => rows.map((x) => <Assignment key={x.id} t={x} />)}
        </Result>
      </div>
    </>
  )
  return tasksOnly ? (
    content
  ) : (
    <main className="wrap sp-stack crew">
      <h1>Crew workspace</h1>
      {content}
      <h2>Deliverables</h2>
      <div className="sp-grid">
        <Result query={folders} empty="No assigned deliveries.">
          {(rows) => rows.map((x) => <Drive key={x.bookingId} item={x} />)}
        </Result>
      </div>
    </main>
  )
}
