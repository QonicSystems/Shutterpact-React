import { useState, useRef, useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ArrowUpRight, Check, Plus, Trash2, Search } from 'lucide-react'
import { categories, price, type Product, type Review } from '../../../shared/contracts'
import { useData, toast } from '../../services/http'
import { Button, Dialog, label, Result } from '../../components/ui'
import { useCart } from '../cart/store'
import { ServiceDates } from '../availability/Calendar'
export const image = (item: Product) =>
  item.imageUrl && item.imageUrl !== '/images/service-event.jpg'
    ? item.imageUrl
    : '/images/service-' + (item.category === 'EVENT' ? 'cinema' : item.category.toLowerCase()) + '.jpg'
export function Photo({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState<string>()
  if (!src || failed === src)
    return alt ? (
      <span className="photo-fallback" aria-label={alt}>
        {alt.trim().slice(0, 1)}
      </span>
    ) : null
  return <img className="sp-photo" alt={alt} src={src} loading="lazy" onError={() => setFailed(src)} />
}
function Card({ item, compare, selected }: { item: Product; compare?: () => void; selected?: boolean }) {
  const { items, add, remove } = useCart(),
    added = items.some((v) => v.id === item.id)
  return (
    <article className="sp-card">
      {(!compare || !image(item).startsWith('/images/service-')) && (
        <Link to={'/services/' + item.slug} tabIndex={-1}>
          <Photo src={image(item)} alt={item.name} />
        </Link>
      )}
      <div className="sp-stack">
        <div className="sp-row spread">
          <span className="eyebrow">{label(item.category)}</span>
          <small>{item.durationHours ? item.durationHours + ' hrs' : ''}</small>
        </div>
        <h3>
          <Link to={'/services/' + item.slug}>
            {item.name} <ArrowUpRight size={17} />
          </Link>
        </h3>
        <p>{item.description || 'Professional studio coverage for your event.'}</p>
      </div>
      <div className="order-row">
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
function featuredItems(items: Product[]) {
  const leaders = categories.flatMap((key) => items.filter((item) => item.category === key).slice(0, 1))
  return [...leaders, ...items.filter((item) => !leaders.includes(item))].slice(0, 6)
}
export function Featured() {
  const data = useData<Product[]>('services')
  return (
    <Result query={data}>
      {(items) => (
        <div className="picks">
          {featuredItems(items).map((s) => (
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
          <div className="sp-grid review-list">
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
    [params, setParams] = useSearchParams(),
    [search, find] = useState(''),
    [ids, choose] = useState<string[]>([]),
    [show, open] = useState(false)
  const filter = categories.find((k) => k === params.get('category')) || 'ALL'
  const categoriesBar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const bar = categoriesBar.current
    const current = bar?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (bar && current)
      bar.scrollLeft +=
        current.getBoundingClientRect().left -
        bar.getBoundingClientRect().left -
        (bar.clientWidth - current.offsetWidth) / 2
  }, [filter])
  const selected = query.data?.filter((item) => ids.includes(item.id)) || []
  const matches = (query.data || []).filter(
    (item) =>
      (filter === 'ALL' || filter === item.category) &&
      [item.name, item.description, item.category]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  function toggle(s: Product) {
    if (ids.includes(s.id)) choose(ids.filter((id) => s.id !== id))
    else if (ids.length < 3) choose([...ids, s.id])
    else toast('Compare up to three services.', true)
  }
  return (
    <main className="catalog wrap">
      <section className="sp-heading">
        <p className="eyebrow">Studio catalogue</p>
        <h1>Services &amp; pricing</h1>
        <p>Compare up to three services or select a shoot to check dates.</p>
      </section>
      <div className="filters">
        <label className="search">
          <Search size={18} />
          <input
            type="search"
            value={search}
            aria-label="Find a service"
            placeholder="Find a service"
            onChange={(e) => find(e.target.value)}
          />
        </label>
        <div ref={categoriesBar} className="sp-tabs">
          {['ALL', ...categories].map((k) => (
            <button
              key={k}
              aria-pressed={k === filter}
              onClick={() => {
                setParams(k === 'ALL' ? {} : { category: k }, { replace: true })
                window.scrollTo(0, 0)
              }}
            >
              {label(k)}
            </button>
          ))}
        </div>
      </div>
      <Result query={query}>
        {() =>
          matches.length ? (
            <>
              {categories.map((key) => {
                const group = matches.filter((item) => item.category === key)
                return group.length ? (
                  <section className="service-group" key={key}>
                    <div className="group-cover">
                      <Photo
                        src={'/images/service-' + (key === 'EVENT' ? 'cinema' : key.toLowerCase()) + '.jpg'}
                        alt={label(key)}
                      />
                      <h2>
                        {label(key)}{' '}
                        <small>
                          {group.length} {group.length === 1 ? 'service' : 'services'}
                        </small>
                      </h2>
                    </div>
                    <div>
                      {group.map((s) => (
                        <Card key={s.id} item={s} selected={ids.includes(s.id)} compare={() => toggle(s)} />
                      ))}
                    </div>
                  </section>
                ) : null
              })}
            </>
          ) : (
            <div className="sp-empty">
              No matching services.{' '}
              <Button
                action={() => {
                  find('')
                  setParams({})
                }}
              >
                Clear filters
              </Button>
            </div>
          )
        }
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
    <main className="wrap sp-stack service-view">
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
