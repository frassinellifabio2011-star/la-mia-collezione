// Editor delle foto dei pezzi unici: ritaglio, spostamento, zoom, rotazione e raddrizzamento.
// La foto si muove sotto una cornice fissa (come nelle app del telefono): quello che resta
// dentro la cornice è la nuova foto. Non si vedono mai bordi vuoti: zoom e spostamento
// sono limitati in modo che la foto copra sempre tutta la cornice.
import { Check, RotateCcw, RotateCw, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { db } from '../db'

export type Aspect = 'orig' | 'card' | 'square' | 'wide'
export interface EditState {
  aspect: Aspect
  quarter: number // rotazioni di 90° (0-3)
  tilt: number // raddrizzamento in gradi (-15…15)
  zoom: number // 1 = la foto copre appena la cornice
  pan: { x: number; y: number } // spostamento, in frazioni della cornice
}
export const NEW_EDIT: EditState = { aspect: 'orig', quarter: 0, tilt: 0, zoom: 1, pan: { x: 0, y: 0 } }

const ASPECTS: { id: Aspect; label: string }[] = [
  { id: 'orig', label: 'Originale' },
  { id: 'card', label: 'Carta' },
  { id: 'square', label: 'Quadrata' },
  { id: 'wide', label: 'Orizzontale' },
]
const MAX_ZOOM = 5
const MAX_TILT = 15
const OUT_MAX = 1400 // lato lungo della foto salvata, come le foto dei pezzi unici
const rad = (d: number) => (d * Math.PI) / 180
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** Tutte le misure che servono sia per mostrare sia per salvare */
function geometry(img: HTMLImageElement, s: EditState, box: { w: number; h: number }) {
  const W = img.naturalWidth
  const H = img.naturalHeight
  const odd = s.quarter % 2 === 1
  const w2 = odd ? H : W // dimensioni dopo le rotazioni di 90°
  const h2 = odd ? W : H
  const ratio = s.aspect === 'card' ? 63 / 88 : s.aspect === 'square' ? 1 : s.aspect === 'wide' ? 88 / 63 : w2 / h2
  const FW = Math.min(box.w, box.h * ratio)
  const FH = FW / ratio
  const t = rad(Math.abs(s.tilt))
  // il rettangolo che la foto (inclinata) deve coprire
  const needW = FW * Math.cos(t) + FH * Math.sin(t)
  const needH = FW * Math.sin(t) + FH * Math.cos(t)
  const S = Math.max(needW / w2, needH / h2) * s.zoom
  // lo spostamento si limita sugli assi della foto inclinata
  const a = rad(s.tilt)
  const limU = Math.max(0, (S * w2 - needW) / 2)
  const limV = Math.max(0, (S * h2 - needH) / 2)
  const clampPan = (p: { x: number; y: number }) => {
    const u = clamp(p.x * Math.cos(a) + p.y * Math.sin(a), -limU, limU)
    const v = clamp(-p.x * Math.sin(a) + p.y * Math.cos(a), -limV, limV)
    return { x: u * Math.cos(a) - v * Math.sin(a), y: u * Math.sin(a) + v * Math.cos(a) }
  }
  const P = clampPan({ x: s.pan.x * FW, y: s.pan.y * FH })
  return { W, H, FW, FH, S, P, clampPan, angle: s.quarter * 90 + s.tilt }
}

/** Disegna la parte dentro la cornice e la restituisce come nuova foto */
async function render(img: HTMLImageElement, s: EditState, box: { w: number; h: number }): Promise<Blob> {
  const g = geometry(img, s, box)
  const k = Math.min(1 / g.S, OUT_MAX / Math.max(g.FW, g.FH)) // pixel veri per pixel dello schermo
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(g.FW * k))
  canvas.height = Math.max(1, Math.round(g.FH * k))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(canvas.width / 2 + g.P.x * k, canvas.height / 2 + g.P.y * k)
  ctx.rotate(rad(g.angle))
  ctx.scale(g.S * k, g.S * k)
  ctx.drawImage(img, -g.W / 2, -g.H / 2)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Impossibile salvare la foto'))), 'image/webp', 0.9))
}

