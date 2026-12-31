import type { Product, Review } from '../../../shared/contracts'
import gallery from './photography.json'
import { base, native } from '../../platform'

// Web serves these through its same-origin API proxy. Capacitor needs the remote API origin.
export function studioPhoto(path: string) {
  return native && path.startsWith('/images/') && path.endsWith('.webp') ? base + path : path
}

export const categoryCover: Record<Product['category'], string> = {
  WEDDING: '/images/weddings/udaipur.webp',
  EVENT: '/images/events/sangeet.webp',
  PORTRAIT: '/images/portraits/delhi.webp',
  DRONE: '/images/drone/jaipur.webp',
  EDITING: '/images/studio/editing.webp',
}

const projects: Record<string, { original: string; image: string }> = gallery.projects
const services: Record<string, string> = gallery.services
const stock = /^\/images\/service-(?:event|cinema|editing|portrait|drone|wedding)\.jpg$/

// Existing installations and saved carts may still carry the previous category defaults.
// Leave every independently supplied photo untouched.
export function image({ imageUrl, slug, category }: Pick<Product, 'slug' | 'category' | 'imageUrl'>) {
  if (imageUrl && !stock.test(imageUrl)) return imageUrl
  return Object.hasOwn(services, slug) ? services[slug] : categoryCover[category]
}

export function projectCover(id: string, url: string | null) {
  const entry = projects[id]
  return entry && (!url || entry.original === url) ? entry.image : url
}

export function reviewPortrait({ clientPhotoUrl }: Pick<Review, 'clientPhotoUrl'>) {
  return clientPhotoUrl && !gallery.reviewStock.includes(clientPhotoUrl) ? clientPhotoUrl : undefined
}

const covers = new Set([
  ...Object.values(services),
  ...Object.values(categoryCover),
  ...Object.values(projects).map((p) => p.image),
])
export function thumbnail(url: string) {
  return covers.has(url) ? url.replace('/images/', '/images/thumbs/') : url
}
