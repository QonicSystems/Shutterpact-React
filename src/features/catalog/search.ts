import type { Product } from '../../../shared/contracts'

function words(text: string) {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
      .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? []
  )
}

// Accept one missing, extra, substituted or swapped letter in longer words.
function near(a: string, b: string) {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}

export function buildIndex(products: Product[]) {
  const postings = new Map<string, Map<Product, number>>()
  const titles = new Map<Product, string>()
  function add(item: Product, term: string, weight: number) {
    let matches = postings.get(term)
    if (!matches) postings.set(term, (matches = new Map()))
    matches.set(item, Math.max(weight, matches.get(item) ?? 0))
  }
  for (const item of products) {
    if (!item.active) continue
    const name = words(item.name)
    titles.set(item, name.join(' '))
    name.forEach((word, i) => {
      add(item, word, 10)
      // Both "pre wedding" and "prewedding" match "Pre-Wedding Shoot".
      if (i > 0) add(item, name[i - 1] + word, 6)
    })
    for (const token of words(item.category)) add(item, token, 5)
    for (const token of words(item.slug)) add(item, token, 4)
    for (const token of words(item.description || '')) add(item, token, 2)
  }
  return (text: string) => {
    const tokens = words(text)
    if (!tokens.length) return text.trim() ? [] : [...titles.keys()]
    const scores = new Map<Product, number>()
    let first = true
    for (const token of new Set(tokens)) {
      const best = new Map<Product, number>()
      for (const [term, items] of postings) {
        const quality =
          term === token
            ? 5
            : term.startsWith(token)
              ? 4
              : token.length >= 3 && term.includes(token)
                ? 2
                : near(token, term)
                  ? 1
                  : 0
        if (!quality) continue
        for (const [item, weight] of items) best.set(item, Math.max(best.get(item) ?? 0, weight * quality))
      }
      if (first) {
        for (const [item, value] of best) scores.set(item, value)
        first = false
      } else {
        for (const [item, value] of scores) {
          const extra = best.get(item)
          if (extra) scores.set(item, value + extra)
          else scores.delete(item)
        }
      }
      if (!scores.size) return []
    }
    const phrase = tokens.join(' ')
    for (const [item, value] of scores) {
      const title = titles.get(item)!
      scores.set(
        item,
        value + (title === phrase ? 100 : title.startsWith(phrase) ? 20 : title.includes(phrase) ? 10 : 0),
      )
    }
    return [...scores.keys()].sort(
      (a, b) => scores.get(b)! - scores.get(a)! || a.name.localeCompare(b.name),
    )
  }
}
