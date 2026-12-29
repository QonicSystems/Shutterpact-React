import { readFileSync } from 'node:fs'
import { transaction, insert, count, lock, pool, check, type Fields, type Table } from '../src/db'
import { root } from '../src/config/env'
export async function seed() {
  const { team, ...catalog } = JSON.parse(readFileSync(root + '/db/content.json', 'utf8')) as Record<
    string,
    Fields[]
  >
  await transaction(async () => {
    await lock('initial-content')
    check(
      !(await count('select count(*) from services')) && !(await count('select count(*) from users')),
      'Run seeding only on an empty installation',
      409,
    )
    for (const [table, items] of Object.entries(catalog)) {
      for (const row of items) await insert(table as Table, row)
    }
    for (const [n, member] of team.entries()) {
      const user = await insert('users', {
        name: member.name,
        email: 'staff-' + (n + 1) + '@example.invalid',
        role: 'EMPLOYEE',
      })
      const profile = await insert('employee_profile', {
        user_id: user.id,
        designation: member.designation,
        photo_url: member.photo_url,
        joined_at: member.joined_at,
      })
      for (const skill of member.skills as string[])
        await insert('employee_profile_specialisations', {
          employee_profile_id: profile.id,
          specialisations: skill,
        })
    }
  })
}
if (require.main === module)
  seed()
    .then(() => console.log('Initial catalog ready'))
    .finally(() => pool.end())
