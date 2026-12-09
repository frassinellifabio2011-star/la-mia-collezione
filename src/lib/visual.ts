// Riconoscimento "a vista": confrontiamo il disegno della foto con le immagini delle carte.
// Versione 2:
// 1. trova la carta nella foto (diversa dallo sfondo): centro, inclinazione e dimensione, e la raddrizza
// 2. di ogni disegno fa un'impronta con tre parti:
//    - forme in scala di grigi (normalizzate: luce e contrasto non contano)
//    - direzione dei contorni, cella per cella (ancora meno sensibile alla luce)
//    - colori dopo aver tolto la dominante della luce (calda o fredda)
// 3. prova piccoli spostamenti e scale attorno alla carta trovata e tiene il confronto migliore
// Si calcola tutto sul telefono; le impronte delle carte restano salvate per le volte dopo.
import { db, getMeta, setMeta } from '../db'
import type { CardLike } from '../components/CardImage'

const GW = 16 // forme: 16×12 punti
const GH = 12
const HW = 48 // contorni: immagine 48×36, celle 6×6 → 8×6 celle, 8 direzioni
const HH = 36
const CELL = 6
const BINS = 8
const CW = 4 // colori: 4×3 zone
const CH = 3
const CACHE_KEY = 'visualPrints2'

export interface Print {
  g: number[] // grigi normalizzati (media 0, deviazione 1)
  h: number[] // istogrammi delle direzioni dei contorni, normalizzati
  c: number[] // colori delle zone, senza la dominante della luce
}

/** Dove sta la carta nell'immagine: centro, inclinazione (radianti), larghezza e altezza */
interface CardBox {
  cx: number
  cy: number
  a: number
  w: number
  h: number
}

/** La parte del disegno dentro la carta: senza bordi, nome in alto e testo in basso */
const ART = { x: 0.1, y: 0.11, w: 0.8, h: 0.42 }

/** Disegna la zona del disegno della carta (anche inclinata) su una tela w×h */
function artCanvas(src: CanvasImageSource, box: CardBox, w: number, h: number, art = ART) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  const ax = -box.w / 2 + art.x * box.w
  const ay = -box.h / 2 + art.y * box.h
  ctx.scale(w / (art.w * box.w), h / (art.h * box.h))
  ctx.translate(-ax, -ay)
  ctx.rotate(-box.a)
  ctx.translate(-box.cx, -box.cy)
  ctx.drawImage(src, 0, 0)
  return ctx.getImageData(0, 0, w, h).data
}

