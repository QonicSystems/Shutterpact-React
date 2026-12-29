import { expect, test } from 'vitest'
import { buildIndex } from '../src/features/catalog/search'
import type { Product } from '../shared/contracts'
const item: Product = {
  name: 'Pre-Wedding Shoot',
  id: '1',
  category: 'WEDDING',
  description: 'Café portraits at dawn',
  slug: 'pre-wedding-shoot',
  active: true,
  price: 150,
}
const other: Product = {
  ...item,
  name: 'Candid Wedding Photography',
  slug: 'candid-wedding-photography',
  id: '2',
  description: 'Optional pre-wedding shoot',
}
const search = buildIndex([other, item, { ...item, id: '3', active: false }])
test('normalizes compound names, punctuation, accents, order and partial queries', () => {
  expect(search('prewedding')[0]).toBe(item)
  expect(search('  PRE   wedding! shoot')).toEqual([item, other])
  expect(search('portrait cafe')).toEqual([item])
  expect(search('wedd cand')).toEqual([other])
  expect(search('candid dawn')).toEqual([])
  expect(search('  ')).toEqual([other, item])
})
test('handles missing, extra, swapped and substituted letters and excludes inactive entries', () => {
  for (const term of ['weddiing', 'weding', 'wedding', 'weddign', 'wadding'])
    expect(search(term + ' candid')).toEqual([other])
  expect(search('dawn')).toEqual([item])
  expect(search('zzzzz')).toEqual([])
})
test('rebuilding the catalogue drops obsolete words and includes new services', () => {
  const latest = buildIndex([
    { ...item, name: 'Sunset', slug: 'sunset' },
    { ...other, active: false },
  ])
  expect(latest('prewedding')).toEqual([])
  expect(latest('sunset')).toHaveLength(1)
  expect(latest('candid')).toEqual([])
})
