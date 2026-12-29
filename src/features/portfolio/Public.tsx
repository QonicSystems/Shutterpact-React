import { useData } from '../../services/http'
import { Photo } from '../catalog/Catalog'
import { date, Result } from '../../components/ui'
interface Project {
  id: string
  title: string
  clientName: string
  coverImageUrl: string
  eventDate: string
  location: string
  servicesProvided: string
  completionStatus: string
  clientReview?: string
  rating: number
  eventDetails?: string
}
interface Staff {
  name: string
  designation: string
  specialisations: string[]
  photoUrl?: string
  joinedAt?: string
}
export function Portfolio() {
  const projects = useData<Project[]>('portfolio')
  return (
    <main className="wrap">
      <section className="sp-heading">
        <p className="eyebrow">Selected projects</p>
        <h1>Our Portfolio</h1>
      </section>
      <Result query={projects}>
        {(data) => (
          <div className="sp-grid">
            {data.map((item) => (
              <article className="sp-card" key={item.id}>
                <Photo src={item.coverImageUrl} alt={item.title} />
                <div className="sp-stack">
                  <span className="eyebrow">{item.completionStatus}</span>
                  <h3>{item.title}</h3>
                  <strong>{item.clientName}</strong>
                  <small>
                    {item.location} · {date(item.eventDate)}
                  </small>
                  <div className="sp-row">
                    {item.servicesProvided
                      ?.split(',')
                      .slice(0, 4)
                      .map((s) => (
                        <span className="sp-status" key={s}>
                          {s.trim()}
                        </span>
                      ))}
                  </div>
                  <p>{item.eventDetails}</p>
                  {item.clientReview && (
                    <>
                      <div className="stars">{'★'.repeat(item.rating)}</div>
                      <p>“{item.clientReview}”</p>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </Result>
    </main>
  )
}
const portraits = [
  '1500648767791-00dcc994a43e',
  '1494790108377-be9c29b29330',
  '1506794778202-cad84cf45f1d',
  '1534528741775-53994a69daeb',
]
export function Team() {
  const staff = useData<Staff[]>('employees/team')
  return (
    <main className="wrap">
      <section className="sp-heading">
        <p className="eyebrow">Behind the lens</p>
        <h1>Meet the Team</h1>
      </section>
      <Result query={staff}>
        {(team) => (
          <div className="sp-grid">
            {team.map((p, i) => (
              <article key={i} className="sp-card">
                <Photo
                  src={
                    p.photoUrl ||
                    'https://images.unsplash.com/photo-' +
                      portraits[i % portraits.length] +
                      '?w=500&fit=crop'
                  }
                  alt={p.name}
                />
                <div className="sp-stack">
                  <h3>{p.name}</h3>
                  <strong>{p.designation}</strong>
                  <div className="sp-row">
                    {p.specialisations.slice(0, 4).map((s) => (
                      <span key={s} className="sp-status">
                        {s}
                      </span>
                    ))}
                  </div>
                  <small>{p.joinedAt ? 'With us since ' + p.joinedAt.slice(0, 4) : ''}</small>
                </div>
              </article>
            ))}
          </div>
        )}
      </Result>
    </main>
  )
}
