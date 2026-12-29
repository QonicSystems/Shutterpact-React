import { loadEnv } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
const env = loadEnv('native', process.cwd())
const url = new URL(env.VITE_PUBLIC_ORIGIN || 'http://localhost:5173')
const local = url.hostname === 'localhost'
if (!local && url.protocol !== 'https:') throw Error('Use an HTTPS public origin')
if (!/^[a-z0-9.-]+$/.test(url.hostname)) throw Error('Invalid public domain')
if (local) console.log('Local build for iOS Simulator and Android Emulator. Run npm run local on this Mac.')

// A loopback development server cannot verify universal links or Android App Links.
const ios = 'ios/App/App.xcodeproj/project.pbxproj'
const domain = local ? '' : url.hostname
writeFileSync(
  ios,
  readFileSync(ios, 'utf8')
    .replace(/SHUTTERPACT_DOMAIN = "[^"]*";/g, 'SHUTTERPACT_DOMAIN = "' + domain + '";')
    .replace(
      /CODE_SIGN_ENTITLEMENTS = [^;]*;/g,
      'CODE_SIGN_ENTITLEMENTS = ' + (local ? '""' : 'App/App.entitlements') + ';',
    ),
)

const manifest = 'android/app/src/main/AndroidManifest.xml'
const xml = readFileSync(manifest, 'utf8')
const slot = /<!-- app-links -->[\s\S]*?<!-- end-app-links -->/
if (!slot.test(xml)) throw Error('Missing Android App Links section')
const filter = local
  ? ''
  : `            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" />
                <data android:host="${domain}" />
                <data android:path="/oauth2/redirect" />
                <data android:pathPrefix="/dashboard/bookings/" />
                <data android:path="/cart" />
                <data android:path="/book/confirmation" />
            </intent-filter>
`
writeFileSync(
  manifest,
  xml.replace(slot, '<!-- app-links -->\n' + filter + '            <!-- end-app-links -->'),
)
