import { Capacitor } from '@capacitor/core'
export const native = Capacitor.isNativePlatform()
export const android = Capacitor.getPlatform() === 'android'
export const origin = new URL(import.meta.env.VITE_PUBLIC_ORIGIN || 'http://localhost:5173').origin
export const base = (
  native ? import.meta.env.VITE_API_BASE_URL || origin : import.meta.env.VITE_API_BASE_URL || ''
).replace(/\/$/, '')
export async function secret(key: string, value?: string | null) {
  if (native) {
    const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
    if (value === undefined) return SecureStorage.getItem(key)
    if (value) await SecureStorage.setItem(key, value)
    else await SecureStorage.remove(key)
  } else {
    if (value === undefined) return sessionStorage.getItem(key)
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  }
  return null
}
export async function browse(url: string) {
  if (native) {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url: new URL(url, origin).href })
  } else location.assign(url)
}
export async function saveFile(blob: Blob, filename: string) {
  if (native) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    const opts = { path: filename.replace(/[^a-zA-Z0-9._-]/g, '_'), directory: Directory.Cache }
    const { uri } = await Filesystem.writeFile({ ...opts, data })
    try {
      await Share.share({ title: filename, files: [uri] })
    } finally {
      await Filesystem.deleteFile(opts)
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
