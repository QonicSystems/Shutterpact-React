import { maintenance, processNext } from './jobs/scheduler'
import { pool } from './db'
import { cfg } from './config/env'
import { setTimeout as sleep } from 'node:timers/promises'
let active = true
for (const sig of ['SIGTERM', 'SIGINT'])
  process.once(sig, () => {
    active = false
  })
async function run() {
  console.log('ShutterPact worker ready')
  let sweep = Date.now() + cfg.SWEEP_MS
  while (active) {
    try {
      if (Date.now() >= sweep) {
        await maintenance()
        sweep = Date.now() + cfg.SWEEP_MS
      }
      if (!(await processNext())) await sleep(1000)
    } catch (e) {
      console.error('Worker operation failed', e instanceof Error ? e.name : 'unknown')
      await sleep(5000)
    }
  }
}
run().finally(() => pool.end())
