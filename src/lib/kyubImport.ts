// Importazione dagli screenshot "Condividi" di Kyub: legge le tue liste (possedute,
// scambiabili, mancanti), ritaglia le immagini delle carte e aggiorna un set personalizzato.
// Tutto avviene sul dispositivo: immagini e testo non vengono inviati a nessun server.
import { addTombstones, db, type CardRec } from '../db'
import { addCustomCard, changeQty, createCustomSet, updateCardByUser } from './catalog'
import { analyzeKyub, compareNums, findBadge, numSortKey, parseLabel, type KyubList, type Pixels, type Rect } from './kyubLayout'

export interface KyubItem {
  id: string
  set?: string // titolo del set letto sullo screenshot
  list: KyubList
  num?: string
  name?: string
  section?: string
  spare?: number // copie scambiabili (bollino ×N, altrimenti 1)
  check?: string // motivo per cui conviene controllare
  image: Blob
  thumb: string // URL per l'anteprima
}

let workerPromise: Promise<import('tesseract.js').Worker> | null = null
async function getWorker() {
  workerPromise ??= (async () => {
    const { createWorker, PSM } = await import('tesseract.js')
    const w = await createWorker('eng')
    await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE })
    return w
  })()
  return workerPromise
}

/** Ritaglio ingrandito, in scala di grigi e invertito (testo chiaro su scuro → scuro su chiaro) */
function prepCrop(src: HTMLCanvasElement, r: Rect, mode: 'normal' | 'threshold') {
  const k = mode === 'normal' ? 2 : 3
  const c = document.createElement('canvas')
  c.width = r.w * k
  c.height = r.h * k
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height)
  const im = ctx.getImageData(0, 0, c.width, c.height)
  const d = im.data
  let lo = 255,
    hi = 0
  const g = new Uint8ClampedArray(d.length / 4)
  for (let i = 0; i < g.length; i++) {
    const v = 255 - (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2])
    g[i] = v
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  for (let i = 0; i < g.length; i++) {
    const v = mode === 'threshold' ? (g[i] > 110 ? 255 : 0) : ((g[i] - lo) * 255) / Math.max(1, hi - lo)
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v
  }
  ctx.putImageData(im, 0, 0)
  return c
}

async function readText(src: HTMLCanvasElement, r: Rect, mode: 'normal' | 'threshold' = 'normal') {
  const w = await getWorker()
  const { data } = await w.recognize(prepCrop(src, r, mode))
  return data.text.trim()
}

function cropBlob(src: HTMLCanvasElement, r: Rect): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = r.w
  c.height = r.h
  c.getContext('2d')!.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h)
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Immagine non valida'))), 'image/jpeg', 0.9))
}

/** Legge uno screenshot di Kyub */
export async function readKyubShot(
  file: Blob,
  onCard?: (done: number, total: number) => void,
): Promise<{ list?: KyubList; items: KyubItem[]; title?: string }> {
  const bmp = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const pix: Pixels = { data: im.data, width: im.width, height: im.height, channels: 4 }
  const page = analyzeKyub(pix)
  if (!page.list) return { items: [] }

  // titolo "Le mie possedute · Release the Creat…": ci dice di che set si tratta
  let title: string | undefined
  {
    const s = canvas.width / 1080
    const t = await readText(canvas, { x: Math.round(40 * s), y: Math.round(35 * s), w: Math.round(780 * s), h: Math.round(60 * s) })
    // "Le mie possedute · Release the Creat…" (il punto in mezzo a volte si legge "-" o "+")
    title =
      t
        .replace(/^.*?\b(possedute|scambiabili|mancanti)\b\s*\W*\s*/i, '')
        .replace(/(\.{2,}|…)\s*$/, '')
        .trim() || undefined
  }
  const sectionName = new Map<number, string>()
  for (const s of page.sections) sectionName.set(s.rect.y, (await readText(canvas, s.rect)).replace(/[^\p{L}\p{N} ]/gu, '').trim())

  const items: KyubItem[] = []
  for (const [i, sl] of page.slots.entries()) {
    onCard?.(i, page.slots.length)
    let { num, name } = parseLabel(await readText(canvas, sl.label))
    // numero senza cifre (es. "PRS" per PR5): seconda lettura con un'altra preparazione
    if (!num || !/\d/.test(num)) {
      const again = parseLabel(await readText(canvas, sl.label, 'threshold'))
      if (again.num) num = again.num
      name ??= again.name
    }
    const badge = page.list === 'scambiabili' ? findBadge(pix, sl.badge) : undefined
    const image = await cropBlob(canvas, sl.card)
    items.push({
      id: Math.random().toString(36).slice(2),
      list: page.list,
      num,
      name,
      section: sl.section ? sectionName.get(sl.section.y) : undefined,
      spare: page.list === 'scambiabili' ? (badge?.qty ?? 1) : undefined,
      set: title,
      check: !num ? (name ? 'solo il nome: scegli la carta' : 'numero non letto') : badge && !badge.sure ? 'quantità da controllare' : undefined,
      image,
      thumb: URL.createObjectURL(image),
    })
  }
  return { list: page.list, items, title }
}

