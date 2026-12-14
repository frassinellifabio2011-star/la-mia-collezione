// Il tuo allenatore: prepara i dati (acquisti, vendite, storico dei prezzi) per coachCore
import { db, type CardRec } from '../db'
import { coach, type Coach, type CoachBuy, type CoachSale } from './coachCore'
import { loadSales } from './invest'
import { cardHist2, loadModel2, loadSets2, splitId } from './oracle2Data'
import { listPurchases } from './purchases'
import { priceFor } from './value'

const DAY = 86400000

/** Quanto era salita la carta nelle 4 settimane prima di una data (storico settimanale dell'Oracolo) */
export function riseBefore(apiId: string, date: string): number | undefined {
  const h = cardHist2(apiId)
  if (!h) return undefined
  const t = new Date(date + 'T12:00:00').getTime()
  let i = -1
  let j = -1
  h.weeks.forEach((w, k) => {
    const wt = new Date(w).getTime()
    if (h.usd[k] && wt <= t) i = k
    if (h.usd[k] && wt <= t - 28 * DAY) j = k
  })
  if (i < 0 || j < 0 || i === j) return undefined
  return h.usd[i]! / h.usd[j]! - 1
}

export async function ensureHist(cards: CardRec[]) {
  const ids = [...new Set(cards.filter((c) => c.game === 'pokemon' && c.apiId).map((c) => splitId(c.apiId)?.set).filter((s): s is string => !!s))]
  if (!ids.length) return
  await loadModel2().catch(() => undefined)
  await loadSets2(ids).catch(() => undefined)
}

let mem: Promise<Coach> | undefined
/** Per gli avvisi: calcolato una volta per sessione */
export const cachedCoach = () => (mem ??= loadCoach())

export async function loadCoach(): Promise<Coach> {
  const [ps, sales] = await Promise.all([listPurchases(), loadSales()])
  const keys = [...new Set([...ps.map((p) => p.k), ...sales.map((s) => s.key)])]
  const cards = new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c]))
  await ensureHist([...cards.values()])
  const buys: CoachBuy[] = ps.map((p) => {
    const c = cards.get(p.k)
    return { k: p.k, name: c?.name ?? 'Carta', w: p.w, p: p.p, n: p.n, m: p.m, rise: c?.game === 'pokemon' ? riseBefore(c.apiId, p.d) : undefined, now: c ? priceFor(c) : undefined }
  })
  const cs: CoachSale[] = sales
    .filter((s) => s.kind !== 'sigillato')
    .map((s) => {
      const c = cards.get(s.key)
      return { k: s.key, name: s.name, got: s.got, ref: s.ref, now: c ? priceFor(c) : undefined }
    })
  return coach(buys, cs)
}
