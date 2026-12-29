// Local simulator builds only. Keep both the backend and the browser on the Mac's loopback interface.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { env } from 'node:process'

const platform = process.argv[2]
const headless = process.argv.includes('--headless')
const appId = 'com.shutterpact.studio'
const origin = 'http://localhost:5173'
const home = homedir()
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...options })
const output = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
async function until(fn, message, attempts = 120) {
  for (let i = 0; i < attempts; i++) {
    if (fn()) return
    await wait(1000)
  }
  throw Error(message)
}
function sync() {
  run('npm', ['run', 'mobile'], { env: { ...env, VITE_PUBLIC_ORIGIN: origin, VITE_API_BASE_URL: origin } })
}
function ios() {
  if (!env.DEVELOPER_DIR && existsSync('/Applications/Xcode.app/Contents/Developer'))
    env.DEVELOPER_DIR = '/Applications/Xcode.app/Contents/Developer'
  const devices = Object.entries(
    JSON.parse(output('xcrun', 'simctl', 'list', 'devices', 'available', '--json')).devices,
  )
    .filter(([runtime]) => runtime.includes('.iOS-'))
    .flatMap(([, list]) => list)
  const phones = devices.filter((d) => d.name.startsWith('iPhone'))
  const target = env.IOS_UDID
    ? devices.find((d) => d.udid === env.IOS_UDID)
    : (phones.find((d) => d.state === 'Booted') ?? phones[0])
  if (!target) throw Error('Install an iOS Simulator runtime in Xcode and select an available IOS_UDID.')
  const derived = resolve(env.SP_DERIVED_DATA || '.local/xcode')
  sync()
  run('xcodebuild', [
    '-jobs',
    '2',
    '-project',
    'ios/App/App.xcodeproj',
    '-scheme',
    'App',
    '-configuration',
    'Debug',
    '-destination',
    'platform=iOS Simulator,id=' + target.udid,
    '-derivedDataPath',
    derived,
    'CODE_SIGN_IDENTITY=-',
    'build',
  ])
  run('xcrun', ['simctl', 'bootstatus', target.udid, '-b'])
  run('xcrun', [
    'simctl',
    'install',
    target.udid,
    join(derived, 'Build/Products/Debug-iphonesimulator/App.app'),
  ])
  run('xcrun', ['simctl', 'launch', '--terminate-running-process', target.udid, appId])
  if (!headless) {
    const developer = env.DEVELOPER_DIR || output('xcode-select', '-p')
    const hub = resolve(developer, '../Applications/DeviceHub.app')
    if (existsSync(hub)) run('open', ['-a', hub, 'devices://device/open?id=' + target.udid])
    else run('open', ['-a', 'Simulator', '--args', '-CurrentDeviceUDID', target.udid])
  }
  console.log('ShutterPact is running on', target.name, target.udid)
}
async function android() {
  env.ANDROID_HOME ||= env.ANDROID_SDK_ROOT || join(home, 'Library/Android/sdk')
  const temurin = join(home, 'Library/Java/JavaVirtualMachines/shutterpact-temurin-21.jdk/Contents/Home')
  if (!env.JAVA_HOME && existsSync(temurin)) env.JAVA_HOME = temurin
  const adb = join(env.ANDROID_HOME, 'platform-tools', 'adb')
  const emulator = join(env.ANDROID_HOME, 'emulator', 'emulator')
  const name = env.ANDROID_AVD || 'ShutterPact_API37'
  if (!output(emulator, '-list-avds').split(/\r?\n/).includes(name))
    throw Error('Create the ' + name + ' emulator or set ANDROID_AVD to an installed virtual device name.')
  sync()
  run('./gradlew', ['--max-workers=2', ':app:assembleDebug'], { cwd: 'android' })
  function device() {
    const serials = output(adb, 'devices').match(/^emulator-\d+(?=\s+device$)/gm) ?? []
    return serials.find((s) => output(adb, '-s', s, 'emu', 'avd', 'name').split(/\r?\n/)[0] === name)
  }
  if (!device()) {
    const child = spawn(
      emulator,
      [
        '-avd',
        name,
        '-no-snapshot',
        '-no-boot-anim',
        '-cores',
        '2',
        ...(headless ? ['-no-window', '-no-audio', '-gpu', 'software'] : []),
      ],
      { detached: true, stdio: 'ignore' },
    )
    child.unref()
    await until(device, 'Emulator did not connect to ADB.')
  }
  const serial = device()
  if (!serial) throw Error('Emulator disconnected.')
  await until(
    () => output(adb, '-s', serial, 'shell', 'getprop', 'sys.boot_completed') === '1',
    'Android did not finish starting.',
  )
  run(adb, ['-s', serial, 'reverse', 'tcp:5173', 'tcp:5173'])
  run(adb, ['-s', serial, 'install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk'])
  run(adb, ['-s', serial, 'shell', 'am', 'start', '-W', '-n', appId + '/.MainActivity'])
  console.log('ShutterPact is running on', name, serial)
}
const health = await fetch(origin + '/actuator/health', { signal: AbortSignal.timeout(5000) }).catch(
  () => null,
)
if (!health?.ok) throw Error('Start npm run local in another terminal before launching a simulator.')
if (platform === 'ios') ios()
else if (platform === 'android') await android()
else throw Error('Specify ios or android.')
