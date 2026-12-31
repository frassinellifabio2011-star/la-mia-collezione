// «Consigli»: raccoglie i dati per adviceCore.ts. L'ultimo elenco resta sul telefono, così «Oggi» lo legge subito.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { trustOf } from '../components/PriceTrust'
import { db, getMeta, setMeta, type CardRec, type SetRec } from '../db'
import { combine, freshOf, markSeen, MIN_SELL, type Advice, type Buy, type Forecast2, type Mine, type SeenMap, type Wanted } from './adviceCore'
import { copiesOf, sparesOf, type Copy } from './copies'
import { cardDeals, pickBuys, sealedDeals, type Deal } from './deals'
import { getExtra, putExtra } from './extras'
import { riseOf } from './forecast'
import { hypeFor, loadHype, timesLabel } from './hype'
import { getInvPrefs, loadHoldings, loadSales, summarize, today } from './invest'
import { whenIdle } from './lazyPart'
import { deckLocks, spareOf } from './myDecks'
import { month } from './oracle2Card'
import { getModel2, loadModel2, loadSets2, splitId } from './oracle2Data'
import { cardOracle, loadOracle } from './oracleData'
import type { PlanSnap } from './plan'
import { maxPrice, worthIt } from './planCore'
import { listSealedWishes, loadSealed, sealedPrice } from './sealed'
import { wishState } from './sealedCore'
import { loadGroups } from './sellGroups'
import { fitVariant, fromUs, histOf, marketOf, priceFor } from './value'

export * from './adviceCore'
const LAST = 'advice:last' // solo su questo dispositivo
const SEEN = 'x:pref:advice'
export interface AdviceSnap {
  at: number
  sig: string
  list: Advice[]
  noOracle?: boolean // l'Oracolo non è ancora sul telefono: mancano le sue previsioni
}

/** Cambia quando cambiano le tue carte, i desideri, le cose in vendita o il piano */
async function signature() {
  const [o, w, u] = await Promise.all([db.owned.toArray(), db.wishlist.toArray(), db.uniques.toArray()])
  const x = (await db.meta.where('key').startsWith('x:').toArray()).filter((r) => /^x:(sell|plan|sealwish|invsale|seen):|^x:pref:invest$/.test(r.key))
  const last = (rows: { updatedAt?: number }[]) => `${rows.length}.${Math.max(0, ...rows.map((r) => r.updatedAt ?? 0))}`
  return [today().slice(0, 7), last(o), last(w), last(u), x.length, Math.max(0, ...x.map((r) => (r.value as { at?: number })?.at ?? 0))].join('|')
}