function printOf(src: CanvasImageSource, box: CardBox): Print {
  // forme e colori dalla tela piccola
  const px = artCanvas(src, box, GW, GH)
  const g: number[] = []
  for (let i = 0; i < px.length; i += 4) g.push(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])
  const mean = g.reduce((a, b) => a + b, 0) / g.length
  const sd = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length) || 1
  // colori: ogni canale diviso per la sua media (via la dominante della luce)
  const avg = [0, 0, 0]
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += px[i + k]
  for (let k = 0; k < 3; k++) avg[k] = avg[k] / (px.length / 4) || 1
  const col: number[] = []
  for (let zy = 0; zy < CH; zy++)
    for (let zx = 0; zx < CW; zx++) {
      const sum = [0, 0, 0]
      let n = 0
      for (let y = (zy * GH) / CH; y < ((zy + 1) * GH) / CH; y++)
        for (let x = (zx * GW) / CW; x < ((zx + 1) * GW) / CW; x++) {
          const i = (y * GW + x) * 4
          for (let k = 0; k < 3; k++) sum[k] += px[i + k] / avg[k]
          n++
        }
      const tot = sum[0] + sum[1] + sum[2] || 1
      col.push(sum[0] / tot, sum[1] / tot, sum[2] / tot)
    }
  // contorni: direzione del gradiente, cella per cella
  const big = artCanvas(src, box, HW, HH)
  const lum = new Float32Array(HW * HH)
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * big[i * 4] + 0.587 * big[i * 4 + 1] + 0.114 * big[i * 4 + 2]
  const cellsX = HW / CELL
  const cellsY = HH / CELL
  const hist = new Array(cellsX * cellsY * BINS).fill(0)
  for (let y = 1; y < HH - 1; y++)
    for (let x = 1; x < HW - 1; x++) {
      const gx = lum[y * HW + x + 1] - lum[y * HW + x - 1]
      const gy = lum[(y + 1) * HW + x] - lum[(y - 1) * HW + x]
      const mag = Math.hypot(gx, gy)
      if (mag < 1) continue
      let ang = Math.atan2(gy, gx)
      if (ang < 0) ang += Math.PI // direzione senza verso
      const bin = Math.min(BINS - 1, Math.floor((ang / Math.PI) * BINS))
      const cell = Math.floor(y / CELL) * cellsX + Math.floor(x / CELL)
      hist[cell * BINS + bin] += mag
    }
  // normalizzazione per cella (la luce non conta) e poi su tutto
  for (let c = 0; c < cellsX * cellsY; c++) {
    let n = 0
    for (let b = 0; b < BINS; b++) n += hist[c * BINS + b] ** 2
    n = Math.sqrt(n) + 1e-3
    for (let b = 0; b < BINS; b++) hist[c * BINS + b] = Math.min(0.4, hist[c * BINS + b] / n)
  }
  const hn = Math.sqrt(hist.reduce((a, b) => a + b * b, 0)) || 1
  return { g: g.map((v) => (v - mean) / sd), h: hist.map((v) => v / hn), c: col }
}

/** 0 = identiche; più alto = più diverse */
export function distance(a: Print, b: Print) {
  let shape = 0
  for (let i = 0; i < a.g.length; i++) shape += a.g[i] * b.g[i]
  const corr = shape / a.g.length // correlazione −1…1
  let cos = 0
  for (let i = 0; i < a.h.length; i++) cos += a.h[i] * b.h[i]
  let color = 0
  for (let i = 0; i < a.c.length; i++) color += Math.abs(a.c[i] - b.c[i])
  return (1 - corr) * 0.8 + (1 - cos) * 2.2 + (color / a.c.length) * 6
}

/**
 * Trova la carta nella foto: i punti diversi dallo sfondo (che si stima dai bordi della foto)
 * formano una macchia; centro, inclinazione e area della macchia danno la carta.
 */
function findCard(bmp: ImageBitmap): CardBox | undefined {
  const S = 180
  const k = S / Math.max(bmp.width, bmp.height)
  const w = Math.max(8, Math.round(bmp.width * k))
  const h = Math.max(8, Math.round(bmp.height * k))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, w, h)
  const px = ctx.getImageData(0, 0, w, h).data
  // sfondo: mediana dei colori lungo il bordo della foto
  const ring: number[][] = [[], [], []]
  const m = Math.max(2, Math.round(Math.min(w, h) * 0.04))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x >= m && x < w - m && y >= m && y < h - m) continue
      const i = (y * w + x) * 4
      for (let ch = 0; ch < 3; ch++) ring[ch].push(px[i + ch])
    }
  const med = ring.map((v) => v.sort((a, b) => a - b)[v.length >> 1])
  const diff = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) diff[i] = Math.abs(px[i * 4] - med[0]) + Math.abs(px[i * 4 + 1] - med[1]) + Math.abs(px[i * 4 + 2] - med[2])
  // soglia automatica (Otsu) sulle differenze
  const hist = new Array(256).fill(0)
  for (const d of diff) hist[Math.min(255, Math.round(d / 3))]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0
  let wB = 0
  let best = 0
  let th = 20
  for (let i = 0; i < 256; i++) {
    wB += hist[i]
    if (!wB) continue
    const wF = w * h - wB
    if (!wF) break
    sumB += i * hist[i]
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2
    if (between > best) [best, th] = [between, i]
  }
  th = Math.max(th, 8) * 3
  // momenti della macchia (solo i punti diversi dallo sfondo)
  let n = 0
  let sx = 0
  let sy = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (diff[y * w + x] > th) {
        n++
        sx += x
        sy += y
      }
  if (n < w * h * 0.06 || n > w * h * 0.92) return undefined
  const mx = sx / n
  const my = sy / n
  let mxx = 0
  let myy = 0
  let mxy = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (diff[y * w + x] > th) {
        mxx += (x - mx) ** 2
        myy += (y - my) ** 2
        mxy += (x - mx) * (y - my)
      }
  // asse principale della macchia: la carta è in verticale, l'inclinazione è lo scarto dalla verticale
  const phi = 0.5 * Math.atan2(2 * mxy, mxx - myy) // angolo dell'asse lungo rispetto all'orizzontale
  let a = phi - Math.PI / 2
  while (a < -Math.PI / 2) a += Math.PI
  while (a > Math.PI / 2) a -= Math.PI
  if (Math.abs(a) > Math.PI / 4) a = 0 // carta di traverso: non ci fidiamo
  const cw = Math.sqrt((n * 63) / 88)
  const ch = (cw * 88) / 63
  return { cx: mx / k, cy: my / k, a, w: cw / k, h: ch / k }
}

