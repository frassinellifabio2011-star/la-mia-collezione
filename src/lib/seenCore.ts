// «Ho visto questo prezzo»: i prezzi veri che leggi su Cardmarket. Conti puri, provati in tests/seen.test.mts.
// - Valgono 60 giorni, per quella versione, lingua e condizione: battono ogni stima.
// - Per un anno insegnano: da 3 carte dello stesso gruppo in su, l'app corregge le stime delle carte simili.
import { bandOf, baseOff, eraOf, fromIt, groupOf, IT_BANDS, itOff, langPrice, NOTHING, US_SHARE, type CardLang, type Group, type Learned } from './langPriceCore.ts'

export type SeenKind = 'annuncio' | 'vendita'
export interface Seen {
  k: string // carta
  v: string // versione (normal, reverse, holo)
  l: CardLang
  c: string // condizione (NM, EX…)
  p: number
  s: SeenKind
  t: number // quando
  e?: number // la stima inglese Near Mint di quel giorno, senza le correzioni imparate
}

const DAY = 86400000
export const SEEN_DAYS = 60
export const MIN_SEEN = 3
const LEARN_DAYS = 365
/** Quanto valgono le Excellent rispetto alle Near Mint, sugli annunci veri. Le altre condizioni variano troppo per insegnare */
const TEACH: Record<string, number> = { MT: 1, NM: 1, EX: 0.8 }

export const seenId = (x: { k: string; v: string; l: string; c: string }) => `${x.k}|${x.v}|${x.l}|${x.c}`
export const isFresh = (s: Seen, now = Date.now()) => now - s.t < SEEN_DAYS * DAY
export const daysLeft = (s: Seen, now = Date.now()) => Math.max(0, Math.ceil((s.t + SEEN_DAYS * DAY - now) / DAY))

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const mean = (xs: number[]) => Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length)
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

export const GROUP_LABEL: Record<Group, string> = {
  ecard: 'Expedition, Aquapolis e Skyridge',
  ecardRev: 'Expedition, Aquapolis e Skyridge: reverse',
  ecardHolo: 'Expedition, Aquapolis e Skyridge: olografiche',
  old: 'Altre carte fino al 2010',
  mid: '2011–2019',
}
export interface LearnRow {
  id: string
  label: string
  n: number // carte viste
  kind: 'us' | 'it'
  before: number // quota del prezzo americano, o sconto italiano
  after?: number // manca finché le carte sono meno di 3
}

/** Cosa si impara dai prezzi visti: una carta conta una volta sola, e tra le carte vince quella di mezzo */
export function learn(list: Seen[], now = Date.now()): { learned: Learned; rows: LearnRow[] } {
  const cards = new Map<string, { id: string; rev: boolean; e?: number; IT: number[]; EN: number[] }>()
  for (const s of list) {
    if (!TEACH[s.c] || !(s.p > 0) || now - s.t > LEARN_DAYS * DAY || !s.k.startsWith('pokemon:')) continue
    const key = `${s.k}|${s.v}`
    const c = cards.get(key) ?? { id: s.k.slice(8), rev: s.v === 'reverse', IT: [], EN: [] }
    c[s.l].push(s.p / TEACH[s.c])
    if (s.e && s.e > 0) c.e = s.e
    cards.set(key, c)
  }
  const en = new Map<Group, number[]>()
  const it = new Map<number, number[]>()
  for (const c of cards.values()) {
    const g = groupOf(c.id, c.rev)
    // l'inglese visto insegna meglio; l'italiano serve se è l'unico
    const ratio = !c.e ? undefined : c.EN.length ? mean(c.EN) / c.e : mean(c.IT) / (c.e * (1 - itOff(c.e, NOTHING)))
    if (g && ratio) en.set(g, [...(en.get(g) ?? []), ratio])
    if (c.EN.length && c.IT.length) {
      const b = bandOf(mean(c.EN))
      it.set(b, [...(it.get(b) ?? []), 1 - mean(c.IT) / mean(c.EN)])
    }
  }
  const out: Learned = { en: {}, it: {} }
  const rows: LearnRow[] = []
  for (const g of Object.keys(GROUP_LABEL) as Group[]) {
    const xs = en.get(g)
    if (!xs) continue
    const before = US_SHARE[g === 'mid' ? 'mid' : 'old']
    if (xs.length >= MIN_SEEN) out.en[g] = clamp(median(xs), 0.3, 2)
    rows.push({ id: g, label: GROUP_LABEL[g], n: xs.length, kind: 'us', before, after: out.en[g] && before * out.en[g] })
  }
  for (const [b, xs] of [...it].sort((x, y) => x[0] - y[0])) {
    if (xs.length >= MIN_SEEN) out.it[b] = clamp(median(xs), 0, 0.6)
    rows.push({ id: `it${b}`, label: `Copie italiane, ${IT_BANDS[b]}`, n: xs.length, kind: 'it', before: baseOff(b), after: out.it[b] })
  }
  return { learned: out, rows }
}

// ---------- i prezzi in vigore: li legge value.ts senza attese ----------
let all: Seen[] = []
let map = new Map<string, Seen>()
export const allSeen = () => all
export function setSeen(list: Seen[]) {
  all = list
  map = new Map(list.filter((s) => s.p > 0).map((s) => [seenId(s), s]))
}
/** Il prezzo visto per quella copia, se vale ancora */
export function seenOf(k: string, v: string, l: string, c = 'NM'): Seen | undefined {
  const s = map.get(`${k}|${v}|${l}|${c}`)
  return s && isFresh(s) ? s : undefined
}
/** Prezzo Near Mint in quella lingua: visto, o ricavato da quello visto nell'altra */
export function seenNm(k: string, v: string, l: CardLang): { p: number; from: Seen; exact: boolean } | undefined {
  const s = seenOf(k, v, l)
  if (s) return { p: s.p, from: s, exact: true }
  const o = seenOf(k, v, l === 'IT' ? 'EN' : 'IT')
  return o && { p: l === 'IT' ? langPrice(o.p, 'IT') : fromIt(o.p), from: o, exact: false }
}

// ---------- «Controlla queste 10» ----------
export interface CheckItem {
  k: string
  value: number // quanto valgono le tue copie
  level: 'ok' | 'check' | 'weak'
  us: boolean // stima dal prezzo americano
}
/** Quanti euro può pesare l'errore: valore × quanto è incerto il prezzo */
export const riskOf = (x: CheckItem) => x.value * (x.us ? (eraOf(x.k.slice(8)) === 'old' ? 0.6 : 0.3) : x.level === 'weak' ? 0.5 : x.level === 'check' ? 0.2 : 0)
export const pickChecks = (xs: CheckItem[], n = 10) =>
  xs
    .filter((x) => riskOf(x) >= 0.3)
    .sort((a, b) => riskOf(b) - riskOf(a))
    .slice(0, n)
