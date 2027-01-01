import { OAuth2Client } from 'google-auth-library'
import { get, ready } from '../config/env'
import { googleToken } from './google-api'

const keys = [
  'GOOGLE_DRIVE_CLIENT_ID',
  'GOOGLE_DRIVE_CLIENT_SECRET',
  'GOOGLE_DRIVE_REFRESH_TOKEN',
  'GOOGLE_DRIVE_READER_FILE',
]
export const ownerMode = () => keys.some((key) => get(key))
export const driveReady = () =>
  ownerMode() ? ready(...keys, 'GOOGLE_DRIVE_FOLDER_ID') : ready('GOOGLE_SERVICE_ACCOUNT_FILE')

let owner: OAuth2Client | undefined

export async function deliveryToken(readUploads: boolean) {
  if (!driveReady()) throw Error('Google Drive delivery configuration is incomplete.')
  if (!ownerMode()) return googleToken(get('GOOGLE_SERVICE_ACCOUNT_FILE'), 'drive')
  if (readUploads) return googleToken(get('GOOGLE_DRIVE_READER_FILE'), 'drive.readonly')
  if (!owner) {
    owner = new OAuth2Client(get(keys[0]), get(keys[1]))
    owner.setCredentials({ refresh_token: get(keys[2]) })
  }
  try {
    const { token } = await owner.getAccessToken()
    if (token) return token
  } catch {
    // Never propagate OAuth request data to worker logs.
  }
  throw Error('Google Drive authorization failed. Check the delivery credentials or reconnect Drive.')
}
