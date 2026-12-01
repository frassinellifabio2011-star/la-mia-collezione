// Riconoscimento "a vista": confrontiamo il disegno della foto con le immagini delle carte.
// Ogni immagine diventa un'impronta piccola (forme in scala di grigi + colori medi):
// si calcola sul telefono, e le impronte delle carte restano salvate per le volte dopo.
import { db, getMeta, setMeta } from '../db'
import type { CardLike } from '../components/CardImage'

const GW = 16 // impronta delle forme: 16×12 punti
const GH = 12
const CW = 4 // impronta dei colori: 4×3 zone
const CH = 3

export interface Print {
  g: number[] // grigi normalizzati (media 0, deviazione 1)
  c: number[] // colori medi delle zone (r,g,b 0…1)
}

/** La parte del disegno: senza bordi, nome in alto e testo in basso */
function artBox(w: number, h: number) {
  return { x: w * 0.1, y: h * 0.11, w: w * 0.8, h: h * 0.42 }
}

function printOf(src: CanvasImageSource, w: number, h: number, crop = artBox(w, h)): Print {
  const c = document.createElement('canvas')
  c.width = GW
  c.height = GH
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, GW, GH)
  const px = ctx.getImageData(0, 0, GW, GH).data
  const g: number[] = []
  for (let i = 0; i < px.length; i += 4) g.push(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])
  const mean = g.reduce((a, b) => a + b, 0) / g.length
  const sd = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length) || 1
  const col: number[] = []
  for (let zy = 0; zy < CH; zy++)
    for (let zx = 0; zx < CW; zx++) {
      let r = 0,
        gg = 0,
        b = 0,
        n = 0
      for (let y = (zy * GH) / CH; y < ((zy + 1) * GH) / CH; y++)
        for (let x = (zx * GW) / CW; x < ((zx + 1) * GW) / CW; x++) {
          const i = (y * GW + x) * 4
          r += px[i]
          gg += px[i + 1]
          b += px[i + 2]
          n++
        }
      col.push(r / n / 255, gg / n / 255, b / n / 255)
    }
  return { g: g.map((v) => (v - mean) / sd), c: col }
}

/** 0 = identiche; più alto = più diverse */
export function distance(a: Print, b: Print) {
  let shape = 0
  for (let i = 0; i < a.g.length; i++) shape += a.g[i] * b.g[i]
  const corr = shape / a.g.length // correlazione −1…1
  let color = 0
  for (let i = 0; i < a.c.length; i++) color += Math.abs(a.c[i] - b.c[i])
  return (1 - corr) + (color / a.c.length) * 2
}

/**
 * La foto della carta: cerchiamo il rettangolo della carta (più chiaro o più scuro dello sfondo
 * ai bordi) e prendiamo il disegno. Se non lo troviamo, usiamo il centro con le proporzioni giuste.
 */
export async function photoPrints(file: Blob): Promise<Print[]> {
  const bmp = await createImageBitmap(file)
  const W = bmp.width,
    H = bmp.height
  // rettangolo carta 63:88 il più grande possibile al centro, più due misure più strette
  // (la carta spesso non riempie tutta la foto)
  const out: Print[] = []
  for (const k of [1, 0.85, 0.7]) {
    let cw = W * k,
      ch = cw * (88 / 63)
    if (ch > H * k) {
      ch = H * k
      cw = ch * (63 / 88)
    }
    const x = (W - cw) / 2,
      y = (H - ch) / 2
    const a = artBox(cw, ch)
    out.push(printOf(bmp, W, H, { x: x + a.x, y: y + a.y, w: a.w, h: a.h }))
  }
  bmp.close()
  return out
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => res(img)
    img.onerror = rej
    img.src = src
  })
}

type Cache = Record<string, Print>
let cache: Cache | undefined
let dirty = false
async function getCache() {
  cache ??= (await getMeta<Cache>('visualPrints')) ?? {}
  return cache
}
async function flush() {
  if (dirty && cache) await setMeta('visualPrints', cache)
  dirty = false
}

/** Impronta di una carta (dalla foto caricata o dall'immagine del catalogo) */
async function cardPrint(card: CardLike): Promise<Print | undefined> {
  const c = await getCache()
  if (c[card.key]) return c[card.key]
  let src: string | undefined
  let revoke: string | undefined
  const photoKey = card.photoKey ?? (card.hasPhoto ? card.key : undefined)
  if (photoKey) {
    const rec = await db.images.get(photoKey)
    if (rec) src = revoke = URL.createObjectURL(rec.blob)
  }
  src ??= card.img ?? card.imgAlt
  if (!src) return undefined
  try {
    const img = await loadImg(src)
    const p = printOf(img, img.naturalWidth, img.naturalHeight)
    c[card.key] = p
    dirty = true
    return p
  } catch {
    return undefined
  } finally {
    if (revoke) URL.revokeObjectURL(revoke)
  }
}

/** Ordina le carte dalla più simile alla foto. Restituisce anche la distanza (sotto ~0.9 = molto simile) */
export async function rankByLook<T extends CardLike>(
  file: Blob,
  cards: T[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ card: T; d: number }[]> {
  const photo = await photoPrints(file)
  const out: { card: T; d: number }[] = []
  let done = 0
  // a gruppi di 8, per non intasare la rete
  for (let i = 0; i < cards.length; i += 8) {
    const batch = cards.slice(i, i + 8)
    const prints = await Promise.all(batch.map((c) => cardPrint(c)))
    batch.forEach((card, j) => {
      const p = prints[j]
      if (p) out.push({ card, d: Math.min(...photo.map((ph) => distance(ph, p))) })
    })
    done += batch.length
    onProgress?.(done, cards.length)
  }
  await flush()
  return out.sort((a, b) => a.d - b.d)
}
