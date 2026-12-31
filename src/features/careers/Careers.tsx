import { useEffect, useState } from 'react'
import { studioPhoto } from '../catalog/photography'
import { application } from '../../../shared/contracts'
import { useData, api } from '../../services/http'
import { Dialog, formData, Notice, Result, useAction } from '../../components/ui'
export interface Position {
  id: string
  title: string
  location: string
  type: string
  salary?: string
  experience?: string
  description?: string
  skills?: string
  eligibleDegrees?: string
  documentsRequired?: string
  jobRound?: string
  aboutCompany?: string
  createdAt: string
}
function ago(time: string, now: number) {
  if (!now) return time.slice(0, 10)
  const seconds = Math.max(0, (now - Date.parse(time)) / 1000)
  for (const [name, n] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ] as const)
    if (seconds >= n) return Math.floor(seconds / n) + ' ' + name + (seconds >= n * 2 ? 's' : '') + ' ago'
  return 'Just posted'
}
export default function Careers() {
  const positions = useData<Position[]>('careers/positions'),
    [detail, open] = useState<Position>(),
    [value, set] = useState(''),
    [now, time] = useState(0)
  const { pending, run, error } = useAction()
  useEffect(() => {
    time(Date.now())
    const t = setInterval(() => time(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  return (
    <main className="wrap careers sp-stack">
      <section className="sp-heading">
        <img
          className="print"
          src={studioPhoto('/images/studio/crew.webp')}
          alt="A photography crew in the studio"
        />
        <p className="eyebrow">Careers at ShutterPact</p>
        <h1>Join our team</h1>
        <p>Work with photographers, editors and filmmakers across India.</p>
        <a className="btn btn-primary" href="#all-openings">
          Explore all opportunities
        </a>
      </section>
      <h2 id="all-openings">Current openings</h2>
      <Result query={positions} empty="There are no open roles right now.">
        {(data) => (
          <div className="sp-grid">
            {data.map((post) => (
              <article className="box sp-stack" key={post.id}>
                <small>{ago(post.createdAt, now)}</small>
                <h3>{post.title}</h3>
                <p>
                  {post.type} • {post.location}
                </p>
                <p>
                  {post.salary || 'Salary undisclosed'} · {post.experience || 'Any experience'}
                </p>
                <button className="btn btn-outline" onClick={() => open(post)}>
                  View role
                </button>
              </article>
            ))}
          </div>
        )}
      </Result>
      {detail && (
        <Dialog title={detail.title} close={() => open(undefined)}>
          <p>
            {detail.location} · {detail.type} · {detail.salary || 'Salary undisclosed'} ·{' '}
            {detail.experience || 'Any experience'}
          </p>
          {detail.description && (
            <div className="rich" dangerouslySetInnerHTML={{ __html: detail.description }} />
          )}
          {Object.entries({
            Skills: detail.skills,
            'Eligible degrees': detail.eligibleDegrees,
            'Documents required': detail.documentsRequired,
            'Interview rounds': detail.jobRound,
            'About us':
              detail.aboutCompany ||
              'ShutterPact brings clients and creative teams together for photography and cinematography.',
          }).map(
            ([k, v]) =>
              v && (
                <section key={k}>
                  <h3>{k}</h3>
                  <p>{v}</p>
                </section>
              ),
          )}
          <button
            className="btn btn-primary"
            onClick={() => {
              set(detail.title)
              open(undefined)
              requestAnimationFrame(() => {
                location.hash = 'apply-section'
                document.getElementById('apply-section')?.scrollIntoView()
              })
            }}
          >
            Apply now
          </button>
        </Dialog>
      )}
      <form
        id="apply-section"
        className="box compact sp-stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget,
            data = formData(e)
          void run(async () => {
            await api('careers/apply', 'POST', application.parse(data))
            form.reset()
            set('')
          }, 'Application received. Thank you!')
        }}
      >
        <h2>Apply for a position</h2>
        <div className="sp-two">
          <label>
            Full name
            <input name="applicantName" required autoComplete="name" />
          </label>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" required />
          </label>
          <label>
            Position
            <select name="position" value={value} onChange={(e) => set(e.target.value)} required>
              <option value="">Choose a role</option>
              {positions.data?.map((p) => (
                <option key={p.id}>{p.title}</option>
              ))}
            </select>
          </label>
          <label>
            Portfolio URL
            <input name="portfolioUrl" type="url" />
          </label>
          <label>
            Years of experience
            <input type="number" name="experience" defaultValue={1} min={0} />
          </label>
          <label>
            City
            <input name="city" />
          </label>
        </div>
        <Notice>{error}</Notice>
        <button className="btn btn-primary" disabled={pending}>
          Submit application
        </button>
      </form>
    </main>
  )
}
