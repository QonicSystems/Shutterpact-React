import { z } from 'zod'
export const roles = ['CUSTOMER', 'EMPLOYEE', 'ADMIN', 'SUPER_ADMIN', 'HR', 'DEVELOPER'] as const
export const categories = ['WEDDING', 'EVENT', 'PORTRAIT', 'DRONE', 'EDITING'] as const
export const states = [
  'DRAFT',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY',
  'SERVICES_DELIVERED',
  'PAID',
  'CLOSED',
  'CANCELLED',
  'REJECTED',
] as const
export const email = z.email().trim().toLowerCase().max(255)
export const name = z.string().trim().min(1).max(255)
export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9() .-]{7,24}$/, 'Enter a valid phone number')
export const id = z.uuid()
export const register = z.object({
  name,
  email,
  phone: phone.or(z.literal('')).optional(),
  password: z.string().min(8).max(72),
})
export const event = z.object({
  customerName: name,
  customerEmail: email,
  customerPhone: phone,
  eventName: name,
  eventType: name,
  venueName: z.string().max(255).optional(),
  venueAddress: z.string().trim().min(1).max(1200),
  city: name,
})
export const booking = event.extend({
  eventDate: z.iso.date(),
  services: z
    .array(z.object({ serviceId: id, quantity: z.number().int().min(1).max(999).default(1) }))
    .min(1)
    .max(200),
  promoCode: z.string().max(50).nullish(),
  quotedTotal: z.number().nonnegative().optional(),
})
export const application = z.object({
  applicantName: name,
  email,
  phone,
  position: name,
  portfolioUrl: z
    .url({ protocol: /^https?$/ })
    .or(z.literal(''))
    .optional(),
  experience: z.coerce.number().int().min(0).default(1),
  city: z.string().max(255).optional(),
})
export const service = z.object({
  name,
  category: z.enum(categories),
  price: z.coerce.number().nonnegative(),
  description: z.string().max(2000).nullish(),
  durationHours: z.coerce.number().int().nonnegative().nullish(),
  dailyCapacity: z.coerce.number().int().nullish(),
  imageUrl: z.string().max(2048).nullish(),
})
export const profile = z.object({
  id,
  name,
  email,
  role: z.enum(roles),
  phone: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  pincode: z.string().nullish(),
  avatar: z.string().nullish(),
  requiresPasswordReset: z.boolean(),
  totpEnabled: z.boolean(),
})
export type Profile = z.infer<typeof profile>
export type Role = Profile['role']
export type Product = z.infer<typeof service> & { id: string; slug: string; active: boolean }
export type EventInfo = z.infer<typeof event>
export type BookingState = (typeof states)[number]
export type CartLine = Product & { quantity: number }
export interface Page<T> {
  content: T[]
  totalElements: number
  totalPages: number
  size: number
  page: number
}
export interface Offer {
  id: string
  code: string
  discountType: 'PERCENTAGE' | 'FLAT'
  discountValue: number
  expiresAt?: string
  eligibilityNote?: string
  minOrderValue?: number
  usedCount: number
  active: boolean
}
export interface Review {
  id: string
  clientName: string
  clientPhotoUrl?: string
  serviceTaken: string
  rating: number
  location?: string
  message: string
  serviceCategory: string
}
export const isAdmin = (role?: string) => role === 'ADMIN' || role === 'SUPER_ADMIN'
export const isCrew = (role?: string) => role === 'EMPLOYEE' || isAdmin(role)
export const closed = (status: string) => ['CANCELLED', 'REJECTED'].includes(status)
export const delivered = (status: string) => ['SERVICES_DELIVERED', 'CLOSED'].includes(status)
export function discount(base: number, offer?: Offer | null) {
  return offer
    ? Math.min(
        base,
        offer.discountType === 'PERCENTAGE' ? (base * offer.discountValue) / 100 : offer.discountValue,
      )
    : 0
}
export const price = (n: number, digits = 0) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n)
