import drive from '../docs/drive-photos.json'
import { expect, test } from 'vitest'
import content from '../server/db/content.json'
import {
  categoryCover,
  image,
  projectCover,
  thumbnail,
  reviewPortrait,
} from '../src/features/catalog/photography'
import type { Product } from '../shared/contracts'

const files = new Map(Object.entries(drive.files))

test('each service uses its own Drive photo and thumbnail for new and existing installations', () => {
  const photos = new Set<string>()
  for (const item of content.services) {
    const category = item.category as Product['category']
    const src = image({ slug: item.slug, category, imageUrl: '/images/service-wedding.jpg' })
    expect(src).toEqual(item.image_url)
    expect(files.has(src.replace('/images/', ''))).toBe(true)
    expect(thumbnail(src)).not.toEqual(src)
    expect(thumbnail(src)).toBe(src.replace('/images/', '/images/thumbs/'))
    photos.add(src)
  }
  expect(photos.size).toBe(content.services.length)
  for (const p of content.portfolio_project) {
    const cover = projectCover(p.id, null)
    expect(cover).toBe(p.cover_image_url)
    expect(files.has(cover?.replace('/images/', '') ?? '')).toBe(true)
  }
})
test('new services inherit their category photo, while custom and private images stay intact', () => {
  const own = 'https://studio.example/real-photo.jpg'
  expect(image({ slug: 'new-service', category: 'DRONE' })).toBe(categoryCover.DRONE)
  expect(image({ slug: 'drone-photography', category: 'DRONE', imageUrl: own })).toBe(own)
  expect(projectCover(content.portfolio_project[0].id, own)).toBe(own)
  expect(reviewPortrait({ clientPhotoUrl: own })).toBe(own)
  expect(thumbnail(own)).toBe(own)
})

test('the Drive index includes only unique studio photos in their assigned folders', () => {
  const folders = new Map(Object.entries(drive.folders))
  const ids = new Set<string>()
  for (const [path, ref] of files) {
    expect(path).toMatch(/^(weddings|events|portraits|drone|studio)\/[a-z0-9-]+\.webp$/)
    expect(ref.folder).toBe(folders.get(path.split('/')[0]))
    expect(ref.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(ref.id).toMatch(/^[\w-]+$/)
    ids.add(ref.id)
  }
  expect(ids.size).toBe(files.size)
})