const isTier = (s?: string) => !s || /^tier\b/i.test(s)
const group = (n: string) => numSortKey(n)[0]

/**
 * Sistema i numeri letti guardando tutte le pagine insieme:
 * - un prefisso che compare una o due volte soltanto è quasi sempre un errore di lettura ("B55" → "55");
 * - lo stesso numero in due sezioni vere diverse (es. P7 "Preorder Boom" e P7 "Preorder Explosion")
 *   sono due carte diverse: alla meno comune aggiungiamo il nome della sezione.
 */
export function reconcile(items: KyubItem[]) {
  const counts = new Map<string, number>()
  for (const it of items) if (it.num) counts.set(group(it.num), (counts.get(group(it.num)) ?? 0) + 1)
  for (const it of items) {
    if (!it.num) continue
    // solo lettere che il lettore scambia per cifre o segni (P, S, R… sono prefissi veri)
    const m = it.num.match(/^([BEFIL])(\d+)$/)
    if (m && (counts.get(group(it.num)) ?? 0) <= 2 && counts.has('')) {
      it.num = m[2]
      it.check ??= 'numero corretto in automatico'
    }
  }
  // sezioni "vere" (non le fasce Tier A/B/C che sono tue) per numero
  const sections = new Map<string, Map<string, number>>()
  for (const it of items) {
    if (!it.num || isTier(it.section)) continue
    const m = sections.get(it.num) ?? new Map<string, number>()
    m.set(it.section!, (m.get(it.section!) ?? 0) + 1)
    sections.set(it.num, m)
  }
  const sectionSize = new Map<string, number>()
  for (const it of items) if (it.num && !isTier(it.section)) sectionSize.set(`${group(it.num)}|${it.section}`, (sectionSize.get(`${group(it.num)}|${it.section}`) ?? 0) + 1)
  for (const it of items) {
    if (!it.num || isTier(it.section)) continue
    const secs = [...(sections.get(it.num)?.keys() ?? [])]
    if (secs.length < 2) continue
    const main = secs.sort((a, b) => (sectionSize.get(`${group(it.num!)}|${b}`) ?? 0) - (sectionSize.get(`${group(it.num!)}|${a}`) ?? 0))[0]
    if (it.section !== main) it.num = `${it.num} ${it.section!.split(' ').pop()}`
  }
  return items
}

export interface KyubSummary {
  owned: number // carte possedute
  spares: number // copie scambiabili
  missing: number
  cards: { num: string; name?: string; qty: number; image: Blob; status: KyubList }[]
}

/** Una voce per carta: quantità = 1 (posseduta) + copie scambiabili; 0 se mancante */
export function summarize(items: KyubItem[]): KyubSummary {
  // Totale = la copia che tieni + le copie da scambiare. Le fasce "Tier A/B/C" delle
  // scambiabili sono una tua classifica (ci sono anche carte che ti mancano): non sono copie.
  const map = new Map<string, { num: string; name?: string; owned: boolean; missing: boolean; spare: number; image: Blob; fromTrade: boolean }>()
  for (const it of items) {
    if (!it.num) continue
    const c = map.get(it.num) ?? { num: it.num, name: it.name, owned: false, missing: false, spare: 0, image: it.image, fromTrade: true }
    c.name ??= it.name
    if (it.list === 'possedute') c.owned = true
    if (it.list === 'scambiabili' && !isTier(it.section)) c.spare += it.spare ?? 1
    if (it.list === 'mancanti') c.missing = true
    // meglio l'immagine delle possedute/mancanti: nelle scambiabili il bollino "×2" copre un angolo
    if (it.list !== 'scambiabili' && c.fromTrade) {
      c.image = it.image
      c.fromTrade = false
    }
    map.set(it.num, c)
  }
  const cards = [...map.values()]
    .map((c) => {
      const qty = c.owned || (c.spare && !c.missing) ? 1 + c.spare : 0
      return { num: c.num, name: c.name, qty, image: c.image, status: (qty === 0 ? 'mancanti' : qty > 1 ? 'scambiabili' : 'possedute') as KyubList }
    })
    .sort((a, b) => compareNums(a.num, b.num))
  return {
    owned: cards.filter((c) => c.qty > 0).length,
    spares: cards.reduce((s, c) => s + Math.max(0, c.qty - 1), 0),
    missing: cards.filter((c) => c.qty === 0).length,
    cards,
  }
}

