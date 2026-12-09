// Riconoscimento nuovo: il modello DINOv2-small (Meta, licenza Apache 2.0) gira sul telefono e fa un'impronta
// del disegno della foto; la confronta con le impronte di tutte le carte Pokémon, preparate ogni notte
// su GitHub (scripts/impronte.mjs). Modello, motore e impronte si scaricano una volta e restano nella cache:
// dopo funziona anche senza rete. La foto non esce mai dal telefono.
import wasmUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import glueUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'
import { getMeta, setMeta } from '../db'

export const MODEL_URL = 'https://huggingface.co/onnx-community/dinov2-small/resolve/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d/onnx/model_quantized.onnx'
const DATA = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/impronte/v1'
const CACHE = 'lmc-dino-v1'
const ON_KEY = 'riconoscimento-nuovo' // localStorage: '1' acceso, '0' spento, assente = mai scelto
const LEARN_KEY = 'riconoscimento-impara'
// uguali a scripts/impronte.mjs
const ART = { x: 0.07, y: 0.1, w: 0.86, h: 0.45 }
const W = 252
const H = 168
const D = 384
const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

export const dinoChoice = (): 'on' | 'off' | undefined => {
  const v = localStorage.getItem(ON_KEY)
  return v === '1' ? 'on' : v === '0' ? 'off' : undefined
}
export const setDinoOn = (on: boolean) => localStorage.setItem(ON_KEY, on ? '1' : '0')
export const learnOn = () => localStorage.getItem(LEARN_KEY) !== '0'
export const setLearnOn = (on: boolean) => localStorage.setItem(LEARN_KEY, on ? '1' : '0')
export const dinoSupported = () => typeof WebAssembly === 'object' && 'caches' in window

const FILES = () => [
  { url: MODEL_URL, label: 'modello' },
  { url: wasmUrl, label: 'motore' },
  { url: `${DATA}/carte.json`, label: 'elenco' },
  { url: `${DATA}/impronte.bin`, label: 'impronte' },
]

export interface DinoInfo {
  ready: boolean
  cards: number
  updated?: string
  bytes: number
}

/** È tutto scaricato? */
export async function dinoInfo(): Promise<DinoInfo> {
  if (!dinoSupported()) return { ready: false, cards: 0, bytes: 0 }
  const c = await caches.open(CACHE)
  let ready = true
  let bytes = 0
  for (const f of FILES()) {
    const r = await c.match(f.url)
    if (!r) ready = false
    else bytes += Number(r.headers.get('x-size') ?? 0)
  }
  const info = await c.match(`${DATA}/info.json`)
  const j = info ? ((await info.json()) as { cards: number; updated: string }) : undefined
  return { ready, cards: j?.cards ?? 0, updated: j?.updated, bytes }
}

