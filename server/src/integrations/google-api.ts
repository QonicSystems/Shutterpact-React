import { GoogleAuth } from 'google-auth-library'

const clients = new Map<string, GoogleAuth>()

export async function googleToken(keyFile: string, service: 'drive' | 'drive.readonly' | 'calendar.events') {
  const key = service + ':' + keyFile
  let client = clients.get(key)
  if (!client) {
    client = new GoogleAuth({ keyFile, scopes: ['https://www.googleapis.com/auth/' + service] })
    clients.set(key, client)
  }
  const token = await client.getAccessToken()
  if (!token) throw Error('Google did not return an access token.')
  return token
}

export const driveFiles = 'https://www.googleapis.com/drive/v3/files'
export const folderType = 'application/vnd.google-apps.folder'

export function folderMetadata(name: string, parent: string) {
  return { name, mimeType: folderType, parents: parent ? [parent] : undefined }
}
