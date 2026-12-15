// Chiedi alla collezione (idea 60): la "fotografia" della collezione per askCore.ts e,
// per le domande libere e solo con il tuo permesso, la domanda a Gemini attraverso il servizio del bot.
import { db, type CardRec, type SetRec } from '../db'
import type { AskAdvice, AskDeal, AskSnap } from './askCore'
import { session } from './cloud'
import { loadHoldings, loadSales, summarize } from './invest'
import { uniqueValue } from './uniques'
import { movieValue } from './movies'
import { ownedValue, priceFor, histOf, mainLang } from './value'

const r2 = (x: number) => Math.round(x * 100) / 100

/** Consigli di acquisto per il bot e per Chiedi: Oracolo delle carte, Oracolo dei sigillati (se supera la prova)
 *  e, solo come informazione, i sigillati che segui o dei set che stai completando */
export async function buildAdvice(): Promise<AskAdvice | undefined> {
  const { cardDeals, sealedDeals } = await import('./deals')
  const { catLabel, kindOf, listSealedWishes, loadSealed, sealedPrice, searchSealed } = await import('./sealed')
  // i migliori per ogni fascia di prezzo, così c'è qualcosa anche con un budget piccolo
  const bands = [undefined, 100, 50, 20]
  const [cs, ss] = await Promise.all([Promise.all(bands.map((b) => cardDeals(b))), Promise.all(bands.map((b) => sealedDeals(b)))])
  if (!cs[0].loaded) return undefined
  const uniq = <T extends { key: string; p: number }>(l: T[]) => [...new Map(l.map((d) => [d.key, d])).values()].sort((a, b) => b.p - a.p)
  const cards = uniq(cs.flatMap((x) => x.deals)).map((d): AskDeal => ({ name: `${d.name} ${d.card.num}`, sub: d.setName, eur: r2(d.eur), p: d.p, to: d.target, why: d.why }))
  const sealed = uniq(ss.flatMap((x) => x.deals)).map((d): AskDeal => ({ name: d.name, sub: d.setName, eur: r2(d.eur), p: d.p, to: d.target, why: d.why[0] }))

  const look = new Map<number, AskDeal>()
  const rows = new Map(((await loadSealed()) ?? []).map((r) => [r[0], r]))
  for (const w of await listSealedWishes()) {
    const r = rows.get(w.id)
    const eur = r && sealedPrice(r)
    if (eur) look.set(w.id, { name: w.name, sub: `${catLabel(w.cat)} · nei tuoi desideri`, eur })
  }
  const owned = await db.owned.where('game').equals('pokemon').toArray()
  const n = new Map<string, number>()
  for (const o of owned) if (o.total > 0) n.set(o.setKey, (n.get(o.setKey) ?? 0) + 1)
  const sets = (await db.sets.bulkGet([...n.keys()])).filter((s): s is SetRec => !!s && s.total > 0 && n.get(s.key)! < s.total)
  sets.sort((a, b) => n.get(b.key)! / b.total - n.get(a.key)! / a.total)
  for (const s of sets.slice(0, 4)) {
    const hits = (await searchSealed(s.name)) ?? []
    for (const kind of ['box', 'buste', 'display'] as const) {
      const h = hits.find((x) => kindOf(x.row[2]) === kind && x.setName === s.name && x.price && !/^empty|\bcode card/i.test(x.row[1]))
      if (h && !look.has(h.row[0])) look.set(h.row[0], { name: h.row[1], sub: `${catLabel(h.row[2])} · set che stai completando`, eur: h.price! })
    }
  }
  return { cards, sealed, sealedOk: ss[0].ok, look: [...look.values()].slice(0, 20) }
}

export async function buildSnap(): Promise<AskSnap> {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const hist = await db.prices.bulkGet(owned.map((o) => o.cardKey))
  const monthAgo = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
  const { deckLocks } = await import('./myDecks')
  const locks = await deckLocks()
  const out: AskSnap['cards'] = []
  owned.forEach((o, i) => {
    const c = cards[i]
    if (!c) return
    const p = r2(ownedValue(c, o) / o.total)
    const old = histOf(c, hist[i]?.points)?.filter((x) => x.d <= monthAgo).pop()?.p
    const x = o.keep ? 0 : o.total - Math.max(0, (locks.get(o.cardKey) ?? 0) - 1) - 1
    out.push({ k: c.key, name: c.name, num: c.num, set: c.setKey, n: o.total, p, p30: old, ...(x > 0 ? { x } : {}) })
  })
  const have = new Map<string, Set<string>>()
  for (const c of out) (have.get(c.set) ?? have.set(c.set, new Set()).get(c.set)!).add(c.k)
  const sets = (await db.sets.bulkGet([...have.keys()])).filter((s): s is SetRec => !!s)
  const snapSets: AskSnap['sets'] = []
  for (const s of sets) {
    const mine = have.get(s.key)!
    const all = await db.cards.where('setKey').equals(s.key).toArray()
    const missing = all
      .filter((c: CardRec) => !mine.has(c.key))
      .map((c) => ({ name: c.name, num: c.num, p: priceFor(c) ?? 0 }))
      .sort((a, b) => b.p - a.p)
      .slice(0, 5)
    snapSets.push({ k: s.key, name: s.name, have: mine.size, total: s.total || all.length, missing })
  }
  const uniques = await db.uniques.toArray()
  const movies = await db.movies.toArray()
  const sealed = uniques.filter((u) => u.kind === 'sigillato').map((u) => ({ name: u.title, n: u.qty ?? 1, p: r2(uniqueValue(u) / (u.qty ?? 1)) }))
  const [hs, sales] = await Promise.all([loadHoldings(), loadSales()])
  const year = String(new Date().getFullYear())
  const sum = summarize(hs, sales)
  const spentYear = hs.filter((h) => h.paid != null && h.at.startsWith(year)).reduce((a, h) => a + h.paid!, 0) + sales.filter((s) => s.bought?.startsWith(year)).reduce((a, s) => a + s.paid, 0)
  const total = out.reduce((a, c) => a + c.p * c.n, 0) + uniques.reduce((a, u) => a + uniqueValue(u), 0) + movies.reduce((a, m) => a + movieValue(m), 0)
  return {
    at: Date.now(),
    total: r2(total),
    lg: `${mainLang()}2`,
    cards: out,
    sets: snapSets,
    sealed,
    spent: hs.length || sales.length ? { month: sum.spentMonth, year: r2(spentYear) } : undefined,
  }
}

// ---------- Gemini (solo domande libere, solo con il permesso) ----------

/** Indirizzo del servizio del bot (Vercel). Vuoto finché il servizio non è pubblicato. */
export const BOT_URL = (import.meta.env.VITE_BOT_URL as string | undefined) ?? 'https://lmc-bot-nessuno6.vercel.app'
const OK_KEY = 'ask-gemini-ok'
export const geminiAllowed = () => localStorage.getItem(OK_KEY) === '1'
export const setGeminiAllowed = (v: boolean) => (v ? localStorage.setItem(OK_KEY, '1') : localStorage.removeItem(OK_KEY))

export async function askGemini(question: string, context: unknown): Promise<string> {
  if (!BOT_URL) throw new Error('Il servizio per le domande libere non è ancora attivo.')
  const s = await session()
  const r = await fetch(`${BOT_URL}/api/chiedi`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.idToken}` },
    body: JSON.stringify({ question: question.slice(0, 400), context }),
  })
  const j = (await r.json().catch(() => ({}))) as { text?: string; error?: string }
  if (!r.ok || !j.text) throw new Error(j.error ?? 'Gemini non ha risposto: riprova tra poco.')
  return j.text
}
