import { z } from 'zod'
import sanitize from 'sanitize-html'
import { hash } from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { application, email as address, name, roles } from '../../../shared/contracts'
import { controller, type Ctx } from '../http/controller'
import {
  insert,
  update,
  query,
  remove,
  transaction,
  fields,
  find,
  byId,
  list,
  now,
  lock,
  check,
  count,
  type User,
  type Row,
} from '../db'
import { delivery, mine } from './delivery'
import { conflicts } from './booking/admin'
import { deleteBooking } from './booking/core'
import { uniquePhone, resetTwoFactor, profile } from './identity/auth'
import { invalidate } from '../security'
import { email, sms } from '../jobs/events'
import { cfg } from '../config/env'
const position = z.object({
  title: name,
  location: name,
  type: name,
  experience: z.string().nullish(),
  description: z.string().max(50000).nullish(),
  role: z.enum(roles).default('EMPLOYEE'),
  salary: z.string().nullish(),
  skills: z.string().nullish(),
  eligibleDegrees: z.string().nullish(),
  documentsRequired: z.string().nullish(),
  jobRound: z.string().nullish(),
  aboutCompany: z.string().nullish(),
})
function clean(s?: string | null) {
  return sanitize(s || '', {
    allowedTags: [
      'p',
      'div',
      'br',
      'span',
      'h1',
      'h2',
      'h3',
      'em',
      's',
      'strong',
      'code',
      'pre',
      'a',
      'ul',
      'ol',
      'li',
      'u',
    ],
    allowedAttributes: { a: ['href', 'target', 'rel'], '*': ['class'], li: ['data-list'] },
    allowedSchemes: ['http', 'https', 'mailto'],
  })
}
async function savePosition({ p, body }: Ctx) {
  const x = position.parse(body),
    data = { ...fields(x, Object.keys(x)), description: clean(x.description) }
  return p.id ? update('open_position', p.id, data) : insert('open_position', { ...data, active: true })
}
const publicPositions = async () =>
  (await list('open_position', 'where active order by created_at desc')).map(({ role: _role, ...x }) => ({
    ...x,
    description: clean(x.description),
  }))
const byMail = (mail: string) => find('users', 'where lower(email)=lower($1)', [mail])
function modifiable(user: User, actor: User) {
  check(
    user.role !== 'SUPER_ADMIN' &&
      actor.id !== user.id &&
      (user.role !== 'ADMIN' || actor.role === 'SUPER_ADMIN'),
    'Protected account.',
  )
}
const staffSql = `select ep.*,u.name,u.email,u.phone,u.role,u.active,u.city,
 array(select specialisations from employee_profile_specialisations where employee_profile_id=ep.id) specialisations
 from employee_profile ep join users u on u.id=ep.user_id where u.role<>'CUSTOMER'`
type Staff = Row<'employee_profile'> &
  Pick<User, 'name' | 'email' | 'phone' | 'role' | 'active' | 'city'> & { specialisations: string[] }
