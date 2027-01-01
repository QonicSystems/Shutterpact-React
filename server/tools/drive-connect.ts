import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile, mkdtemp, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library'
import { driveFiles, folderMetadata, folderType } from '../src/integrations/google-api'

const email = 'shutterpact@gmail.com'
const name = 'Customer_Deliveries'

async function authorize(id: string, secret: string) {
  const state = randomBytes(32).toString('hex')
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  try {
    const addr = listener.address()
    if (!addr || typeof addr === 'string') throw Error()
    const redirect = 'http://127.0.0.1:' + addr.port
    const auth = new OAuth2Client(id, secret, redirect)
    const pkce = await auth.generateCodeVerifierAsync()
    const url = auth.generateAuthUrl({
      state,
      login_hint: email,
      access_type: 'offline',
      prompt: 'consent',
      scope: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'],
      code_challenge: pkce.codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    })
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error()), 300000)
      listener.on('request', (req, res) => {
        const query = new URLSearchParams(req.url?.split('?')[1])
        if (
          req.method !== 'GET' ||
          req.headers.host !== addr.address + ':' + addr.port ||
          query.get('state') !== state
        ) {
          res.writeHead(400).end()
          return
        }
        clearTimeout(timer)
        res
          .writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
          .end('Return to Terminal for the result. You can close this tab.')
        const value = query.get('code')
        if (value) resolve(value)
        else reject(Error())
      })
      console.log(
        'Open in a browser on this computer within five minutes and choose ' + email + ':\n' + url,
      )
    })
    const { tokens } = await auth.getToken({ code, codeVerifier: pkce.codeVerifier })
    if (!tokens.id_token || !tokens.refresh_token) throw Error()
    const identity = (await auth.verifyIdToken({ idToken: tokens.id_token, audience: id })).getPayload()
    if (!identity?.email_verified || identity.email !== email) throw Error()
    auth.setCredentials(tokens)
    return { auth, refresh: tokens.refresh_token }
  } finally {
    listener.close()
    listener.closeAllConnections()
  }
}

async function main() {
  const file = process.argv[2]
  if (!file) {
    console.error('Usage: npm run drive:connect -- /path/to/desktop-client.json')
    process.exitCode = 1
    return
  }
  const client = JSON.parse(await readFile(file, 'utf8')).installed
  if (!client?.client_id || !client.client_secret) throw Error()
  const { auth, refresh } = await authorize(client.client_id, client.client_secret)
  const marker = 'shutterpact-deliveries'
  const { data } = await auth.request<{ files: { id: string }[]; nextPageToken?: string }>({
    url: driveFiles,
    params: {
      q:
        "'root' in parents and trashed=false and mimeType='" +
        folderType +
        "' and name='" +
        name +
        "' and appProperties has { key='purpose' and value='" +
        marker +
        "' }",
      fields: 'nextPageToken,files(id)',
    },
  })
  if (data.nextPageToken || data.files.length > 1) {
    console.error('Multiple delivery roots found. Resolve duplicates before reconnecting.')
    throw Error()
  }
  const root =
    data.files[0] ||
    (
      await auth.request<{ id: string }>({
        url: driveFiles,
        method: 'POST',
        data: { ...folderMetadata(name, 'root'), appProperties: { purpose: marker } },
        params: { fields: 'id' },
      })
    ).data
  if (!root.id) throw Error()
  const dir = await mkdtemp(join(homedir(), '.shutterpact-drive-'))
  const path = join(dir, 'production.env')
  await writeFile(
    path,
    [
      'GOOGLE_DRIVE_CLIENT_ID=' + client.client_id,
      'GOOGLE_DRIVE_CLIENT_SECRET=' + client.client_secret,
      'GOOGLE_DRIVE_REFRESH_TOKEN=' + refresh,
      'GOOGLE_DRIVE_FOLDER_ID=' + root.id,
      '',
    ].join('\n'),
    { mode: 0o600, flag: 'wx' },
  )
  console.log('Delivery root: https://drive.google.com/drive/folders/' + root.id)
  console.log('Private Vercel import file:', path)
}
main().catch(() => {
  console.error(
    'Connection failed. Check the Desktop OAuth JSON, owner account, consent, and Drive API. No credentials printed.',
  )
  process.exitCode = 1
})
