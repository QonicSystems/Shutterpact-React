import { native, secret } from '../../platform'
import { create } from 'zustand'
import { z } from 'zod'
import { service, type CartLine, type Product } from '../../../shared/contracts'
import { read, store, toast } from '../../services/http'
const key = 'shutterpactCart'
function clearDraft() {
  store('shutterpactCheckout', null, true)
  if (native) void secret('draft', null)
}
type Cart = {
  items: CartLine[]
  set: (items: CartLine[]) => void
  add: (s: Product) => void
  remove: (id: string) => void
  clear: () => void
}
export const useCart = create<Cart>((set, get) => ({
  items: [],
  set: (items) => {
    store(key, items)
    set({ items })
  },
  add: (s) => {
    const { items } = get()
    get().set(
      items.some((x) => x.id === s.id)
        ? items.map((x) => (x.id === s.id ? { ...x, quantity: x.quantity + 1 } : x))
        : [...items, { ...s, quantity: 1 }],
    )
    toast(s.name + ' added to cart')
  },
  remove: (id) => {
    get().set(get().items.filter((x) => x.id !== id))
    if (!get().items.length) clearDraft()
  },
  clear: () => {
    get().set([])
    clearDraft()
  },
}))
export function loadCart() {
  const raw = read<unknown>(key, [])
  const schema = service.extend({
    id: z.uuid(),
    slug: z.string(),
    active: z.boolean().default(true),
    quantity: z.number().int().positive().default(1),
  })
  const lines = Array.isArray(raw)
    ? raw.flatMap((v) => {
        const x = schema.safeParse(v)
        return x.success ? [x.data] : []
      })
    : []
  useCart.setState({ items: lines })
}
