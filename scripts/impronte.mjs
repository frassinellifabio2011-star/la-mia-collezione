// Impronte delle carte per il riconoscimento nuovo (GitHub Actions, ogni notte).
// Per ogni carta Pokémon del catalogo TCGdex (inglese: stessi id e stessi disegni dell'italiano) calcola
// l'impronta del disegno con DINOv2-small (Meta, licenza Apache 2.0): 384 numeri, salvati come interi da -127 a 127.
// Il telefono fa la stessa cosa sulla foto e cerca l'impronta più vicina.
// Lavora a pezzi: tiene quelle già fatte e aggiunge solo le carte nuove (al massimo MAX per volta).
// Uscita (ramo "dati"): impronte/v1/carte.json (["setId","numero"] in ordine), impronte/v1/impronte.bin, impronte/v1/info.json
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const OUT = path.join(process.env.OUT || 'dati', 'impronte', 'v1')
const MAX = Number(process.env.MAX || 7000)
const MINUTES = Number(process.env.MINUTES || 300)
export const MODEL_URL = 'https://huggingface.co/onnx-community/dinov2-small/resolve/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d/onnx/model_quantized.onnx'
// la zona del disegno: deve essere uguale a quella usata dal telefono (src/lib/dino.ts)
const ART = { x: 0.07, y: 0.1, w: 0.86, h: 0.45 }
const W = 252
const H = 168
const D = 384
const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]
const API = 'https://api.tcgdex.net/v2/en'
const started = Date.now()

let ort
try {
  ort = await import('onnxruntime-node')
} catch {
  ort = await import('onnxruntime-web')
}

fs.mkdirSync(OUT, { recursive: true })
const cardsFile = path.join(OUT, 'carte.json')
const binFile = path.join(OUT, 'impronte.bin')
let done = fs.existsSync(cardsFile) ? JSON.parse(fs.readFileSync(cardsFile, 'utf8')) : []
let vecs = fs.existsSync(binFile) ? new Int8Array(fs.readFileSync(binFile)) : new Int8Array(0)
if (vecs.length !== done.length * D) {
  console.log('Impronte non allineate: ricomincio')
  done = []
  vecs = new Int8Array(0)
}
const have = new Set(done.map(([s, n]) => `${s}/${n}`))

const get = async (url, tries = 3) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url)
    if (r.ok) return r
    if (i >= tries || r.status === 404) throw new Error(`${r.status} ${url}`)
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)))
  }
}

// tutte le carte del catalogo, dalle più nuove (servono di più) alle più vecchie
// SETS=sv03.5,sv03 per provare su pochi set
const only = process.env.SETS?.split(',')
const sets = (await (await get(`${API}/sets`)).json()).filter((s) => !/^[A-Z]/.test(s.id) && s.id !== 'tcgp' && (!only || only.includes(s.id)))
const todo = []
for (const s of sets.reverse()) {
  let d
  try {
    d = await (await get(`${API}/sets/${encodeURIComponent(s.id)}`)).json()
  } catch {
    continue
  }
  for (const c of d.cards ?? []) if (c.image && !have.has(`${s.id}/${c.localId}`)) todo.push({ set: s.id, num: c.localId, img: `${c.image}/low.webp` })
}
console.log(`Carte nel catalogo da fare: ${todo.length} (già fatte ${done.length})`)
if (!todo.length) {
  writeInfo()
  process.exit(0)
}

const modelPath = path.join(process.env.RUNNER_TEMP || '/tmp', 'dinov2-small-q.onnx')
if (!fs.existsSync(modelPath)) fs.writeFileSync(modelPath, Buffer.from(await (await get(MODEL_URL)).arrayBuffer()))
const sess = await ort.InferenceSession.create(modelPath)

async function embed(buf) {
  const m = await sharp(buf).metadata()
  const art = await sharp(buf)
    .removeAlpha()
    .extract({ left: Math.round(m.width * ART.x), top: Math.round(m.height * ART.y), width: Math.round(m.width * ART.w), height: Math.round(m.height * ART.h) })
    .resize(W, H, { fit: 'fill' })
    .raw()
    .toBuffer()
  const t = new Float32Array(3 * W * H)
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) t[c * W * H + i] = (art[i * 3 + c] / 255 - MEAN[c]) / STD[c]
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) })
  const h = out[sess.outputNames[0]]
  const N = h.dims[1]
  // media dei pezzi del disegno (senza il primo, che riassume tutto): è la più precisa nelle prove
  const v = new Float32Array(D)
  for (let n = 1; n < N; n++) for (let d = 0; d < D; d++) v[d] += h.data[n * D + d]
  let s = 0
  for (let d = 0; d < D; d++) s += v[d] * v[d]
  s = Math.sqrt(s) || 1
  const q = new Int8Array(D)
  // normalizzata: i valori restano piccoli, li allarghiamo per usare bene gli interi
  for (let d = 0; d < D; d++) q[d] = Math.max(-127, Math.min(127, Math.round((v[d] / s) * 127 * 4)))
  return q
}

const fresh = []
let i = 0
let failed = 0
async function worker() {
  while (i < todo.length && fresh.length < MAX && Date.now() - started < MINUTES * 60e3) {
    const c = todo[i++]
    try {
      const buf = Buffer.from(await (await get(c.img)).arrayBuffer())
      fresh.push({ c, q: await embed(buf) })
    } catch {
      failed++
    }
  }
}
// immagini scaricate in parallelo, con garbo (4 alla volta)
await Promise.all(Array.from({ length: 4 }, worker))

const all = new Int8Array(vecs.length + fresh.length * D)
all.set(vecs)
fresh.forEach((f, k) => all.set(f.q, vecs.length + k * D))
done.push(...fresh.map((f) => [f.c.set, f.c.num]))
fs.writeFileSync(cardsFile, JSON.stringify(done))
fs.writeFileSync(binFile, Buffer.from(all.buffer))
writeInfo()
console.log(`Impronte nuove: ${fresh.length}, non riuscite: ${failed}, totale: ${done.length}, mancano: ${todo.length - fresh.length - failed}`)

function writeInfo() {
  fs.writeFileSync(
    path.join(OUT, 'info.json'),
    JSON.stringify({ v: 1, model: MODEL_URL, dims: D, art: ART, w: W, h: H, scale: 127 * 4, cards: done.length, updated: new Date().toISOString().slice(0, 10) }),
  )
}
