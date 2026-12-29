import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowUpRight, Check, Plus, Trash2 } from 'lucide-react'
import { categories, price, type Product, type Review } from '../../../shared/contracts'
import { useData } from '../../services/http'
import { Button, Dialog, label, Result } from '../../components/ui'
import { useCart } from '../cart/store'
import { ServiceDates } from '../availability/Calendar'
export const image = (item: Product) =>
  item.imageUrl && item.imageUrl !== '/images/service-event.jpg'
    ? item.imageUrl
    : '/images/service-' + (item.category === 'EVENT' ? 'cinema' : item.category.toLowerCase()) + '.jpg'
export function Photo({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      className="sp-photo"
      alt={alt}
      src={!failed && src ? src : '/images/hero_wedding.png'}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
function Card({ item, compare, selected }: { item: Product; compare?: () => void; selected?: boolean }) {
  const { items, add, remove } = useCart(),
    added = items.some((v) => v.id === item.id)
  return (
    <article className="sp-card">
      <Link to={'/services/' + item.slug}>
        <Photo src={image(item)} alt={item.name} />
      </Link>
      <div className="sp-stack">
        <div className="sp-row spread">
          <span className="eyebrow">{item.category}</span>
          <small>{item.durationHours ? item.durationHours + ' hrs' : ''}</small>
        </div>
        <h3>
          <Link to={'/services/' + item.slug}>
            {item.name} <ArrowUpRight size={17} />
          </Link>
        </h3>
        <p>{item.description || 'Professional studio coverage for your event.'}</p>
        <strong className="sp-money">{price(item.price)}</strong>
        <div className="sp-row">
          <Button action={() => add(item)} variant="primary" disabled={added}>
            {added ? (
              <>
                <Check size={16} /> Added
              </>
            ) : (
              <>
                <Plus size={16} /> Add to cart
              </>
            )}
          </Button>
          {added ? (
            <Button aria-label={'Remove ' + item.name} action={() => remove(item.id)}>
              <Trash2 size={16} />
            </Button>
          ) : null}
          {compare && (
            <label className="check">
              <input type="checkbox" onChange={compare} checked={!!selected} /> Compare
            </label>
          )}
        </div>
      </div>
    </article>
  )
}
export function Featured() {
  const data = useData<Product[]>('services')
  return (
    <Result query={data}>
      {(items) => (
        <div className="sp-grid">
          {items.slice(0, 6).map((s) => (
            <Card item={s} key={s.id} />
          ))}
        </div>
      )}
    </Result>
  )
}
export function Reviews() {
  const [category, set] = useState<string>(categories[0])
  const query = useData<Review[]>('testimonials?category=' + category)
  return (
    <>
      <div className="sp-tabs">
        {categories.map((k) => (
          <button key={k} type="button" aria-pressed={k === category} onClick={() => set(k)}>
            {label(k)}
          </button>
        ))}
      </div>
      <Result query={query} empty="No reviews yet.">
        {(items) => (
          <div className="sp-grid">
            {items.map((r) => (
              <article key={r.id} className="box sp-stack">
                <div className="stars">{'★'.repeat(r.rating)}</div>
                <p>“{r.message}”</p>
                <div className="sp-row">
                  {r.clientPhotoUrl && <Photo src={r.clientPhotoUrl} alt="" />}
                  <div>
                    <strong>{r.clientName}</strong>
                    <small>{[r.serviceTaken, r.location].filter(Boolean).join(' • ')}</small>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Result>
    </>
  )
}
export default function Catalog() {
  const query = useData<Product[]>('services'),
    [filter, set] = useState('ALL'),
    [selected, choose] = useState<Product[]>([]),
    [show, open] = useState(false)
  function toggle(s: Product) {
    if (selected.includes(s)) choose(selected.filter((i) => i !== s))
    else if (selected.length < 3) choose([...selected, s])
    else throw new Error('Compare up to three services.')
  }
  return (
    <main className="premium-services wrap">
      <section className="sp-heading">
        <p className="eyebrow">Explore our catalogue</p>
        <h1>Services &amp; Pricing</h1>
        <p>Choose your coverage and compare up to three services.</p>
      </section>
      <div className="sp-tabs">
        {['ALL', ...categories].map((k) => (
          <button key={k} aria-pressed={k === filter} onClick={() => set(k)}>
            {label(k)}
          </button>
        ))}
      </div>
      <Result query={query}>
        {(items) => (
          <div className="sp-grid">
            {items
              .filter((s) => filter === 'ALL' || s.category === filter)
              .map((s) => (
                <Card
                  key={s.id}
                  item={s}
                  selected={selected.includes(s)}
                  compare={() => {
                    if (selected.length === 3 && !selected.includes(s))
                      alert('Compare up to three services.')
                    else toggle(s)
                  }}
                />
              ))}
          </div>
        )}
      </Result>
      {!!selected.length && (
        <div className="compare-bar sp-row">
          <strong>{selected.length} / 3</strong>
          <Button disabled={selected.length < 2} variant="primary" action={() => open(true)}>
            Compare
          </Button>
          <Button action={() => choose([])}>Clear</Button>
        </div>
      )}
      {show && (
        <Dialog title="Compare services" close={() => open(false)} wide>
          <div className="sp-grid">
            {selected.map((s) => (
              <div key={s.id} className="box sp-stack">
                <span className="eyebrow">{s.category}</span>
                <h3>{s.name}</h3>
                <strong>{price(s.price)}</strong>
                <p>
                  {s.durationHours ? s.durationHours + ' hrs' : 'Flexible duration'} •{' '}
                  {s.dailyCapacity ? s.dailyCapacity + ' per day' : 'Unlimited daily capacity'}
                </p>
                <p>{s.description}</p>
                <Link className="btn btn-primary" to={'/services/' + s.slug}>
                  View &amp; book
                </Link>
              </div>
            ))}
          </div>
        </Dialog>
      )}
    </main>
  )
}
export function ServiceDetail() {
  const { slug } = useParams()
  const service = useData<Product>('services/' + slug),
    rating = useData<{ average: number; count: number }>('services/' + slug + '/rating')
  const cart = useCart(),
    [added, setAdded] = useState(false)
  return (
    <main className="wrap sp-stack">
      <Link to="/services">← Services</Link>
      <Result query={service}>
        {(s) => (
          <>
            <div className="sp-two">
              <Photo src={image(s)} alt={s.name} />
              <div className="sp-stack">
                <p className="eyebrow">
                  {s.category} {s.durationHours ? ' • ' + s.durationHours + ' hrs' : ''}
                </p>
                <h1>{s.name}</h1>
                <div className="stars">
                  {rating.data?.count
                    ? '★'.repeat(Math.round(rating.data.average)) +
                      ' ' +
                      rating.data.average.toFixed(1) +
                      ' (' +
                      rating.data.count +
                      ')'
                    : 'No reviews yet'}
                </div>
                <p>{s.description}</p>
                <strong className="sp-money">{price(s.price)}</strong>
                <div className="sp-row">
                  <Button
                    variant="primary"
                    action={() => {
                      cart.add(s)
                      setAdded(true)
                    }}
                    disabled={added}
                  >
                    {added ? 'Added' : 'Add to cart'}
                  </Button>
                  <Link className="btn btn-outline" to="/cart">
                    View cart
                  </Link>
                </div>
              </div>
            </div>
            <ServiceDates service={s} />
          </>
        )}
      </Result>
    </main>
  )
}
