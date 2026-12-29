// Piano del mese (idea 58): cosa vendere (obiettivo raggiunto), cosa comprare con il budget (consigli dell'Oracolo)
// e cosa tenere. Si prepara la prima volta che lo apri nel mese e resta fermo (record "x:plan:AAAA-MM"),
// così i consigli non cambiano ogni giorno; "Rifai il piano" lo ricalcola.
import { cardDeals, pickBuys, sealedDeals, type Deal } from './deals'
import { getExtra, putExtra } from './extras'
import { getInvPrefs, loadHoldings, loadSales, reached, summarize, today, type Holding } from './invest'
import { maxPrice, worthIt } from './planCore'
import { loadReprints } from './sealed'

export interface PlanBuy {
  key: string // carta "pokemon:…" o sigillato "cm:<id>"
  type: 'card' | 'sealed'
  name: string
  sub: string
  eur: number
  target: number
  p: number
  why?: string
  apiId?: string
  img?: string
  tcg?: number
  cat?: string
  cmId?: number
}
export interface PlanSnap {
  month: string // AAAA-MM
  made: number
  sell: string[] // investimenti con l'obiettivo raggiunto
  buy: PlanBuy[]
  keep: string[]
}

const KEY = (m: string) => `x:plan:${m}`
export const thisMonth = () => today().slice(0, 7)

function toBuy(d: Deal): PlanBuy {
  return d.type === 'card'
    ? { key: d.key, type: 'card', name: d.name, sub: d.setName, eur: d.eur, target: d.target, p: d.p, why: d.why, apiId: d.apiId, img: 'img' in d.card ? d.card.img : undefined }
    : { key: d.key, type: 'sealed', name: d.name, sub: d.setName, eur: d.eur, target: d.target, p: d.p, why: d.why[0], tcg: d.row[8], cat: d.row[2], cmId: d.row[0] }
}

export async function makePlan(): Promise<PlanSnap> {
  const [hs, sales, prefs] = await Promise.all([loadHoldings(), loadSales(), getInvPrefs()])
  const s = summarize(hs, sales)
  const left = prefs.budget != null ? Math.max(0, prefs.budget - s.spentMonth) : undefined
  const top = left != null ? maxPrice(left) : undefined
  const [cards, sealed] = await Promise.all([cardDeals(top, worthIt).catch(() => ({ deals: [] })), sealedDeals(top, worthIt).catch(() => ({ deals: [] }))])
  const sell = reached(hs).map((h) => h.key)
  const keep = hs.filter((h) => !sell.includes(h.key)).sort((a, b) => b.value - a.value).slice(0, 5).map((h) => h.key)
  const snap: PlanSnap = { month: thisMonth(), made: Date.now(), sell, buy: pickBuys([...cards.deals, ...sealed.deals], left).map(toBuy), keep }
  await putExtra(KEY(snap.month), snap)
  return snap
}

export async function getPlan(): Promise<PlanSnap> {
  return (await getExtra<PlanSnap>(KEY(thisMonth()))) ?? makePlan()
}

export interface PlanView {
  snap: PlanSnap
  sell: { h?: Holding; key: string; done: boolean }[]
  buy: { b: PlanBuy; done: boolean }[]
  keep: { h: Holding; label: string }[]
  todo: number
  done: number
  budget?: number
  spentMonth: number
}

/** Il piano con lo stato di oggi: vendite e acquisti fatti si spuntano da soli */
export async function planView(snap: PlanSnap): Promise<PlanView> {
  const [hs, sales, prefs, reprints] = await Promise.all([loadHoldings(), loadSales(), getInvPrefs(), loadReprints().catch(() => ({}) as Record<string, unknown>)])
  const s = summarize(hs, sales)
  const byKey = new Map(hs.map((h) => [h.key, h]))
  const soldNow = new Set(sales.filter((x) => x.at.slice(0, 7) === snap.month).map((x) => x.key))
  const boughtNow = new Set<string>()
  for (const h of hs)
    if (h.at.slice(0, 7) === snap.month) {
      boughtNow.add(h.key)
      if (h.unique?.cmId) boughtNow.add(`cm:${h.unique.cmId}`)
    }
  const sell = snap.sell.map((key) => ({ key, h: byKey.get(key), done: soldNow.has(key) || !byKey.has(key) }))
  const buy = snap.buy.map((b) => ({ b, done: boughtNow.has(b.key) }))
  const keep = snap.keep
    .map((k) => byKey.get(k))
    .filter((h): h is Holding => !!h)
    .map((h) => ({
      h,
      label:
        h.unique?.cmExp != null && reprints[String(h.unique.cmExp)]
          ? 'rischio ristampa'
          : h.target != null && h.each >= h.target * 0.9
            ? 'vicino all’obiettivo'
            : h.paid != null && h.value < h.paid
              ? 'sotto quanto l’hai pagato: aspetta'
              : 'stabile',
    }))
  const all = [...sell.map((x) => x.done), ...buy.map((x) => x.done)]
  return { snap, sell, buy, keep, todo: all.length, done: all.filter(Boolean).length, budget: prefs.budget, spentMonth: s.spentMonth }
}