/**
 * La carta trovata nella foto, raddrizzata: tutta e la fascia in basso (dove sono numero e sigla del set),
 * in grigio e con più contrasto, pronte per la lettura del testo. Vuoto se la carta non si trova.
 */
export async function cardTextRegions(
  file: Blob,
  bands: [number, number][] = [
    [0.84, 1],
    [0, 1],
  ],
): Promise<HTMLCanvasElement[]> {
  const bmp = await createImageBitmap(file)
  const box = findCard(bmp)
  const out: HTMLCanvasElement[] = []
  if (box) {
    const scale = Math.min(3, 1400 / box.w) // circa 1400 px di larghezza: il testo piccolo si legge
    for (const [y0, y1] of bands) {
      const c = document.createElement('canvas')
      c.width = Math.round(box.w * scale)
      c.height = Math.round(box.h * (y1 - y0) * scale)
      const ctx = c.getContext('2d')!
      ctx.filter = 'grayscale(1) contrast(1.6)'
      ctx.scale(scale, scale)
      ctx.translate(box.w / 2, box.h / 2 - y0 * box.h)
      ctx.rotate(-box.a)
      ctx.translate(-box.cx, -box.cy)
      ctx.drawImage(bmp, 0, 0)
      out.push(c)
    }
  }
  bmp.close()
  return out
}

/** Per il riconoscimento nuovo: il disegno della carta trovata nella foto (o, se non la trova, una carta 63:88 al centro) */
export async function photoArt(file: Blob, art: { x: number; y: number; w: number; h: number }, w: number, h: number): Promise<{ px: Uint8ClampedArray; found: boolean }> {
  const bmp = await createImageBitmap(file)
  try {
    const found = findCard(bmp)
    let box = found
    if (!box) {
      let cw = bmp.width * 0.85
      let ch = cw * (88 / 63)
      if (ch > bmp.height * 0.85) {
        ch = bmp.height * 0.85
        cw = ch * (63 / 88)
      }
      box = { cx: bmp.width / 2, cy: bmp.height / 2, a: 0, w: cw, h: ch }
    }
    return { px: artCanvas(bmp, box, w, h, art), found: !!found }
  } finally {
    bmp.close()
  }
}

