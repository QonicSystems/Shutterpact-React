import { Aperture, Drama, Drone, SlidersHorizontal, UserRound, type LucideIcon } from 'lucide-react'
import type { Product } from '../../../shared/contracts'

const icons: Record<Product['category'], LucideIcon> = {
  WEDDING: Aperture,
  EVENT: Drama,
  PORTRAIT: UserRound,
  DRONE: Drone,
  EDITING: SlidersHorizontal,
}

export function CategoryIcon({ category, size = 16 }: { category: Product['category']; size?: number }) {
  const Icon = icons[category]
  return <Icon size={size} aria-hidden="true" />
}