/** Scarica (o aggiorna) modello, motore e impronte, dicendo quanti byte sono arrivati */
export async function downloadDino(onProgress?: (got: number, total: number) => void, only?: string[]) {
  const c = await caches.open(CACHE)
  // grandezze note in anticipo per la barra (il modello ~24 MB, il motore ~11 MB, le impronte ~8 MB)
  const guess: Record<string, number> = { modello: 24.4e6, motore: 11.2e6, elenco: 0.4e6, impronte: 7.7e6 }
  const list = FILES().filter((f) => !only || only.includes(f.label))
  const total = list.reduce((a, f) => a + guess[f.label], 0)
  let before = 0
  for (const f of list) {
    const res = await fetch(f.url, { cache: 'no-store' })
    if (!res.ok || !res.body) throw new Error(`Download non riuscito (${f.label})`)
    const reader = res.body.getReader()
    const parts: Uint8Array[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      got += value.length
      onProgress?.(before + Math.min(got, guess[f.label]), total)
    }
    before += guess[f.label]
    const blob = new Blob(parts as BlobPart[])
    await c.put(f.url, new Response(blob, { headers: { 'x-size': String(got), 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' } }))
  }
  const info = await fetch(`${DATA}/info.json`, { cache: 'no-store' })
  if (info.ok) await c.put(`${DATA}/info.json`, info)
  index = undefined
  onProgress?.(total, total)
}

/** Ogni settimana, se c'è rete, aggiorna le impronte (le carte nuove) senza riscaricare il modello */
export async function refreshIndexIfOld() {
  try {
    const i = await dinoInfo()
    if (!i.ready || !navigator.onLine) return
    const last = Number(localStorage.getItem('riconoscimento-agg') ?? 0)
    if (Date.now() - last < 7 * 86400e3) return
    const remote = (await (await fetch(`${DATA}/info.json`, { cache: 'no-store' })).json()) as { cards: number }
    localStorage.setItem('riconoscimento-agg', String(Date.now()))
    if (remote.cards > i.cards) await downloadDino(undefined, ['elenco', 'impronte'])
  } catch {
    /* riprova la prossima volta */
  }
}

/** Toglie tutto dal telefono */
export async function removeDino() {
  await caches.delete(CACHE)
  index = undefined
  session = undefined
}

async function cached(url: string): Promise<ArrayBuffer> {
  const r = await (await caches.open(CACHE)).match(url)
  if (!r) throw new Error('Riconoscimento nuovo non scaricato')
  return r.arrayBuffer()
}

type Ort = typeof import('onnxruntime-web/wasm')
let ortP: Promise<Ort> | undefined
let session: Promise<import('onnxruntime-web/wasm').InferenceSession> | undefined
async function getSession() {
  session ??= (async () => {
    ortP ??= import('onnxruntime-web/wasm')
    const ort = await ortP
    ort.env.wasm.numThreads = 1 // GitHub Pages non permette i thread condivisi
    ort.env.wasm.wasmBinary = await cached(wasmUrl)
    // il pezzo di collegamento (20 KB) è tra i file dell'app tenuti offline
    ort.env.wasm.wasmPaths = { mjs: new URL(glueUrl, location.href).href }
    return ort.InferenceSession.create(new Uint8Array(await cached(MODEL_URL)), { executionProviders: ['wasm'] })
  })()
  try {
    return await session
  } catch (e) {
    session = undefined
    throw e
  }
}

/** Impronta di un disegno (pixel RGBA W×H) → 384 numeri di lunghezza 1 */
async function embedPixels(px: Uint8ClampedArray): Promise<Float32Array> {
  const sess = await getSession()
  const ort = await ortP!
  const t = new Float32Array(3 * W * H)
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) t[c * W * H + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c]
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) })
  const h = out[sess.outputNames[0]]
  const data = h.data as Float32Array
  const N = h.dims[1]
  const v = new Float32Array(D)
  for (let n = 1; n < N; n++) for (let d = 0; d < D; d++) v[d] += data[n * D + d]
  let s = 0
  for (let d = 0; d < D; d++) s += v[d] * v[d]
  s = Math.sqrt(s) || 1
  for (let d = 0; d < D; d++) v[d] /= s
  return v
}

const memo = new WeakMap<Blob, Promise<{ v: Float32Array; found: boolean }>>()
/** Impronta del disegno della foto (una volta per foto) */
export function photoEmbedding(file: Blob) {
  let p = memo.get(file)
  if (!p) {
    p = (async () => {
      const { photoArt } = await import('./visual')
      const { px, found } = await photoArt(file, ART, W, H)
      return { v: await embedPixels(px), found }
    })()
    memo.set(file, p)
    p.catch(() => memo.delete(file))
  }
  return p
}

interface Index {
  keys: string[] // chiavi delle carte nell'app ("pokemon:sv03-125")
  sets: string[] // chiavi dei set ("pokemon:sv03")
  vec: Int8Array
  norm: Float32Array
  pos: Map<string, number>
}
let index: Promise<Index> | undefined
async function getIndex() {
  index ??= (async () => {
    const list = JSON.parse(new TextDecoder().decode(await cached(`${DATA}/carte.json`))) as [string, string][]
    const vec = new Int8Array(await cached(`${DATA}/impronte.bin`))
    const norm = new Float32Array(list.length)
    for (let i = 0; i < list.length; i++) {
      let s = 0
      for (let d = 0; d < D; d++) s += vec[i * D + d] ** 2
      norm[i] = Math.sqrt(s) || 1
    }
    const keys = list.map(([s, n]) => `pokemon:${s}-${n}`)
    return { keys, sets: list.map(([s]) => `pokemon:${s}`), vec, norm, pos: new Map(keys.map((k, i) => [k, i])) }
  })()
  try {
    return await index
  } catch (e) {
    index = undefined
    throw e
  }
}

const simAt = (ix: Index, i: number, q: Float32Array) => {
  let s = 0
  const o = i * D
  for (let d = 0; d < D; d++) s += ix.vec[o + d] * q[d]
  return s / ix.norm[i]
}

