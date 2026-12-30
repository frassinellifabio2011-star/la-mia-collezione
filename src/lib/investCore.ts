// Calcoli degli investimenti (senza database). I dati: lib/invest.ts
// Investimenti: carte singole, sigillati e gradate che compri per rivenderle.
// Un investimento è una carta (OwnedRec.inv) o un sigillato (UniqueRec.inv) con data d'acquisto e obiettivo.
// Il budget del mese e le vendite fatte sono record "x:" sincronizzati tra i dispositivi.
import type { CardRec, OwnedRec, UniqueRec } from '../db'
import { DEFAULT_FEES, netOf, type Fees } from './sell.ts'
import { noPriceCount, ownedValue } from './value.ts'

export type InvKind = 'singola' | 'sigillato' | 'gradata'
export const INV_KIND_LABEL: Record<InvKind, string> = { singola: 'Singole', sigillato: 'Sigillati', gradata: 'Gradate' }

export interface Holding {
  key: string // chiave della carta o del sigillato
  kind: InvKind
  name: string
  n: number // copie o pezzi
  paid?: number // pagato in totale
  value: number // valore oggi in totale
  each: number // valore di un pezzo
  target?: number // obiettivo di vendita per pezzo
  at: string // data d'acquisto
  card?: CardRec
  unique?: UniqueRec
}

export interface Sale {
  id: string
  key: string
  name: string
  kind: InvKind
  paid: number // quanto era costato il pezzo venduto
  got: number // quanto hai incassato (già tolte le commissioni)
  at: string // data di vendita
  bought?: string // data d'acquisto
  ref?: number // prezzo di mercato del pezzo quel giorno (per imparare a che prezzo vendi)
  f?: 2 // conti nuovi (inglese Near Mint)
  l?: string // lingua di quel prezzo (manca nelle vendite vecchie: prezzo unico)
}

export const today = () => new Date().toLocaleDateString('sv-SE')
const r2 = (x: number) => Math.round(x * 100) / 100

// ---------- calcoli (senza database: si provano da soli in tests/invest.test.mts) ----------

/** Giorni passati dall'acquisto */
export const daysSince = (at: string, now = Date.now()) => Math.max(0, Math.floor((now - new Date(at + 'T12:00:00').getTime()) / 86400000))

/** "da 3 giorni", "da 2 settimane", "da 4 mesi" */
export function heldFor(at: string, now = Date.now()) {
  const d = daysSince(at, now)
  if (d < 1) return 'da oggi'
  if (d < 14) return d === 1 ? 'da ieri' : `da ${d} giorni`
  if (d < 60) return `da ${Math.round(d / 7)} settimane`
  const m = Math.round(d / 30.4)
  return m < 24 ? `da ${m} mesi` : `da ${Math.round(m / 12)} anni`
}

/** Quanto incasseresti vendendo un pezzo su Cardmarket (commissione e imballo tolti) */
export const netSale = (price: number, fees: Fees = DEFAULT_FEES.cardmarket) => Math.max(0, netOf(price, fees))

export interface Summary {
  paid: number
  value: number
  gain: number // valore − pagato (solo dove sai quanto hai pagato)
  pct?: number
  net: number // guadagno se vendessi tutto oggi, commissioni tolte
  count: number
  spentMonth: number
  sold: number // guadagno già incassato con le vendite
}

export function summarize(hs: Holding[], sales: Sale[], fees: Fees = DEFAULT_FEES.cardmarket, month = today().slice(0, 7)): Summary {
  let paid = 0,
    valueKnown = 0,
    value = 0,
    net = 0,
    count = 0,
    spentMonth = 0
  for (const h of hs) {
    value += h.value
    count += h.n
    if (h.paid != null) {
      paid += h.paid
      valueKnown += h.value
      net += h.n * netSale(h.each, fees) - h.paid
      if (h.at.startsWith(month)) spentMonth += h.paid
    }
  }
  const gain = valueKnown - paid
  const sold = sales.reduce((a, s) => a + s.got - s.paid, 0)
  // anche quello che hai comprato e già rivenduto in questo mese conta nel budget
  spentMonth += sales.filter((s) => s.bought?.startsWith(month)).reduce((a, s) => a + s.paid, 0)
  return { paid: r2(paid), value: r2(value), gain: r2(gain), pct: paid > 0 ? gain / paid : undefined, net: r2(net), count, spentMonth: r2(spentMonth), sold: r2(sold) }
}

/** Gli investimenti che hanno raggiunto il prezzo a cui volevi venderli */
export const reached = (hs: Holding[]) => hs.filter((h) => h.target != null && h.each >= h.target)

export function holdingOfCard(card: CardRec, o: OwnedRec): Holding | undefined {
  if (!o.inv || o.total <= 0) return undefined
  // prime edizioni senza prezzo: valgono quanto le hai pagate, così non sembrano una perdita
  const value = r2(ownedValue(card, o) + ((o.paid ?? 0) / o.total) * noPriceCount(card, o))
  return {
    key: card.key,
    kind: o.lots?.some((l) => l.grade) ? 'gradata' : 'singola',
    name: card.name,
    n: o.total,
    paid: o.paid,
    value,
    each: r2(value / o.total),
    target: o.inv.target,
    at: o.inv.at,
    card,
  }
}

export function holdingOfSealed(u: UniqueRec): Holding | undefined {
  if (!u.inv) return undefined
  const n = u.qty ?? 1
  const each = u.value ?? u.paid ?? 0
  return { key: u.key, kind: 'sigillato', name: u.title, n, paid: u.paid != null ? r2(u.paid * n) : undefined, value: r2(each * n), each, target: u.inv.target, at: u.inv.at, unique: u }
}