/** Applica l'importazione a un set personalizzato (o ne crea uno nuovo) */
export async function applyKyub(
  sum: KyubSummary,
  target: { setKey?: string; newName?: string; catalogId?: string },
  opts: { photos: 'missing' | 'all' | 'none'; quantities: boolean },
) {
  let setKey = target.setKey
  if (!setKey) {
    setKey = await createCustomSet({ name: target.newName || 'Set da Kyub', publisher: 'Tomodachi Press', entries: [] })
    if (target.catalogId) await db.sets.update(setKey, { catalogId: target.catalogId })
  }
  const norm = (n: string) => n.toUpperCase().replace(/\s+/g, ' ').replace(/(^|\D)0+(\d)/g, '$1$2')
  const existing = new Map((await db.cards.where('setKey').equals(setKey).toArray()).map((c) => [norm(c.num), c]))
  let added = 0,
    photos = 0,
    qtyChanged = 0
  for (const c of sum.cards) {
    let card = existing.get(norm(c.num))
    if (!card) {
      await addCustomCard(setKey, { num: c.num, name: c.name ?? `Carta ${c.num}` })
      const all = await db.cards.where('setKey').equals(setKey).toArray()
      card = all.find((x) => x.num === c.num)!
      existing.set(norm(c.num), card)
      added++
    } else if (c.name && /^carta\s/i.test(card.name)) {
      await updateCardByUser(card.key, { name: c.name })
    }
    const hasPhoto = !!(card.photoKey || card.hasPhoto)
    if (opts.photos === 'all' || (opts.photos === 'missing' && !hasPhoto)) {
      const key = `photo:${Math.random().toString(36).slice(2, 10)}`
      await db.images.put({ key, blob: c.image })
      const old = card.photoKey
      await updateCardByUser(card.key, { photoKey: key, hasPhoto: false })
      if (old) {
        await db.images.delete(old)
        await addTombstones([old])
      }
      photos++
    }
    if (opts.quantities) {
      const o = await db.owned.get(card.key)
      const delta = c.qty - (o?.total ?? 0)
      if (delta) {
        await changeQty(card as CardRec, 'normal', delta)
        qtyChanged++
      }
    }
  }
  // riordina il set: prima i numeri semplici, poi P, PR, TS, LS, S…
  const all = (await db.cards.where('setKey').equals(setKey).toArray()).sort((a, b) => compareNums(a.num, b.num))
  await db.transaction('rw', db.cards, async () => {
    for (const [idx, c] of all.entries()) if (c.idx !== idx) await db.cards.update(c.key, { idx })
  })
  await db.sets.update(setKey, { total: all.length, userAt: Date.now() })
  return { setKey, added, photos, qtyChanged }
}

const normTitle = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '')

/** Raggruppa gli screenshot per set (i titoli sono tagliati in modi diversi: "Release the Crea…", "Release the Creatur…") */
export function groupBySet(items: KyubItem[]) {
  const groups: { title: string; items: KyubItem[] }[] = []
  for (const it of items) {
    const t = normTitle(it.set ?? '')
    const g = groups.find((g) => {
      const o = normTitle(g.title)
      const n = Math.min(o.length, t.length, 14)
      return n >= 6 ? o.slice(0, n) === t.slice(0, n) : !t || !o
    })
    if (g) {
      g.items.push(it)
      if ((it.set ?? '').length > g.title.length) g.title = it.set!
    } else groups.push({ title: it.set ?? 'Set senza titolo', items: [it] })
  }
  return groups
}

const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Carte con solo il nome: le abbiniamo alle carte del set scelto, se il nome è di una sola carta */
export function resolveByName(items: KyubItem[], cards: { num: string; name: string }[]) {
  return items.map((it) => {
    if (it.num || !it.name) return it
    const n = normName(it.name)
    if (n.length < 3) return it
    const exact = cards.filter((c) => normName(c.name) === n)
    const hits = exact.length ? exact : cards.filter((c) => normName(c.name).startsWith(n))
    return hits.length === 1 ? { ...it, num: hits[0].num, check: undefined } : it
  })
}