/** Somiglianza con le foto che hai corretto tu (fino a 3 per carta) */
type Learned = Record<string, number[][]>
let learned: Learned | undefined
const getLearned = async () => (learned ??= (await getMeta<Learned>('dinoUser')) ?? {})
const simLearned = (q: Float32Array, refs: number[][] | undefined) => {
  let best = -1
  for (const r of refs ?? []) {
    let s = 0
    let n = 0
    for (let d = 0; d < D; d++) {
      s += r[d] * q[d]
      n += r[d] * r[d]
    }
    best = Math.max(best, s / (Math.sqrt(n) || 1))
  }
  return best
}

export interface DinoHit {
  key: string
  setKey: string
  sim: number // somiglianza (coseno): con le foto vere di solito 0,55–0,85 per la carta giusta
  mine?: boolean // trovata grazie a una tua foto imparata
}

/** Le carte più simili alla foto, in tutto il catalogo (più quelle che hai insegnato tu) */
export async function nearest(file: Blob, k = 8): Promise<{ hits: DinoHit[]; found: boolean }> {
  const [{ v, found }, ix, mine] = await Promise.all([photoEmbedding(file), getIndex(), getLearned()])
  const top: DinoHit[] = []
  const push = (h: DinoHit) => {
    const at = top.findIndex((x) => x.key === h.key)
    if (at >= 0) {
      if (top[at].sim >= h.sim) return
      top.splice(at, 1)
    }
    if (top.length < k || h.sim > top[top.length - 1].sim) {
      top.push(h)
      top.sort((a, b) => b.sim - a.sim)
      if (top.length > k) top.pop()
    }
  }
  for (let i = 0; i < ix.keys.length; i++) {
    const s = simAt(ix, i, v)
    if (top.length < k || s > top[top.length - 1].sim) push({ key: ix.keys[i], setKey: ix.sets[i], sim: s })
  }
  for (const [key, refs] of Object.entries(mine)) {
    const s = simLearned(v, refs)
    if (s > 0) push({ key, setKey: key.replace(/-[^-]+$/, ''), sim: s, mine: true })
  }
  return { hits: top, found }
}

/** Somiglianza della foto con carte precise (quelle lette dal numero); undefined se la carta non ha impronta */
export async function simFor(file: Blob, keys: string[]): Promise<Map<string, number>> {
  const [{ v }, ix, mine] = await Promise.all([photoEmbedding(file), getIndex(), getLearned()])
  const out = new Map<string, number>()
  for (const k of keys) {
    const i = ix.pos.get(k)
    const s = Math.max(i == null ? -1 : simAt(ix, i, v), simLearned(v, mine[k]))
    if (s > -1) out.set(k, s)
  }
  return out
}

/** Pronto a riconoscere? (scaricato e acceso) */
export async function dinoReady() {
  return dinoChoice() === 'on' && (await dinoInfo()).ready
}

/** Ricorda la foto come esempio di questa carta (al massimo 3 per carta) */
export async function rememberDino(file: Blob, cardKey: string) {
  if (!learnOn()) return
  const { v } = await photoEmbedding(file)
  const l = await getLearned()
  l[cardKey] = [Array.from(v, (x) => Math.round(x * 508) / 508), ...(l[cardKey] ?? [])].slice(0, 3)
  await setMeta('dinoUser', l)
}

/** Le carte che hai insegnato (con il riconoscimento nuovo e con quello di prima) */
export async function learnedCards(): Promise<{ key: string; n: number }[]> {
  const a = await getLearned()
  const b = (await getMeta<Record<string, unknown[]>>('visualUser')) ?? {}
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].map((key) => ({ key, n: (a[key]?.length ?? 0) + (b[key]?.length ?? 0) }))
}
export async function forgetLearned(key?: string) {
  const a = await getLearned()
  const b = (await getMeta<Record<string, unknown[]>>('visualUser')) ?? {}
  if (key) {
    delete a[key]
    delete b[key]
  } else {
    for (const k of Object.keys(a)) delete a[k]
    for (const k of Object.keys(b)) delete b[k]
  }
  await setMeta('dinoUser', a)
  await setMeta('visualUser', b)
  const { resetLearned } = await import('./visual')
  resetLearned()
}

/** La somiglianza in percentuale per chi guarda: 0,50 (carta qualsiasi) → 0%, 0,80 (tipico della carta giusta) → 91%,
 *  0,83 e oltre → 99% (soglie in src/lib/recognize.ts) */
export function simPercent(sim: number) {
  return Math.max(0, Math.min(99, Math.round(((sim - 0.5) / 0.33) * 100)))
}
