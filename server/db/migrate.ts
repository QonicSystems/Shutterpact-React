import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { orm, pool } from '../src/db'
import { root } from '../src/config/env'
migrate(orm, { migrationsFolder: root + '/db/migrations' })
  .then(() => console.log('Database ready'))
  .finally(() => pool.end())
