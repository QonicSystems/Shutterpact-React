import {
  pgTable,
  uuid,
  boolean,
  integer,
  numeric,
  text,
  timestamp,
  date,
  index,
  uniqueIndex,
  jsonb,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
export const users = pgTable(
  'users',
  {
    id: uuid().defaultRandom().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    phone: text(),
    whatsapp: text(),
    role: text().notNull(),
    password_hash: text(),
    google_id: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
    active: boolean().notNull().default(true),
    requires_password_reset: boolean().notNull().default(false),
    totp_secret: text(),
    totp_enabled: boolean().notNull().default(false),
    address: text(),
    city: text(),
    state: text(),
    pincode: text(),
    avatar: text(),
    session_version: integer().notNull().default(0),
  },
  (t) => [uniqueIndex('users_ci_email').on(sql`lower(${t.email})`)],
)
export const user_backup_code = pgTable(
  'user_backup_code',
  {
    id: uuid().defaultRandom().primaryKey(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    code_hash: text().notNull(),
    used: boolean().notNull().default(false),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  },
  (t) => [index('idx_backup_code_user').on(t.user_id)],
)
export const email_otp = pgTable(
  'email_otp',
  {
    id: uuid().defaultRandom().primaryKey(),
    email: text().notNull(),
    code_hash: text().notNull(),
    expires_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
    used: boolean().notNull().default(false),
    attempt_count: integer().notNull().default(0),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [index('idx_email_otp_email').on(t.email), index('idx_email_otp_expires').on(t.expires_at)],
)
export const refresh_token = pgTable(
  'refresh_token',
  {
    id: uuid().defaultRandom().primaryKey(),
    token: text().notNull().unique(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
    revoked: boolean().notNull().default(false),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [index('idx_refresh_token_user').on(t.user_id)],
)
export const employee_profile = pgTable('employee_profile', {
  id: uuid().defaultRandom().primaryKey(),
  user_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  designation: text(),
  salary: numeric({ precision: 16, scale: 2 }),
  calendar_id: text(),
  offer_letter_url: text(),
  joined_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  photo_url: text(),
})
export const employee_profile_specialisations = pgTable('employee_profile_specialisations', {
  employee_profile_id: uuid()
    .notNull()
    .references(() => employee_profile.id, { onDelete: 'restrict' }),
  specialisations: text(),
})
export const open_position = pgTable('open_position', {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  location: text().notNull(),
  type: text().notNull(),
  experience: text(),
  description: text(),
  active: boolean().default(true),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  role: text(),
  salary: text(),
  skills: text(),
  eligible_degrees: text(),
  documents_required: text(),
  job_round: text(),
  about_company: text(),
})
export const job_application = pgTable('job_application', {
  id: uuid().defaultRandom().primaryKey(),
  applicant_name: text().notNull(),
  email: text().notNull(),
  phone: text().notNull(),
  position: text().notNull(),
  portfolio_url: text(),
  cv_url: text(),
  experience: integer(),
  city: text(),
  status: text().notNull(),
  applied_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
})
export const services = pgTable(
  'services',
  {
    id: uuid().defaultRandom().primaryKey(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    category: text().notNull(),
    description: text(),
    price: numeric({ precision: 16, scale: 2 }).notNull(),
    duration_hours: integer(),
    active: boolean().notNull(),
    image_url: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
    daily_capacity: integer(),
  },
  (t) => [index('idx_services_category').on(t.category)],
)
export const service_bundle = pgTable('service_bundle', {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  bundle_price: numeric({ precision: 16, scale: 2 }).notNull(),
  active: boolean().notNull(),
})
export const service_bundle_services = pgTable('service_bundle_services', {
  service_bundle_id: uuid()
    .notNull()
    .references(() => service_bundle.id, { onDelete: 'restrict' }),
  services_id: uuid()
    .notNull()
    .references(() => services.id, { onDelete: 'restrict' }),
})
export const portfolio_project = pgTable(
  'portfolio_project',
  {
    id: uuid().defaultRandom().primaryKey(),
    title: text().notNull(),
    client_name: text(),
    cover_image_url: text(),
    location: text(),
    services_provided: text(),
    completion_status: text().notNull().default('COMPLETED'),
    event_date: date(),
    event_details: text(),
    client_review: text(),
    rating: integer(),
    category: text().notNull(),
    display_order: integer().notNull().default(0),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updated_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [index('idx_portfolio_category').on(t.category), index('idx_portfolio_order').on(t.display_order)],
)
export const promo_code = pgTable('promo_code', {
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull().unique(),
  discount_type: text().notNull(),
  discount_value: numeric({ precision: 16, scale: 2 }).notNull(),
  expires_at: timestamp({ withTimezone: true, mode: 'string' }),
  active: boolean().notNull().default(true),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  eligibility_note: text(),
  max_uses: integer(),
  used_count: integer().notNull().default(0),
  per_user_limit: integer(),
  min_order_value: numeric({ precision: 16, scale: 2 }),
})
export const booking = pgTable(
  'booking',
  {
    id: uuid().defaultRandom().primaryKey(),
    reference_no: text().notNull().unique(),
    customer_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    event_name: text().notNull(),
    event_type: text().notNull(),
    event_date: date().notNull(),
    venue_name: text(),
    venue_address: text(),
    city: text(),
    total_amount: numeric({ precision: 16, scale: 2 }).notNull(),
    advance_paid: numeric({ precision: 16, scale: 2 }).notNull(),
    status: text().notNull(),
    google_cal_event_id: text(),
    delivery_drive_link: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
    promo_code_id: uuid().references(() => promo_code.id, { onDelete: 'restrict' }),
    customer_name: text(),
    customer_email: text(),
    customer_phone: text(),
    reschedule_requested_date: date(),
    reschedule_status: text(),
    reminder7_sent: boolean().notNull().default(false),
    reminder1_sent: boolean().notNull().default(false),
    working_drive_link: text(),
    deliverable_revision: integer().notNull().default(0),
    contract_signature: text(),
    contract_signer_name: text(),
    contract_signed_at: timestamp({ withTimezone: true, mode: 'string' }),
    contract_deadline: timestamp({ withTimezone: true, mode: 'string' }),
    submission_key: text().unique(),
    released_at: timestamp({ mode: 'string', withTimezone: true }),
    released_link: text(),
  },
  (t) => [
    index('idx_booking_customer').on(t.customer_id),
    index('idx_booking_status').on(t.status),
    index('booking_date').on(t.event_date, t.status),
  ],
)
export const booking_employee = pgTable('booking_employee', {
  id: uuid().defaultRandom().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'restrict' }),
  employee_id: uuid()
    .notNull()
    .references(() => employee_profile.id, { onDelete: 'restrict' }),
  role: text().notNull(),
  google_cal_event_id: text(),
})
export const booking_service = pgTable('booking_service', {
  id: uuid().defaultRandom().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'restrict' }),
  service_id: uuid()
    .notNull()
    .references(() => services.id, { onDelete: 'restrict' }),
  price_at_booking: numeric({ precision: 16, scale: 2 }).notNull(),
  quantity: integer().notNull(),
})
export const booking_event_log = pgTable('booking_event_log', {
  id: uuid().defaultRandom().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'cascade' }),
  status: text().notNull(),
  note: text(),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
})
export const calendar_slot = pgTable('calendar_slot', {
  id: uuid().defaultRandom().primaryKey(),
  status: text().notNull(),
  booking_id: uuid().references(() => booking.id, { onDelete: 'set null' }),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  capacity: integer().notNull().default(5),
  start_date: date().notNull(),
  end_date: date().notNull(),
})
export const waitlist_entry = pgTable(
  'waitlist_entry',
  {
    id: uuid().defaultRandom().primaryKey(),
    service_id: uuid(),
    event_date: date().notNull(),
    email: text().notNull(),
    name: text(),
    notified: boolean().notNull().default(false),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_waitlist_date_notified').on(t.event_date, t.notified),
    uniqueIndex('waiting_once')
      .on(t.event_date, sql`lower(${t.email})`)
      .where(sql`not ${t.notified}`),
  ],
)
export const milestone_template = pgTable('milestone_template', {
  id: uuid().defaultRandom().primaryKey(),
  milestone: text().notNull(),
  responsible_role: text().notNull(),
  sort_order: integer().notNull(),
  active: boolean().default(true),
  requires_drive_link: boolean().default(false),
})
export const checklist_item = pgTable(
  'checklist_item',
  {
    id: uuid().defaultRandom().primaryKey(),
    booking_id: uuid()
      .notNull()
      .references(() => booking.id, { onDelete: 'restrict' }),
    milestone: text().notNull(),
    responsible_role: text().notNull(),
    completed_at: timestamp({ withTimezone: true, mode: 'string' }),
    completed_by_id: uuid().references(() => users.id, { onDelete: 'restrict' }),
    note: text(),
    estimated_completion_date: date(),
    sort_order: integer().notNull(),
    assigned_to_id: uuid().references(() => users.id, { onDelete: 'restrict' }),
    requires_drive_link: boolean().default(false),
  },
  (t) => [index('idx_checklist_booking').on(t.booking_id)],
)
export const completed_task = pgTable('completed_task', {
  id: uuid().defaultRandom().primaryKey(),
  checklist_item_id: uuid().references(() => checklist_item.id, { onDelete: 'set null' }),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'restrict' }),
  booking_reference: text().notNull(),
  milestone: text().notNull(),
  completed_by_name: text(),
  completed_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  note: text(),
})
export const revision = pgTable('revision', {
  id: uuid().defaultRandom().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'restrict' }),
  description: text().notNull(),
  screenshot_url: text(),
  status: text().notNull(),
  requested_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  completed_at: timestamp({ withTimezone: true, mode: 'string' }),
})
export const payment = pgTable('payment', {
  id: uuid().defaultRandom().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'restrict' }),
  amount: numeric({ precision: 16, scale: 2 }).notNull(),
  type: text().notNull(),
  status: text().notNull(),
  razorpay_order_id: text(),
  razorpay_payment_id: text(),
  paid_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  user_id: uuid().references(() => users.id, { onDelete: 'restrict' }),
  customer_name: text(),
  customer_email: text(),
  customer_phone: text(),
  payment_method: text(),
  currency: text().default('INR'),
  gateway_response: text(),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  updated_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  confirmed_by_admin_id: uuid().references(() => users.id, { onDelete: 'restrict' }),
  confirmed_at: timestamp({ withTimezone: true, mode: 'string' }),
  advance_amount: numeric({ precision: 16, scale: 2 }),
  remaining_amount: numeric({ precision: 16, scale: 2 }),
  total_paid_amount: numeric({ precision: 16, scale: 2 }),
  outstanding_amount: numeric({ precision: 16, scale: 2 }),
})
export const payment_event_log = pgTable('payment_event_log', {
  id: uuid().defaultRandom().primaryKey(),
  payment_id: uuid()
    .notNull()
    .references(() => payment.id, { onDelete: 'restrict' }),
  payment_type: text().notNull(),
  status: text().notNull(),
  transaction_reference: text(),
  note: text().notNull(),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
})
export const wallet_credit = pgTable('wallet_credit', {
  id: uuid().defaultRandom().primaryKey(),
  customer_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  amount: numeric({ precision: 16, scale: 2 }).notNull(),
  reason: text().notNull(),
  booking_id: uuid().references(() => booking.id, { onDelete: 'restrict' }),
  used_at: timestamp({ withTimezone: true, mode: 'string' }),
})
export const notification = pgTable('notification', {
  id: uuid().defaultRandom().primaryKey(),
  user_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  type: text(),
  title: text(),
  body: text(),
  channel: text().notNull(),
  sent_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  read: boolean().notNull(),
})
export const booking_message = pgTable(
  'booking_message',
  {
    id: uuid().defaultRandom().primaryKey(),
    booking_id: uuid().notNull(),
    sender_email: text().notNull(),
    sender_name: text().notNull(),
    sender_role: text().notNull(),
    body: text().notNull(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [index('idx_booking_message_booking').on(t.booking_id, t.created_at)],
)
export const testimonial = pgTable(
  'testimonial',
  {
    id: uuid().defaultRandom().primaryKey(),
    client_name: text().notNull(),
    client_photo_url: text(),
    service_taken: text(),
    rating: integer().notNull(),
    location: text(),
    message: text().notNull(),
    service_category: text().notNull(),
    display_order: integer().notNull().default(0),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    status: text().notNull().default('APPROVED'),
    booking_id: uuid(),
  },
  (t) => [
    index('idx_testimonial_category').on(t.service_category),
    uniqueIndex('review_once').on(t.booking_id),
  ],
)
export const page_visit = pgTable(
  'page_visit',
  {
    id: uuid().defaultRandom().primaryKey(),
    path: text(),
    visitor_id: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [index('idx_page_visit_created').on(t.created_at)],
)
export const system_audit_log = pgTable(
  'system_audit_log',
  {
    id: uuid().defaultRandom().primaryKey(),
    action: text().notNull(),
    entity_name: text().notNull(),
    entity_id: uuid(),
    user_name: text(),
    details: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_system_audit_created').on(t.created_at),
    index('idx_system_audit_entity').on(t.entity_name, t.entity_id),
  ],
)
export const domain = {
  users,
  user_backup_code,
  email_otp,
  refresh_token,
  employee_profile,
  employee_profile_specialisations,
  open_position,
  job_application,
  services,
  service_bundle,
  service_bundle_services,
  portfolio_project,
  promo_code,
  booking,
  booking_employee,
  booking_service,
  booking_event_log,
  calendar_slot,
  waitlist_entry,
  milestone_template,
  checklist_item,
  completed_task,
  revision,
  payment,
  payment_event_log,
  wallet_credit,
  notification,
  booking_message,
  testimonial,
  page_visit,
  system_audit_log,
} as const
export const orders = pgTable('orders', {
  id: text().primaryKey(),
  booking_id: uuid()
    .notNull()
    .references(() => booking.id, { onDelete: 'cascade' }),
  purpose: text().notNull(),
  amount: numeric({ precision: 16, scale: 2 }).notNull(),
  status: text().notNull().default('STARTED'),
  provider_ref: text().unique(),
  note: text(),
  native: boolean().default(false),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
})
export const outbox = pgTable(
  'outbox',
  {
    id: uuid().defaultRandom().primaryKey(),
    dedup: text().unique(),
    kind: text().notNull(),
    payload: jsonb().notNull(),
    attempts: integer().notNull().default(0),
    due: timestamp({ withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    status: text().default('QUEUED').notNull(),
    error: text(),
    created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
  },
  (t) => [index('outbox_due').on(t.status, t.due)],
)
export const handoff = pgTable('handoff', {
  id: text().primaryKey(),
  purpose: text().notNull(),
  payload: jsonb().notNull(),
  expires_at: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
})
