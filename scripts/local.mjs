import { spawn } from 'node:child_process'

// Keep terminal signals away from the database until the API and worker have drained.
const studio = spawn(process.execPath, ['scripts/studio.mjs', 'local'], {
  detached: process.platform !== 'win32',
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
})
function stop() {
  if (studio.connected) studio.send('stop')
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
studio.once('exit', (code) => {
  process.exitCode = code ?? 1
})
