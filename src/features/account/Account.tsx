import { useEffect, useRef, useState } from 'react'
import { Button, Dialog, formData, Notice, useAction } from '../../components/ui'
import { api, useIdentity, useData, toast } from '../../services/http'
import type { Profile } from '../../../shared/contracts'
import { PasswordForm } from '../auth/Auth'
import decoderUrl from 'heic2any/dist/heic2any.min.js?url'
async function loadHeic() {
  const host = window as Window & { heic2any?: typeof import('heic2any').default }
  if (!host.heic2any)
    await new Promise<void>((ok, fail) => {
      const script = document.createElement('script')
      script.onload = () => ok()
      script.onerror = () => fail(Error('HEIC decoder unavailable. Please try a JPEG.'))
      script.src = decoderUrl
      document.head.append(script)
    })
  return host.heic2any!
}
async function imageFile(file: File) {
  let blob: Blob = file
  if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/.test(file.type)) {
    const convert = await loadHeic()
    const converted = await convert({ blob: file, toType: 'image/jpeg' })
    blob = Array.isArray(converted) ? converted[0] : converted
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}
function Crop({
  image,
  save,
  close,
}: {
  image: HTMLImageElement
  save: (s: string) => void
  close: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [zoom, set] = useState(1),
    [pos, move] = useState([0, 0]),
    drag = useRef<number[]>([])
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!,
      k = (256 / Math.min(image.width, image.height)) * zoom
    const clamp = (src: number, d: number) => Math.min(0, Math.max(256 - src * k, (256 - src * k) / 2 + d))
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 256, 256)
    ctx.drawImage(
      image,
      clamp(image.width, pos[0]),
      clamp(image.height, pos[1]),
      image.width * k,
      image.height * k,
    )
  }, [pos, zoom, image])
  return (
    <Dialog title="Adjust your photo" close={close}>
      <canvas
        width={256}
        height={256}
        className="avatar-crop"
        ref={canvas}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = [e.clientX - pos[0], e.clientY - pos[1]]
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            move([e.clientX - drag.current[0], e.clientY - drag.current[1]])
        }}
      />
      <div className="sp-row">
        <Button action={() => set(Math.max(1, zoom - 0.2))}>−</Button>
        <input
          aria-label="Zoom"
          type="range"
          min="1"
          max="3"
          step=".01"
          value={zoom}
          onChange={(e) => set(Number(e.target.value))}
        />
        <Button action={() => set(Math.min(3, zoom + 0.2))}>+</Button>
      </div>
      <Button variant="primary" action={() => save(canvas.current!.toDataURL('image/jpeg', 0.9))}>
        Apply photo
      </Button>
    </Dialog>
  )
}
function TwoFactor() {
  const state = useData<{ enabled: boolean }>('auth/2fa/status')
  const [setup, set] = useState<{ secret: string; url: string }>(),
    [codes, show] = useState<string[]>(),
    [code, enter] = useState('')
  const enabled = state.data?.enabled
  async function change(operation: string) {
    const data = await api<{ backupCodes?: string[] }>('auth/2fa/' + operation, 'POST', { code })
    set(undefined)
    enter('')
    show(data.backupCodes)
    await state.refetch()
  }
  return (
    <section className="box sp-stack">
      <h2>Two-step verification</h2>
      <Notice>{state.error?.message}</Notice>
      {enabled === false && !setup && (
        <Button
          action={async () => {
            const data = await api<{ secret: string; otpauthUri: string }>('auth/2fa/setup', 'POST')
            const qr = await import('qrcode')
            set({ secret: data.secret, url: await qr.toDataURL(data.otpauthUri) })
          }}
        >
          Set up authenticator
        </Button>
      )}
      {setup && (
        <>
          <img src={setup.url} width={200} alt="Scan in your authenticator" />
          <code>{setup.secret}</code>
        </>
      )}
      {(enabled || setup) && (
        <>
          <label>
            {enabled ? 'Enter a code to disable' : 'Six-digit code'}
            <input value={code} onChange={(e) => enter(e.target.value)} autoComplete="one-time-code" />
          </label>
          <Button disabled={!code} action={() => change(enabled ? 'disable' : 'enable')}>
            {enabled ? 'Disable' : 'Enable'}
          </Button>
        </>
      )}
      {enabled && (
        <Button confirm="Replace all current recovery codes?" action={() => change('backup-codes')}>
          Replace recovery codes
        </Button>
      )}
      {codes && (
        <Dialog title="Save these one-use recovery codes">
          <div className="sp-two">
            {codes.map((c) => (
              <code key={c}>{c}</code>
            ))}
          </div>
          <Button action={() => show(undefined)}>I’ve saved these codes</Button>
        </Dialog>
      )}
    </section>
  )
}
export default function Account() {
  const { user } = useIdentity(),
    [image, set] = useState<HTMLImageElement>(),
    [avatar, change] = useState(user?.avatar)
  const { pending, error, run } = useAction()
  if (!user) return null
  return (
    <div className="sp-stack">
      <h1>My account</h1>
      <div className="sp-two top">
        <form
          className="box sp-stack"
          onSubmit={(e) => {
            e.preventDefault()
            const data = formData(e)
            void run(async () => {
              const profile = await api<Profile>('auth/profile', 'PUT', { ...data, avatar })
              useIdentity.setState({ user: profile })
              toast('Profile saved')
            })
          }}
        >
          <div className="sp-row">
            {avatar && <img className="sp-avatar" src={avatar} alt="Profile" />}
            <strong>
              {user.email} • {user.role}
            </strong>
          </div>
          <label>
            Profile photo
            <input
              type="file"
              accept="image/*,.heic,.heif"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void run(async () => set(await imageFile(file)))
              }}
            />
          </label>
          {avatar && <Button action={() => change(null)}>Remove photo</Button>}
          {image && (
            <Crop
              image={image}
              save={(url) => {
                change(url)
                set(undefined)
              }}
              close={() => set(undefined)}
            />
          )}
          {(['name', 'phone', 'address', 'city', 'state', 'pincode'] as const).map((k) => (
            <label key={k}>
              {k[0].toUpperCase() + k.slice(1)}
              <input name={k} defaultValue={user[k] || ''} required={k === 'name'} />
            </label>
          ))}
          <Notice>{error}</Notice>
          <button className="btn btn-primary" disabled={pending}>
            Save profile
          </button>
        </form>
        <div className="sp-stack">
          <div className="box sp-stack">
            <h2>Password</h2>
            <PasswordForm />
          </div>
          <TwoFactor />
        </div>
      </div>
    </div>
  )
}
