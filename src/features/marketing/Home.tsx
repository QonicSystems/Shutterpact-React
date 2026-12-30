import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Aperture,
  CalendarDays,
  Drama,
  Plane,
  Pause,
  Play,
  UserRound,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react'
import { categories } from '../../../shared/contracts'
import { Counter, label } from '../../components/ui'
import { Featured, Reviews } from '../catalog/Catalog'
import { useIdentity } from '../../services/http'
import { landing } from '../auth/Auth'
import { useCart } from '../cart/store'

const collection = [
  ['hero_wedding.png', 'Weddings', 'WEDDING', 'Newlyweds walking through the château gardens'],
  ['service-portrait.jpg', 'Portraits', 'PORTRAIT', 'A couple in the evening light'],
  ['service-wedding.jpg', 'Ceremonies', 'WEDDING', 'Wedding ceremony under a floral canopy'],
  ['service-drone.jpg', 'Aerial films', 'DRONE', 'An evening event filmed from above'],
]
const frameDuration = 5000
function Showcase({ app = false }: { app?: boolean }) {
  const [{ index, previous, direction }, select] = useState({ index: 0, previous: -1, direction: 1 })
  const [paused, setPaused] = useState(false)
  const [interacting, interact] = useState(false)
  const touch = useRef<{ clientX: number; clientY: number } | null>(null)
  const [file, title, category, alt] = collection[index]
  function move(step: number) {
    select((current) => ({
      index: (current.index + step + collection.length) % collection.length,
      previous: current.index,
      direction: step,
    }))
  }
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setPaused(motion.matches)
    update()
    motion.addEventListener('change', update)
    return () => motion.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const next = new Image()
    next.src = '/images/' + collection[(index + 1) % collection.length][0]
    if (paused || interacting) return
    let timer: number
    function schedule() {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(() => move(1), frameDuration)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [index, paused, interacting])
  return (
    <figure
      className="showcase"
      aria-label="Studio photographs"
      aria-roledescription="carousel"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') interact(true)
      }}
      onPointerLeave={() => interact(false)}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible') && !e.target.closest('.frames')) setPaused(true)
      }}
      onTouchCancel={() => {
        touch.current = null
        interact(false)
      }}
      onTouchStart={(e) => {
        interact(true)
        touch.current = e.touches.length === 1 ? e.touches[0] : null
      }}
      onTouchEnd={(e) => {
        interact(false)
        if (!touch.current) return
        const x = e.changedTouches[0].clientX - touch.current.clientX
        if (Math.abs(x) > 48 && Math.abs(x) > Math.abs(e.changedTouches[0].clientY - touch.current.clientY))
          move(x < 0 ? 1 : -1)
        touch.current = null
      }}
    >
      <Link to={'/services?category=' + category} className="showcase-photo" data-direction={direction}>
        {previous >= 0 && (
          <img
            key={collection[previous][0]}
            className="print departing"
            src={'/images/' + collection[previous][0]}
            alt=""
            aria-hidden
          />
        )}
        <img
          key={file}
          className={previous < 0 ? 'print' : 'print arriving'}
          src={'/images/' + file}
          alt={alt}
          fetchPriority="high"
        />
      </Link>
      <figcaption>
        {app ? (
          <span className="visually-hidden" aria-live={paused || interacting ? 'polite' : 'off'}>
            {title}, {index + 1} of {collection.length}
          </span>
        ) : (
          <Link to={'/services?category=' + category} aria-live={paused || interacting ? 'polite' : 'off'}>
            <small>0{index + 1}</small>
            {title} <ArrowUpRight size={16} />
          </Link>
        )}
        <div className="frames">
          <button aria-label="Previous photograph" onClick={() => move(-1)}>
            <ArrowLeft size={19} />
          </button>
          <button
            className="rotation"
            aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
            <span className="exposures" aria-hidden>
              {collection.map(([key], i) => (
                <i key={key} className={index === i ? 'current' : ''} />
              ))}
            </span>
          </button>
          <button aria-label="Next photograph" onClick={() => move(1)}>
            <ArrowRight size={19} />
          </button>
        </div>
      </figcaption>
    </figure>
  )
}
const steps = [
  ['Choose coverage', 'Compare prices and check availability for your dates.'],
  ['Reserve your date', 'Pay 30% to book. The balance is due after you approve the work.'],
  ['Follow the shoot', 'Check your booking for updates from filming through editing.'],
  ['Download your files', 'Approve the final work and download your photos and films.'],
]
function Process() {
  return (
    <ol className="process">
      {steps.map(([name, text]) => (
        <li key={name}>
          <h3>{name}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  )
}
function Journal() {
  return (
    <section className="testimonials" id="testimonials-section">
      <h2>Client stories</h2>
      <Reviews />
    </section>
  )
}
export default function Home() {
  return (
    <main className="studio-home">
      <section className="opening">
        <div className="intro">
          <p className="eyebrow">Photography &amp; film</p>
          <h1>
            Capturing life
            <br />
            <em>as it unfolds.</em>
          </h1>
          <p>
            Wedding films, portraits and event photography across India. Choose your coverage and check
            dates with our studio.
          </p>
          <div className="sp-row">
            <Link className="btn btn-primary" to="/services">
              Book a shoot <ArrowUpRight size={18} />
            </Link>
            <Link className="text-link" to="/portfolio">
              View portfolio <ArrowRight size={17} />
            </Link>
          </div>
        </div>
        <Showcase />
      </section>
      <dl className="numbers">
        {[
          [2500, '2,500+', 'Events covered'],
          [98, '98%', 'On-time delivery'],
          [0, '₹0', 'Hidden charges'],
          [4.9, '4.9/5', 'Client rating'],
        ].map(([amount, value, text]) => (
          <div key={text}>
            <dt>{text}</dt>
            <dd>
              <Counter amount={Number(amount)} label={String(value)} />
            </dd>
          </div>
        ))}
      </dl>
      <section>
        <div className="sp-row spread">
          <h2>Studio services</h2>
          <Link className="text-link" to="/services">
            All services <ArrowUpRight size={17} />
          </Link>
        </div>
        <Featured />
      </section>
      <section className="about-studio">
        <img
          loading="lazy"
          className="print"
          src="/images/cinema_rig.png"
          alt="Filmmakers setting up a cinema camera"
        />
        <div>
          <p className="eyebrow">Behind the lens</p>
          <h2>
            On set with
            <br />
            <em>the studio.</em>
          </h2>
          <p>
            Our photographers and filmmakers work together on location, with 4K and 6K cameras, licensed
            drone pilots and studio sound.
          </p>
          <Link className="text-link" to="/team">
            Meet the team <ArrowUpRight size={18} />
          </Link>
        </div>
      </section>
      <section>
        <h2>How booking works</h2>
        <Process />
      </section>
      <Journal />
    </main>
  )
}
const icons: Record<(typeof categories)[number], LucideIcon> = {
  WEDDING: Aperture,
  EVENT: Drama,
  PORTRAIT: UserRound,
  DRONE: Plane,
  EDITING: SlidersHorizontal,
}
export function AppHome() {
  const user = useIdentity((s) => s.user)
  const count = useCart((s) => s.items.length)
  const work = landing(user?.role)
  return (
    <main className="app-home wrap">
      <div className="app-lead">
        <h1>{user ? 'Hi, ' + user.name.split(' ')[0] : 'Explore'}</h1>
        <Showcase app />
      </div>
      <div className="app-tools">
        <h2>Plan a shoot</h2>
        <div className="categories">
          {categories.map((key) => {
            const Icon = icons[key]
            return (
              <Link key={key} to={'/services?category=' + key}>
                <span>
                  <Icon size={23} />
                </span>
                {label(key)}
              </Link>
            )
          })}
        </div>
        <Link className="resume" to={count ? '/cart' : user ? work : '/services'}>
          <CalendarDays size={21} />
          {count
            ? 'Continue booking'
            : user
              ? work === '/dashboard'
                ? 'My bookings'
                : 'My workspace'
              : 'Browse services & dates'}
          <ArrowRight size={19} />
        </Link>
      </div>
      <section className="suggestions">
        <div className="sp-row spread">
          <h2>Studio picks</h2>
          <Link className="text-link" to="/services">
            View all
          </Link>
        </div>
        <Featured />
      </section>
      <details>
        <summary>How booking works</summary>
        <Process />
      </details>
      <Journal />
    </main>
  )
}