async function staff(includeInactive = false, designation?: string) {
  return (
    await query<Staff>(
      staffSql +
        ' and ($1 or u.active) and ($2::text is null or lower(designation)=lower($2)) order by u.name',
      [includeInactive, designation],
    )
  ).map((s) => ({
    ...s,
    user: { id: s.user_id, name: s.name, email: s.email, phone: s.phone, role: s.role, active: s.active },
  }))
}
async function purgeUser(u: User) {
  const bookings = await list('booking', 'where customer_id=$1', [u.id])
  check(
    bookings.every((b) => b.status === 'DRAFT'),
    'Existing bookings prevent deletion.',
    409,
  )
  for (const b of bookings) await deleteBooking(b.id)
  await query('delete from notification where user_id=$1', [u.id])
  await query('delete from email_otp where lower(email)=lower($1)', [u.email])
  await remove('users', u.id)
}
async function changeStaff(c: Ctx, operation: 'edit' | 'grant' | 'revoke' | 'fire' | 'delete') {
  return transaction(async () => {
    const emp = await byId('employee_profile', c.p.id, true),
      u = await byId('users', emp.user_id, true)
    modifiable(u, c.user)
    if (operation === 'delete') {
      await query('delete from employee_profile_specialisations where employee_profile_id=$1', [emp.id])
      await remove('employee_profile', emp.id)
      await purgeUser(u)
      return { success: true }
    }
    if (operation === 'fire') {
      await update('users', u.id, { active: false, requires_password_reset: false })
      await query("update job_application set status='FIRED' where lower(email)=lower($1)", [u.email])
      await email(
        u.email,
        'Employment update',
        'Your staff access has ended. Please contact HR for details.',
      )
    }
    if (operation === 'grant') {
      check(
        u.active && (u.role === 'DEVELOPER' || emp.designation?.toLowerCase().includes('developer')),
        'Only developers are eligible.',
        400,
      )
      const pass = randomBytes(14).toString('base64url')
      await update('users', u.id, {
        role: 'ADMIN',
        password_hash: await hash(pass, 12),
        requires_password_reset: true,
      })
      await email(
        u.email,
        'Admin access granted',
        'Sign in at ' + cfg.PUBLIC_ORIGIN + '/admin/login with temporary password ' + pass,
      )
    }
    if (operation === 'revoke') {
      check(u.role === 'ADMIN')
      await update('users', u.id, { role: 'EMPLOYEE' })
    }
    if (operation === 'edit') {
      const x = z
        .object({
          email: address,
          name,
          phone: z.string().nullish(),
          designation: name,
          photoUrl: z.url().or(z.literal('')).nullish(),
          salary: z.coerce.number().nonnegative(),
          role: z.enum(['ADMIN', 'DEVELOPER', 'EMPLOYEE', 'HR']),
          active: z.boolean(),
          specialisations: z.union([z.string(), z.array(z.string())]),
        })
        .partial()
        .parse(c.body)
      if (x.role === 'ADMIN') check(c.user.role === 'SUPER_ADMIN' || u.role === 'ADMIN')
      if (x.phone) await uniquePhone(x.phone, u.id)
      const usr = fields(x, ['email', 'name', 'phone', 'role', 'active'])
      if (Object.keys(usr).length) await update('users', u.id, usr)
      const data = fields(x, ['designation', 'photoUrl', 'salary'])
      if (Object.keys(data).length) await update('employee_profile', emp.id, data)
      if (x.specialisations !== undefined) {
        await query('delete from employee_profile_specialisations where employee_profile_id=$1', [emp.id])
        for (const s of String(x.specialisations)
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean))
          await insert('employee_profile_specialisations', {
            employee_profile_id: emp.id,
            specialisations: s,
          })
      }
    }
    const updated = await invalidate(u.id)
    return { ...(await byId('employee_profile', emp.id)), user: profile(updated), role: updated.role }
  })
}
const positions = controller('careers/positions', {
  active: publicPositions,
  getAllPositions: () => list('open_position', 'order by created_at desc'),
  createPosition: savePosition,
  updatePosition: savePosition,
  togglePosition: async ({ p }) => {
    const row = await byId('open_position', p.id)
    return update('open_position', p.id, { active: !row.active })
  },
  deletePosition: async ({ p }) => {
    check(!(await byId('open_position', p.id)).active, 'Deactivate the position first.', 409)
    return remove('open_position', p.id)
  },
})
const applications = controller('careers/applications', {
  apply: ({ body }) =>
    transaction(async () => {
      const x = application.parse(body)
      await lock(x.email + x.position.toLowerCase())
      const record = await find('job_application', 'where lower(email)=$1 and lower(position)=lower($2)', [
        x.email,
        x.position,
      ])
      const data = {
        ...fields(x, Object.keys(x)),
        status: record?.status === 'HIRED' ? 'HIRED' : 'NEW',
        applied_at: now(),
      }
      const app = record
        ? await update('job_application', record.id, data)
        : await insert('job_application', data)
      await email(x.email, 'Application received', 'We received your application for ' + x.position + '.')
      await sms(x.phone, 'ShutterPact received your application for ' + x.position + '.')
      return { id: app.id, position: app.position, appliedAt: app.applied_at }
    }),
  applications: () => list('job_application', 'order by applied_at desc'),
})
const hiring = controller('careers/admin', {
  approveApplication: ({ body, p }) =>
    transaction(async () => {
      const app = await byId('job_application', p.id, true)
      check(['NEW', 'FIRED', 'SHORTLISTED'].includes(app.status), 'Application already decided.', 409)
      const salary = z.coerce.number().positive().parse(body.salary),
        doj = z.iso.date().parse(body.doj)
      const current = await byMail(app.email),
        pos = await find('open_position', 'where lower(title)=lower($1)', [app.position])
      check(!current || !['ADMIN', 'SUPER_ADMIN'].includes(current.role), 'Protected role.')
      const role = ['EMPLOYEE', 'HR', 'DEVELOPER'].includes(pos?.role || '') ? pos?.role : 'EMPLOYEE'
      const pass = randomBytes(15).toString('base64url')
      const data = {
        name: app.applicant_name,
        phone: app.phone,
        email: app.email,
        role,
        password_hash: await hash(pass, 12),
        active: true,
        requires_password_reset: true,
        city: app.city,
      }
      const u = current ? await update('users', current.id, data) : await insert('users', data)
      if (current) await invalidate(u.id)
      const existing = await find('employee_profile', 'where user_id=$1', [u.id])
      const staffData = { designation: app.position, salary, joined_at: doj, user_id: u.id }
      const emp = existing
        ? await update('employee_profile', existing.id, staffData)
        : await insert('employee_profile', staffData)
      await email(
        app.email,
        'ShutterPact offer letter',
        'Welcome to the team! Your temporary password is ' +
          pass +
          '. Sign in at ' +
          cfg.PUBLIC_ORIGIN +
          '/auth/login and change it immediately.',
        { kind: 'offer', id: emp.id },
      )
      return update('job_application', app.id, { status: 'HIRED' })
    }),
  rejectApplication: ({ body, p }) =>
    transaction(async () => {
      const app = await byId('job_application', p.id, true)
      check(app.status === 'NEW' || app.status === 'SHORTLISTED', 'Application already decided', 409)
      await email(
        app.email,
        'Your application for ' + app.position,
        'We are unable to proceed with your application. ' + String(body.note || ''),
      )
      return update('job_application', app.id, { status: 'REJECTED' })
    }),
  deleteApplication: async ({ p }) => {
    const a = await byId('job_application', p.id)
    check(['REJECTED', 'FIRED'].includes(a.status), 'Only archived applications can be deleted.', 409)
    return remove('job_application', p.id)
  },
})
export default [
  positions,
  applications,
  hiring,
  controller('workforce/employees', {
    employees: ({ q }) => staff(q.includeInactive === 'true'),
    byDesignation: ({ q }) => staff(false, q.designation),
    team: async () =>
      (await staff()).map(({ name, designation, specialisations, photo_url, joined_at }) => ({
        name,
        designation,
        specialisations,
        photo_url,
        joined_at,
      })),
    getMyTasks: ({ user }) =>
      query(
        `select c.*,false completed,'MILESTONE' task_type,b.reference_no,b.event_date,b.event_name from checklist_item c join booking b on b.id=c.booking_id where assigned_to_id=$1 and completed_at is null and b.status not in ('CANCELLED','REJECTED') order by b.event_date,c.sort_order`,
        [user.id],
      ),
    myDeliverables: mine,
    deliverableStatus: (c) => delivery(c, 'status'),
    createDeliverableFolder: (c) => delivery(c, 'create'),
    recreateDeliverableFolder: (c) => delivery(c, 'recreate'),
    sendDeliverables: (c) => delivery(c, 'send'),
    updateEmployee: (c) => changeStaff(c, 'edit'),
    grantAdmin: (c) => changeStaff(c, 'grant'),
    revokeAdmin: (c) => changeStaff(c, 'revoke'),
    fireEmployee: (c) => changeStaff(c, 'fire'),
    deleteEmployee: (c) => changeStaff(c, 'delete'),
  }),
  controller('workforce/staff', {
    getStaff: () =>
      query(
        "select id,name,email,role,phone from users where active and role in ('EMPLOYEE','ADMIN','SUPER_ADMIN') order by name",
      ),
    crewConflicts: ({ p, q }) => conflicts(p.employeeId, q.date, q.excludeBooking),
  }),
  controller('identity/admin', {
    resetUserTwoFactor: ({ user, p }) =>
      transaction(async () => {
        modifiable(await byId('users', p.id), user)
        await resetTwoFactor(p.id)
        await invalidate(p.id)
      }),
  }),
  controller('identity/users', {
    getAllUsers: async () =>
      (
        await list(
          'users',
          "where role='CUSTOMER' and not exists(select from job_application a where lower(a.email)=lower(users.email) and a.status in ('HIRED','FIRED')) order by created_at desc",
        )
      ).map((u) => ({ ...profile(u), active: u.active, createdAt: u.created_at })),
    updateUser: ({ p, body }) =>
      transaction(async () => {
        const u = await byId('users', p.id)
        check(u.role === 'CUSTOMER')
        const data = z
          .object({
            name,
            email: address,
            phone: z.string().nullish(),
            password: z.string().min(8).max(72).or(z.literal('')).optional(),
          })
          .parse(body)
        await uniquePhone(data.phone, u.id)
        await update('users', p.id, {
          ...fields(data, ['name', 'email', 'phone']),
          password_hash: data.password ? await hash(data.password, 12) : undefined,
        })
        return profile(await invalidate(u.id))
      }),
    deleteUser: ({ p }) =>
      transaction(async () => {
        const u = await byId('users', p.id)
        check(u.role === 'CUSTOMER')
        check(
          !(await count(
            "select count(*) from booking where customer_id=$1 and status in ('PENDING_CONFIRMATION','CONFIRMED','IN_PROGRESS','READY')",
            [u.id],
          )),
          'There are active bookings.',
          409,
        )
        await update('users', p.id, { active: false })
        await invalidate(p.id)
      }),
    hardDeleteUser: ({ p }) =>
      transaction(async () => {
        const u = await byId('users', p.id)
        check(u.role === 'CUSTOMER')
        await purgeUser(u)
      }),
  }),
]
