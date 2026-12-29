import type { BookingState, EventInfo } from '../../../shared/contracts'
export interface Booking extends EventInfo {
  id: string
  referenceNo: string
  eventDate: string
  status: BookingState
  totalAmount: number
  advanceDue: number
  advancePaid: number
  deliveryDriveLink?: string
  deliverablesReady: boolean
  verified: boolean
  rescheduleStatus?: string
  rescheduleRequestedDate?: string
  openRevisions?: number
  promoCode?: string
  services?: { serviceId: string; serviceName: string; price: number; quantity: number }[]
}
export interface Task {
  id: string
  bookingId: string
  referenceNo: string
  eventName: string
  eventDate: string
  milestone: string
  completed: boolean
  assignedToName?: string
  assignedToId?: string
  responsibleRole: string
  note?: string
  sortOrder: number
  requiresDriveLink: boolean
  estimatedCompletionDate?: string
  completedAt?: string
  completedByName?: string
}
export interface Revision {
  id: string
  status: string
  description: string
  requestedAt: string
  completedAt?: string
}
export interface Agreement {
  signed: boolean
  terms: string[]
  customerName: string
  signerName?: string
  signedAt?: string
  deadline?: number
}
export interface Event {
  id: string
  status: string
  createdAt: string
  note: string
}
