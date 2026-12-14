// Perché è cambiato il valore: registro delle copie (giorno per giorno) e dati per valueWhyCore
import { db, getMeta, setMeta, type CardRec, type OwnedRec } from '../db'
import { loadSales } from './invest'
import { listPurchases } from './purchases'
import type { HistoryPoint } from './stats'
import { explain, priceAt, qtyChanges, type Why, type WhyCard, type WhyEvent } from './valueWhyCore'
import { ownedValue, priceFor } from './value'

const today = () => new Date().toLocaleDateString('sv-SE')
interface QtyLast {
  d: string
  q: Record<string, number>
}
interface QtyLog {
  d: string
  k: string
  delta: number
}
let lastRun = 0

/** Fotografa le quantità e registra cosa è cambiato dall'ultima volta (al massimo ogni 10 minuti) */
export async function recordQty() {
  if (Date.now() - lastRun < 10 * 60000) return
  lastRun = Date.now()
  const q: Record<string, number> = {}
  for (const o of await db.owned.toArray()) if (o.total > 0) q[o.cardKey] = o.total
  const prev = await getMeta<QtyLast>('qtylast')
  const d = today()
  if (!prev) {
    await setMeta('qtylogStart', d)
  } else {
    const ch = qtyChanges(prev.q, q)
    if (!ch.length) return
    const log = (await getMeta<QtyLog[]>('qtylog')) ?? []
    log.push(...ch.map((c) => ({ d, k: c.k, delta: c.delta })))
    await setMeta('qtylog', log.slice(-5000))
  }
  await setMeta('qtylast', { d, q })
}

export interface WhyData {
  why: Why
  from: string // giorno di partenza
  partial: boolean // il registro delle copie è iniziato dopo: aggiunte e uscite stimate da acquisti e vendite
}

export async function loadWhy(days: number): Promise<WhyData | undefined> {
  const hist = (await getMeta<HistoryPoint[]>('history')) ?? []
  if (hist.length < 2) return undefined
  const since = new Date(Date.now() - days * 86400000).toLocaleDateString('sv-SE')
  // partenza: l'ultimo valore registrato entro l'inizio del periodo (altrimenti il primo che c'è)
  const ref = [...hist].reverse().find((p) => p.d <= since) ?? hist[0]
  const last = hist[hist.length - 1]
  if (ref === last) return undefined

  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const logStart = (await getMeta<string>('qtylogStart')) ?? today()
  const log = ((await getMeta<QtyLog[]>('qtylog')) ?? []).filter((e) => e.d > ref.d)
  // prima che il registro esistesse: acquisti e vendite segnati
  const early: { k: string; delta: number; d: string }[] = []
  if (logStart > ref.d) {
    for (const p of await listPurchases()) if (p.d > ref.d && p.d < logStart) early.push({ k: p.k, delta: p.n, d: p.d })
    for (const s of await loadSales()) if (s.at > ref.d && s.at < logStart && s.kind !== 'sigillato') early.push({ k: s.key, delta: -1, d: s.at })
  }
  const raw = [...log, ...early]
  const keys = [...new Set([...owned.map((o) => o.cardKey), ...raw.map((e) => e.k)])]
  const cards = new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c]))
  const ownedBy = new Map<string, OwnedRec>(owned.map((o) => [o.cardKey, o]))
  const prices = new Map((await db.prices.bulkGet(owned.map((o) => o.cardKey))).filter((p) => !!p).map((p) => [p!.key, p!.points]))

  const unit = (k: string) => {
    const c = cards.get(k)
    const o = ownedBy.get(k)
    if (c && o && o.total > 0) return ownedValue(c, o) / o.total
    return priceFor(c) ?? 0
  }
  const events: WhyEvent[] = []
  const merged = new Map<string, WhyEvent>()
  for (const e of raw) {
    const m = merged.get(e.k) ?? { k: e.k, name: cards.get(e.k)?.name ?? 'Carta', delta: 0, value: 0, d: e.d }
    m.delta += e.delta
    if (e.d > m.d) m.d = e.d
    merged.set(e.k, m)
  }
  for (const m of merged.values()) {
    if (!m.delta) continue
    m.value = Math.round(Math.abs(m.delta) * unit(m.k) * 100) / 100
    events.push(m)
  }

  const list: WhyCard[] = []
  for (const o of owned) {
    const c = cards.get(o.cardKey)
    if (!c) continue
    const value = ownedValue(c, o)
    const pts = prices.get(o.cardKey)
    const pThen = priceAt(pts, ref.d)
    const pNow = pts?.length ? pts[pts.length - 1].p : undefined
    const ratio = c.manualPrice == null && pThen && pNow ? pThen / pNow : undefined
    list.push({ k: c.key, name: `${c.name} ${c.num}`, value, qty: o.total, ratio, pThen, pNow })
  }
  for (const e of events) {
    const c = cards.get(e.k)
    if (c) e.name = `${c.name} ${c.num}`
  }
  return { why: explain(last.v - ref.v, list, events), from: ref.d, partial: logStart > ref.d }
}
