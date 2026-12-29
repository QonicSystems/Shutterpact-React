import { hash } from 'bcryptjs'
import { pool, insert, check } from '../src/db'
import { register } from '../../shared/contracts'
async function main() {
  const { email, name, password } = register.parse({
    email: process.env.ADMIN_EMAIL,
    name: process.env.ADMIN_NAME || 'Studio Administrator',
    password: process.env.ADMIN_PASSWORD,
  })
  check(password.length >= 14, 'Use a password with at least 14 characters.', 400)
  await insert('users', { email, name, password_hash: await hash(password, 12), role: 'SUPER_ADMIN' })
  console.log('Administrator created')
}
main().finally(() => pool.end())