export function PhotoEditor({
  imageKey,
  initial = NEW_EDIT,
  onDone,
  onClose,
}: {
  imageKey: string
  initial?: EditState
  onDone: (blob: Blob, state: EditState) => void | Promise<void>
  onClose: () => void
}) {
  const [img, setImg] = useState<HTMLImageElement>()
  const [s, setS] = useState<EditState>(initial)
  const [box, setBox] = useState({ w: 300, h: 400 })
  const [touching, setTouching] = useState(false)
  const [busy, setBusy] = useState(false)
  const stage = useRef<HTMLDivElement>(null)

  // carica la foto
  useEffect(() => {
    let url: string | undefined
    let alive = true
    db.images.get(imageKey).then((r) => {
      if (!r || !alive) return
      url = URL.createObjectURL(r.blob)
      const i = new Image()
      i.onload = () => alive && setImg(i)
      i.src = url
    })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [imageKey])

  // spazio disponibile per la cornice
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setBox({ w: Math.max(100, el.clientWidth - 40), h: Math.max(100, el.clientHeight - 40) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // niente scorrimento della pagina sotto, Esc per chiudere
  useEffect(() => {
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const g = img ? geometry(img, s, box) : undefined

  // ---- gesti: un dito sposta, due dita ingrandiscono ----
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; zoom: number } | null>(null)
  const dist = () => {
    const [a, b] = [...pointers.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const setPanPx = (p: { x: number; y: number }) => {
    if (!g) return
    const c = g.clampPan(p)
    setS((v) => ({ ...v, pan: { x: c.x / g.FW, y: c.y / g.FH } }))
  }
  const onDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) pinch.current = { d: dist(), zoom: s.zoom }
    setTouching(true)
  }
  const onMove = (e: React.PointerEvent) => {
    const old = pointers.current.get(e.pointerId)
    if (!old || !g) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) setPanPx({ x: g.P.x + e.clientX - old.x, y: g.P.y + e.clientY - old.y })
    else if (pinch.current && pointers.current.size === 2) {
      const z = clamp((pinch.current.zoom * dist()) / Math.max(1, pinch.current.d), 1, MAX_ZOOM)
      setS((v) => ({ ...v, zoom: z }))
    }
  }
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (!pointers.current.size) setTouching(false)
  }
  const onWheel = (e: React.WheelEvent) => setS((v) => ({ ...v, zoom: clamp(v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, MAX_ZOOM) }))

  const rotate = (dir: 1 | -1) => setS((v) => ({ ...v, quarter: (v.quarter + dir + 4) % 4, pan: { x: 0, y: 0 } }))
  const changed = JSON.stringify(s) !== JSON.stringify(NEW_EDIT)

  const done = async () => {
    if (!img || busy) return
    setBusy(true)
    try {
      // la posizione salvata è quella davvero usata (già dentro i limiti)
      const final = g ? { ...s, pan: { x: g.P.x / g.FW, y: g.P.y / g.FH } } : s
      await onDone(await render(img, final, box), final)
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="photo-editor" role="dialog" aria-modal="true" aria-label="Sistema la foto">
      <div className="pe-bar">
        <button className="pe-icon" onClick={onClose} aria-label="Annulla">
          <X />
        </button>
        <span className="pe-title">Sistema la foto</span>
        <button className="pe-done" onClick={done} disabled={!img || busy}>
          <Check />
          Fatto
        </button>
      </div>

      <div
        ref={stage}
        className={`pe-stage ${touching ? 'touching' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
      >
        {img && g ? (
          <>
            <img
              className="pe-img"
              src={img.src}
              alt=""
              draggable={false}
              style={{
                width: g.W,
                height: g.H,
                transform: `translate(-50%, -50%) translate(${g.P.x}px, ${g.P.y}px) rotate(${g.angle}deg) scale(${g.S})`,
              }}
            />
            <div className="pe-frame" style={{ width: g.FW, height: g.FH }}>
              <i className="pe-grid" />
            </div>
          </>
        ) : (
          <div className="pe-loading" />
        )}
      </div>

      <div className="pe-tools">
        <div className="pe-aspects" role="radiogroup" aria-label="Forma">
          {ASPECTS.map((a) => (
            <button key={a.id} role="radio" aria-checked={s.aspect === a.id} className={s.aspect === a.id ? 'on' : ''} onClick={() => setS((v) => ({ ...v, aspect: a.id }))}>
              <span className={`pe-shape ${a.id}`} />
              {a.label}
            </button>
          ))}
        </div>

        <label className="pe-slider">
          <span>Raddrizza</span>
          <input type="range" min={-MAX_TILT} max={MAX_TILT} step={0.5} value={s.tilt} onChange={(e) => setS((v) => ({ ...v, tilt: Number(e.target.value) }))} />
          <button className="pe-val num" onClick={() => setS((v) => ({ ...v, tilt: 0 }))} aria-label="Raddrizzamento a zero">
            {s.tilt > 0 ? '+' : s.tilt < 0 ? '−' : ''}
            {Math.abs(s.tilt).toLocaleString('it-IT')}°
          </button>
        </label>
        <label className="pe-slider">
          <span>Zoom</span>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={s.zoom} onChange={(e) => setS((v) => ({ ...v, zoom: Number(e.target.value) }))} />
          <span className="pe-val num">{s.zoom.toLocaleString('it-IT', { maximumFractionDigits: 1 })}×</span>
        </label>

        <div className="pe-actions">
          <button onClick={() => rotate(-1)} aria-label="Ruota a sinistra">
            <RotateCcw />
            Ruota
          </button>
          <button onClick={() => rotate(1)} aria-label="Ruota a destra">
            <RotateCw />
            Ruota
          </button>
          <button onClick={() => setS(NEW_EDIT)} disabled={!changed}>
            <Undo2 />
            Ripristina
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
