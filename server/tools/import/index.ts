import { Client } from 'pg'
import { getTableColumns } from 'drizzle-orm'
import {
  pool,
  query,
  quote,
  tables,
  check,
  insert,
  count,
  transaction,
  lock,
  type Fields,
} from '../../src/db'
import { domain } from '../../src/db/schema'
import { cfg } from '../../src/config/env'
import { seal } from '../../src/security'

type Legacy = keyof typeof domain
const dry = Symbol('rehearsal')
async function transfer() {
  const source = process.env.SOURCE_DATABASE_URL,
    zone = process.env.SOURCE_TIMEZONE
  check(
    source && zone && source !== cfg.DATABASE_URL,
    'Provide a separate snapshot URL and SOURCE_TIMEZONE',
  )
  const snapshot = new Client({
    connectionString: source,
    options: '-c default_transaction_read_only=on -c timezone=UTC',
  })
  await snapshot.connect()
  try {
    await snapshot.query('begin isolation level repeatable read read only')
    const meta = (
      await snapshot.query<{ table_name: string; column_name: string; data_type: string }>(
        "select table_name,column_name,data_type from information_schema.columns where table_schema='public'",
      )
    ).rows
    await transaction(async () => {
      await lock('import')
      for (const name of Object.keys(tables)) {
        await query('lock table ' + quote(name) + ' in access exclusive mode')
        check(!(await count('select count(*) from ' + quote(name))), 'Target must be empty')
      }
      for (const name of Object.keys(domain) as Legacy[]) {
        const columns = meta.filter((r) => r.table_name === name),
          dst = getTableColumns(domain[name])
        check(
          columns.length && columns.every((c) => Object.hasOwn(dst, c.column_name)),
          'Unexpected source schema in ' + name,
        )
        if (['email_otp', 'refresh_token'].includes(name)) continue
        const keys = columns.map(({ column_name: k, data_type: type }) =>
          type === 'timestamp without time zone' ? quote(k) + ' at time zone $1 as ' + quote(k) : quote(k),
        )
        const sql = 'select ' + keys.join(',') + ' from ' + quote(name)
        await snapshot.query(
          'declare source_rows no scroll cursor for ' + sql,
          sql.includes('$1') ? [zone] : [],
        )
        let n = 0
        while (true) {
          const rows = (await snapshot.query<Fields>('fetch forward 250 from source_rows')).rows
          if (!rows.length) break
          for (const r of rows) {
            if (name === 'users' && r.totp_secret) r.totp_secret = seal(String(r.totp_secret))
            await insert(name, r)
            n++
          }
        }
        await snapshot.query('close source_rows')
        check(n === (await count('select count(*) from ' + quote(name))), 'Count mismatch for ' + name)
        console.log(name, n)
      }
      for (const [name, amount] of [
        ['booking', 'total_amount'],
        ['booking', 'advance_paid'],
        ['payment', 'amount'],
        ['payment', 'total_paid_amount'],
      ]) {
        const sql =
          'select coalesce(sum(' + quote(amount) + '),0)::numeric(30,2)::text as total from ' + quote(name)
        check(
          (await snapshot.query(sql)).rows[0].total === (await query(sql))[0].total,
          'Ledger total mismatch',
        )
      }
      await query(`update booking b set released_at=p.verified,released_link=b.delivery_drive_link
 from (select booking_id,max(confirmed_at) verified from payment where status='CONFIRMED' and type='FULL_PAYMENT' group by booking_id) p
 where b.id=p.booking_id and b.advance_paid>=b.total_amount and b.status in ('SERVICES_DELIVERED','CLOSED') and b.delivery_drive_link like 'https://drive.google.com/%' and p.verified is not null`)
      console.log(
        'Delivered bookings requiring review',
        await count(
          "select count(*) from booking where status in ('SERVICES_DELIVERED','CLOSED') and released_at is null",
        ),
      )
      if (!process.argv.includes('--apply')) throw dry
    })
    console.log('Snapshot imported')
  } catch (e) {
    if (e !== dry) throw e
    console.log('Rehearsal succeeded. Target rolled back.')
  } finally {
    await snapshot.end()
  }
}
transfer()
  .catch((e: unknown) => {
    const failure = e as { code?: string; constraint?: string; message?: string; status?: number }
    console.error(
      'Import failed and rolled back',
      failure.status ? failure.message : failure.code || 'Check configuration and schema',
      failure.constraint || '',
    )
    process.exitCode = 1
  })
  .finally(() => pool.end())
