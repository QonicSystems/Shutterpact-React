import { useState, useEffect, useRef, type PointerEvent } from 'react'
import { useData, download, invalidate } from '../../services/http'
import { Button, mutate, Result, stamp, Notice } from '../../components/ui'
import type { Agreement as Contract } from './types'
export default function Agreement({ id, readonly }: { id: string; readonly: boolean }) {
  const path = 'bookings/' + id + '/contract',
    data = useData<Contract>(path)
  return (
    <section className="box sp-stack">
      <h2>Service agreement</h2>
      <Result query={data}>
        {(c) => (
          <>
            {c.signed && (
              <>
                <strong>
                  Signed by {c.signerName} · {stamp(c.signedAt)}
                </strong>
                <Button action={() => download(path + '.pdf', 'Agreement.pdf')}>Download agreement</Button>
              </>
            )}
            <details open={!c.signed && !readonly}>
              <summary>Contract terms</summary>
              <ol>
                {c.terms.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </details>
            {!c.signed && (readonly ? <p>Unsigned</p> : <Signature agreement={c} path={path} />)}
          </>
        )}
      </Result>
    </section>
  )
}
function Signature({ agreement: c, path }: { agreement: Contract; path: string }) {
  const [name, set] = useState(c.customerName),
    canvas = useRef<HTMLCanvasElement>(null),
    [now, tick] = useState(Date.now),
    [written, mark] = useState(false),
    drawing = useRef<number | undefined>(undefined)
  const left = c.deadline ? Math.max(0, Math.ceil((c.deadline - now) / 1000)) : null
  useEffect(() => {
    if (!c.deadline) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [c.deadline])
  useEffect(() => {
    if (left === 0) void invalidate()
  }, [left])
  function draw(e: PointerEvent<HTMLCanvasElement>, start = false) {
    const el = e.currentTarget,
      rect = el.getBoundingClientRect(),
      ctx = el.getContext('2d')!,
      x = ((e.clientX - rect.left) * el.width) / rect.width,
      y = ((e.clientY - rect.top) * el.height) / rect.height
    if (start) {
      el.setPointerCapture(e.pointerId)
      drawing.current = e.pointerId
      ctx.beginPath()
      ctx.moveTo(x, y)
    } else if (drawing.current === e.pointerId) {
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      ctx.lineTo(x, y)
      ctx.stroke()
      mark(true)
    }
  }
  if (left === 0) return <Notice>The signing period has ended. Contact the studio for assistance.</Notice>
  return (
    <>
      {left !== null && (
        <strong>
          Sign within {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </strong>
      )}
      <label>
        Full legal name
        <input value={name} onChange={(e) => set(e.target.value)} />
      </label>
      <p>Draw your signature below to accept these terms.</p>
      <canvas
        ref={canvas}
        width={360}
        height={120}
        className="signature"
        aria-label="Draw your signature"
        onPointerDown={(e) => draw(e, true)}
        onPointerMove={(e) => draw(e)}
        onLostPointerCapture={() => (drawing.current = undefined)}
      />
      <div className="sp-row">
        <Button
          action={() => {
            canvas.current?.getContext('2d')?.clearRect(0, 0, 360, 120)
            mark(false)
          }}
        >
          Clear
        </Button>
        <Button
          disabled={!written || !name.trim()}
          variant="primary"
          message="Agreement signed"
          action={() =>
            mutate(path + '/sign', 'POST', {
              signerName: name.trim(),
              signature: canvas.current!.toDataURL(),
            })
          }
        >
          Sign &amp; accept
        </Button>
      </div>
    </>
  )
}