export async function makeAdvice(): Promise<AdviceSnap> {
  const sig = await signature()
  const [locks, groups, hs, sales, prefs, wishes, plan, hype, m] = await Promise.all([
    deckLocks(),
    loadGroups(),
    loadHoldings(),
    loadSales(),
    getInvPrefs(),
    db.wishlist.toArray(),
    getExtra<PlanSnap>(`x:plan:${today().slice(0, 7)}`),
    loadHype().catch(() => undefined),
    loadOracle(),
  ])
  await loadModel2()

  // quello che potresti vendere: doppie non tenute, non nei mazzi e non già in vendita, più gli investimenti
  const onSale = new Map<string, number>()
  for (const g of groups) for (const i of g.items) if (i.k) onSale.set(`${i.k}#${i.copy}`, (onSale.get(`${i.k}#${i.copy}`) ?? 0) + i.n)
  const inv = new Map(hs.map((h) => [h.key, h]))
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && ((!o.keep && spareOf(o.total, locks.get(o.cardKey)) > 0) || inv.has(o.cardKey)))
  const cards = new Map((await db.cards.bulkGet([...new Set([...owned.map((o) => o.cardKey), ...wishes.map((w) => w.cardKey)])])).filter((c): c is CardRec => !!c).map((c) => [c.key, c]))
  const sets = new Map((await db.sets.bulkGet([...new Set([...cards.values()].map((c) => c.setKey))])).filter((s): s is SetRec => !!s).map((s) => [s.key, s]))
  const mineRows = owned.flatMap((o) => {
    const card = cards.get(o.cardKey)
    if (!card) return []
    const h = inv.get(o.cardKey)
    const copies = copiesOf(card, o)
    // le copie già in vendita non si consigliano di nuovo
    const gone = copies.reduce((a, c) => a + Math.min(c.n, onSale.get(`${card.key}#${c.id}`) ?? 0), 0)
    if (gone >= o.total) return []
    const free = copies.map((c) => ({ ...c, n: c.n - Math.min(c.n, onSale.get(`${card.key}#${c.id}`) ?? 0) }))
    const spare: Copy[] = o.keep ? [] : sparesOf(free, Math.max(0, spareOf(o.total, locks.get(o.cardKey)) - gone))
    const best = [...spare].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0]
    if (!best && !h) return []
    const price = best?.price ?? h?.each ?? 0
    return price >= MIN_SELL || h?.target != null ? [{ o, card, h, price, spare: spare.reduce((a, c) => a + c.n, 0) }] : []
  })

  // storico dell'Oracolo solo per i set che servono
  const ids = [...mineRows.map((x) => x.card), ...wishes.map((w) => cards.get(w.cardKey))].flatMap((c) => (c?.game === 'pokemon' && c.apiId ? [splitId(c.apiId)?.set ?? ''] : []))
  await loadSets2(ids.filter(Boolean))
  const hist = new Map((await db.prices.bulkGet([...cards.keys()])).filter((x) => !!x).map((x) => [x!.key, x!.points]))
  const see = (card: CardRec) => {
    const f = cardOracle(m, card, sets.get(card.setKey), histOf(card, hist.get(card.key)))
    const v = f?.v2
    const now = priceFor(card, fitVariant(card, 'normal'))
    const o = v && now ? { v: v.verdict, right: v.right, chance: v.chance, target: v.target / now, until: month(v.targetDays) } : undefined
    const t = trustOf(card, hist.get(card.key))
    return { f: f?.f, o, now, trust: t && { level: t.level, why: t.reasons[0] } }
  }
  // il prezzo previsto è della carta Near Mint: lo riporto alla copia di cui parliamo
  const at = (o: ReturnType<typeof see>['o'], price: number): Forecast2 | undefined => o && { ...o, target: Math.round(o.target * price * 100) / 100 }

  const mine: Mine[] = mineRows.map(({ card, h, price, spare }) => {
    const s = see(card)
    const r = s.now && card.manualPrice == null && !fromUs(card) ? riseOf(histOf(card, hist.get(card.key)) ?? [], s.now, marketOf(card)) : undefined
    const row = card.game === 'pokemon' ? hypeFor(hype, card.name) : undefined
    const goal = h?.target != null && h.each >= h.target
    return {
      key: card.key,
      type: 'card',
      name: card.name,
      sub: [sets.get(card.setKey)?.name, card.num].filter(Boolean).join(', '),
      price: goal ? h!.each : price,
      spare,
      goal: h?.target,
      trust: s.trust,
      o: at(s.o, price),
      tieni: s.f?.sell === 'tieni',
      rise: r && r.now - r.before >= 1 ? r.pct : undefined,
      hype: row && row.r >= 1.5 ? timesLabel(row.r) : undefined,
    }
  })
  for (const h of hs) if (h.unique) mine.push({ key: h.key, type: 'sealed', name: h.name, sub: 'sigillato', price: h.each, spare: 0, goal: h.target })

  const want: Wanted[] = wishes.flatMap((w) => {
    const card = cards.get(w.cardKey)
    const price = priceFor(card)
    if (!card || price == null) return []
    const s = see(card)
    return [{ key: card.key, type: 'card' as const, name: card.name, sub: [w.setName ?? sets.get(card.setKey)?.name, card.num].filter(Boolean).join(', '), price, max: w.targetPrice, below: w.targetPrice != null && price <= w.targetPrice, trust: s.trust, o: at(s.o, price) }]
  })
  const sw = await listSealedWishes()
  if (sw.length) {
    const rows = new Map(((await loadSealed().catch(() => undefined)) ?? []).map((r) => [r[0], sealedPrice(r)]))
    for (const w of sw) {
      const price = rows.get(w.id)
      const k = wishState(price, w).kind
      if (price != null && (k === 'under' || k === 'shop')) want.push({ key: `cm:${w.id}`, type: 'sealed', name: w.name, sub: 'sigillato', price, max: k === 'under' ? w.target : undefined, below: true })
    }
  }

  // acquisti: quelli del piano del mese ancora da fare, se l'Oracolo li consiglia ancora; senza piano, i migliori di oggi
  const left = prefs.budget != null ? Math.max(0, prefs.budget - summarize(hs, sales).spentMonth) : undefined
  const top = left != null ? maxPrice(left) : undefined
  const [cd, sd] = await Promise.all([cardDeals(top, worthIt, Infinity).catch(() => ({ deals: [] })), sealedDeals(top, worthIt, Infinity).catch(() => ({ deals: [] }))])
  const deals: Deal[] = [...cd.deals, ...sd.deals]
  const got = new Set(hs.flatMap((h) => [h.key, h.unique?.cmId ? `cm:${h.unique.cmId}` : '']))
  const inPlan = new Set(plan?.buy.map((b) => b.key))
  const picks = pickBuys((plan ? deals.filter((d) => inPlan.has(d.key)) : deals).filter((d) => !got.has(d.key)), left)
  const buys: Buy[] = picks.map((d) => ({ key: d.key, type: d.type, name: d.name, sub: d.setName, price: d.eur, p: d.p, target: d.target, until: month(91), why: d.type === 'card' ? d.why : d.why[0], approx: d.type === 'card' && d.approx }))

  const snap: AdviceSnap = { at: Date.now(), sig, list: combine(mine, want, buys), noOracle: !getModel2() || undefined }
  await setMeta(LAST, snap)
  return snap
}

export const lastAdvice = () => getMeta<AdviceSnap>(LAST)
export const seenAdvice = () => getExtra<SeenMap>(SEEN)
/** I consigli mostrati non sono più nuovi, su nessun dispositivo */
export async function sawAdvice(list: Advice[]) {
  const next = markSeen(list, await seenAdvice(), Date.now())
  if (next) await putExtra(SEEN, next)
}

let running: Promise<AdviceSnap> | undefined
export const freshAdvice = () => (running ??= makeAdvice().finally(() => (running = undefined)))

/** Per «Oggi» e Valore: i consigli nuovi che «Oggi» non dice già. Rifà l'elenco una volta al giorno o se cambia qualcosa di tuo */
export function useNewAdvice(): Advice[] | undefined {
  useEffect(() => {
    whenIdle(async () => {
      const s = await lastAdvice()
      if (!s || Date.now() - s.at > 86400000 || s.sig !== (await signature())) await freshAdvice()
    }, 2500)
  }, [])
  return useLiveQuery(async () => {
    const [s, seen] = await Promise.all([lastAdvice(), seenAdvice()])
    return s && freshOf(s.list, seen).filter((a) => !a.told)
  })
}
