import { useData } from '../../services/http'
import { projectCover, studioPhoto } from '../catalog/photography'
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
        <small>These project stories feature AI-generated photography.</small>
      </section>
      <Result query={projects}>
        {(data) => (
          <div className="stories">
            {data.map((item) => (
              <article className="sp-card" key={item.id}>
                <Photo src={projectCover(item.id, item.coverImageUrl)} alt={item.title} />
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
export function Team() {
  const staff = useData<Staff[]>('employees/team')
  return (
    <main className="wrap">
      <section className="sp-heading crew-intro">
        <div>
          <p className="eyebrow">Behind the lens</p>
          <h1>Meet the Team</h1>
        </div>
        <img
          className="print"
          src={studioPhoto('/images/studio/film.webp')}
          alt="An illustration of filmmakers reviewing a shot"
        />
      </section>
      <Result query={staff}>
        {(team) => (
          <div className="portraits">
            {team.map((p, i) => (
              <article key={i} className={p.photoUrl ? 'sp-card' : 'name-only'}>
                <Photo src={p.photoUrl} alt={p.name} />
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