/** Impronte della foto: la carta trovata (con piccoli spostamenti e scale) più tre ritagli centrali di riserva */
const photoMemo = new WeakMap<Blob, Promise<Print[]>>()
/** Impronte della foto, calcolate una volta sola per foto */
export function photoPrints(file: Blob): Promise<Print[]> {
  let p = photoMemo.get(file)
  if (!p) photoMemo.set(file, (p = computePhotoPrints(file)))
  return p
}
async function computePhotoPrints(file: Blob): Promise<Print[]> {
  const bmp = await createImageBitmap(file)
  const W = bmp.width
  const H = bmp.height
  const out: Print[] = []
  const found = findCard(bmp)
  if (found) {
    for (const s of [0.94, 1, 1.06])
      for (const [dx, dy] of [
        [0, 0],
        [-0.03, 0],
        [0.03, 0],
        [0, -0.03],
        [0, 0.03],
      ]) {
        if (s !== 1 && (dx || dy)) continue
        out.push(printOf(bmp, { ...found, cx: found.cx + dx * found.w, cy: found.cy + dy * found.h, w: found.w * s, h: found.h * s }))
      }
  }
  // riserva: carta 63:88 al centro, grande e più stretta (se lo sfondo confonde la ricerca)
  for (const k of [1, 0.85, 0.7]) {
    let cw = W * k
    let ch = cw * (88 / 63)
    if (ch > H * k) {
      ch = H * k
      cw = ch * (63 / 88)
    }
    out.push(printOf(bmp, { cx: W / 2, cy: H / 2, a: 0, w: cw, h: ch }))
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
  cache ??= (await getMeta<Cache>(CACHE_KEY)) ?? {}
  return cache
}
async function flush() {
  if (dirty && cache) await setMeta(CACHE_KEY, cache)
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
    const w = img.naturalWidth
    const h = img.naturalHeight
    const p = printOf(img, { cx: w / 2, cy: h / 2, a: 0, w, h })
    c[card.key] = p
    dirty = true
    return p
  } catch {
    return undefined
  } finally {
    if (revoke) URL.revokeObjectURL(revoke)
  }
}

// Impronte imparate dalle tue foto: quando confermi una carta riconosciuta, la tua foto diventa
// un riferimento in più per quella carta (la volta dopo la trova anche con la tua luce e il tuo tavolo).
const USER_KEY = 'visualUser'
let learned: Record<string, Print[]> | undefined
async function getLearned() {
  learned ??= (await getMeta<Record<string, Print[]>>(USER_KEY)) ?? {}
  return learned
}
/** Dopo aver tolto delle foto imparate: rilegge la prossima volta */
export function resetLearned() {
  learned = undefined
}
/** Ricorda la foto come esempio di questa carta (al massimo 3 esempi per carta) */
export async function rememberLook(file: Blob, cardKey: string) {
  const prints = await photoPrints(file)
  if (!prints.length) return
  const l = await getLearned()
  l[cardKey] = [prints[0], ...(l[cardKey] ?? [])].slice(0, 3)
  await setMeta(USER_KEY, l)
}

/** Ordina le carte dalla più simile alla foto. Restituisce anche la distanza (più bassa = più simile) */
export async function rankByLook<T extends CardLike>(
  file: Blob,
  cards: T[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ card: T; d: number }[]> {
  const photo = await photoPrints(file)
  const mine = await getLearned()
  const out: { card: T; d: number }[] = []
  let done = 0
  // a gruppi di 8, per non intasare la rete
  for (let i = 0; i < cards.length; i += 8) {
    const batch = cards.slice(i, i + 8)
    const prints = await Promise.all(batch.map((c) => cardPrint(c)))
    batch.forEach((card, j) => {
      const p = prints[j]
      const refs = [...(p ? [p] : []), ...(mine[card.key] ?? [])]
      if (refs.length) out.push({ card, d: Math.min(...refs.flatMap((r) => photo.map((ph) => distance(ph, r)))) })
    })
    done += batch.length
    onProgress?.(done, cards.length)
  }
  await flush()
  return out.sort((a, b) => a.d - b.d)
}

/** Prepara le impronte di molte carte in anticipo (es. prima della fiera, per riconoscere senza rete) */
export async function warmPrints(cards: CardLike[], onProgress?: (done: number, total: number) => void) {
  let done = 0
  for (let i = 0; i < cards.length; i += 8) {
    await Promise.all(cards.slice(i, i + 8).map((c) => cardPrint(c)))
    done += Math.min(8, cards.length - i)
    onProgress?.(done, cards.length)
    if (i % 200 === 0) await flush()
  }
  await flush()
}
