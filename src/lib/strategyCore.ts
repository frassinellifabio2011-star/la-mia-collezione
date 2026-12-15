// «Prova una strategia»: un modo di comprare ripetuto su tutti i set usciti da quando abbiamo i prezzi di ogni settimana.
// Calcolo puro (tests/strategy.test.mts), lo stesso nell'app e nel controllo della notte (scripts/daily-prices.mjs). Niente import.

export type What = 'ir' | 'sir' | 'ultra' | 'doppia' | 'oro' | 'shiny' | 'top'
export interface Strategy {
  id: string
  at: number
  what: What
  min: number // prezzo minimo all'acquisto
  max?: number
  wait?: number // compro dopo tot settimane dall'uscita…
  drop?: number // …oppure appena scende di tot % dal primo prezzo
  hold: number // settimane
  fee: 0 | 5 // commissioni di vendita, %
  stake: number // quanto metto per ogni set
  watch?: boolean // avvisami quando è il momento
  plan?: boolean // nel Piano del mese
  res?: { g: number; sets: number; cards: number } // ultima prova, per l'elenco
}

/** Rarità di TCGplayer → gruppo (qui le Shiny stanno a parte: si comportano in modo diverso dalle Illustration) */
export function whatOf(r?: string): Exclude<What, 'top'> | undefined {
  const x = (r ?? '').toLowerCase()
  if (x.includes('special illustration')) return 'sir'
  if (x.includes('illustration')) return 'ir'
  if (x.includes('shiny')) return 'shiny'
  if (x.includes('hyper') || x.includes('secret')) return 'oro'
  if (x.includes('ultra')) return 'ultra'
  if (x.includes('double')) return 'doppia'
  return undefined
}
export const WHAT: [What, string][] = [
  ['ir', 'Illustration Rare'],
  ['sir', 'Special Illustration Rare'],
  ['ultra', 'Ultra Rare'],
  ['doppia', 'Double Rare (ex)'],
  ['oro', 'Hyper Rare (oro)'],
  ['shiny', 'Shiny'],
  ['top', '3 più care del set'],
]
export const whatLabel = (w: What) => WHAT.find((x) => x[0] === w)![1]
export const WAITS: [number, string][] = [
  [1, 'la prima settimana'],
  [4, 'un mese'],
  [8, '2 mesi'],
  [13, '3 mesi'],
  [26, '6 mesi'],
]
export const HOLDS: [number, string][] = [
  [13, '3 mesi'],
  [26, '6 mesi'],
  [52, 'un anno'],
]
/** Un calo si aspetta al massimo per questo tempo dopo l'uscita */
export const DROP_WEEKS = 26

const lab = (l: [number, string][], v: number) => l.find((x) => x[0] === v)?.[1] ?? `${v} settimane`
const eur = (n: number) => `${n.toLocaleString('it-IT', { maximumFractionDigits: 2 })} €`
/** La strategia a parole, a pezzi: k = cosa si può cambiare */
export function stratParts(s: Strategy): { t: string; k?: 'what' | 'price' | 'when' | 'hold' }[] {
  return [
    { t: 'Compro' },
    { t: `le ${whatLabel(s.what)}`, k: 'what' },
    { t: 'che costano' },
    { t: s.max ? `da ${eur(s.min)} a ${eur(s.max)}` : `almeno ${eur(s.min)}`, k: 'price' },
    ...(s.drop ? [{ t: 'appena' }, { t: `scendono del ${s.drop}%`, k: 'when' as const }] : s.wait === 1 ? [{ t: 'la prima settimana', k: 'when' as const }] : [{ t: lab(WAITS, s.wait ?? 8), k: 'when' as const }, { t: 'dopo l’uscita del set' }]),
    { t: 'e le vendo dopo' },
    { t: lab(HOLDS, s.hold), k: 'hold' },
  ]
}
export const whenText = (s: Strategy) => (s.drop ? `dopo un calo del ${s.drop}%` : s.wait === 1 ? 'comprate all’uscita' : `dopo ${lab(WAITS, s.wait ?? 8)}`)
export const stratTitle = (s: Strategy) => `${whatLabel(s.what)}, ${whenText(s)}`
export const holdText = (s: Strategy) => (s.hold === 52 ? 'tenute un anno' : `tenute ${lab(HOLDS, s.hold)}`)

export interface Hist {
  d: string[]
  r: Record<string, string>
  c: Record<string, (number | null)[]>
}
export interface Bought {
  set: string
  num: string
  from: number
  to: number
  g: number // 0.44 = +44%, prima delle commissioni
}
export interface SetRes {
  set: string
  g: number
  n: number
}
export interface Outcome {
  sets: SetRes[] // dal migliore
  cards: Bought[] // dalla migliore
  g: number // media dei set
  rest?: number // media senza i tre set migliori
  spent: number
  back: number // tolte le commissioni
  win: number // set in guadagno, tolte le commissioni
  up: number // carte salite
  early: number // set troppo recenti per sapere com'è finita
}

const WEEK = 7 * 86400000
const addWeeks = (d: string, w: number) => new Date(Date.parse(d) + w * WEEK).toISOString().slice(0, 10)
/** Prima settimana dello storico da una data in poi; -1 se non c'è ancora */
const weekAt = (h: Hist, date: string) => h.d.findIndex((x) => x >= date)
/** Prezzo della settimana; se manca, quello di una o due settimane prima */
const near = (p: (number | null)[], i: number) => p[i] || p[i - 1] || p[i - 2] || undefined

/** Lo storico comincia con l'uscita del set? (dopo, il "primo prezzo" non sarebbe quello vero; molto prima, la data d'uscita è sbagliata) */
export const fromStart = (h: Hist, rel: string) => h.d.length > 0 && Math.abs(Date.parse(h.d[0]) - Date.parse(rel) + 2 * WEEK) <= 6 * WEEK

const priceOk = (s: Strategy, p: number, k = 1) => p * k >= s.min && (s.max == null || p * k <= s.max)
/** Le carte del set che la strategia compra nella settimana i (k = cambio verso l'euro) */
function pick(s: Strategy, h: Hist, i: number, k: number): string[] {
  const keys = Object.keys(h.c).filter((n) => priceOk(s, near(h.c[n], i) ?? 0, k))
  if (s.what !== 'top') return keys.filter((n) => whatOf(h.r[n]) === s.what)
  return keys.sort((a, b) => (near(h.c[b], i) ?? 0) - (near(h.c[a], i) ?? 0)).slice(0, 3)
}

/** Il set è abbastanza vecchio da sapere com'è finita? */
export function ready(s: Strategy, h: Hist, rel: string) {
  return weekAt(h, addWeeks(rel, s.drop ? DROP_WEEKS : (s.wait ?? 8))) >= 0 && weekAt(h, addWeeks(rel, (s.drop ? DROP_WEEKS : (s.wait ?? 8)) + s.hold)) >= 0
}

export function buyIn(s: Strategy, set: string, h: Hist, rel: string, k = 1): Bought[] {
  const out: Bought[] = []
  const add = (num: string, i: number) => {
    const from = near(h.c[num], i)
    const to = near(h.c[num], i + s.hold)
    if (from && to) out.push({ set, num, from: from * k, to: to * k, g: to / from - 1 })
  }
  if (!s.drop) {
    const i = weekAt(h, addWeeks(rel, s.wait ?? 8))
    if (i >= 0 && i + s.hold < h.d.length) for (const n of pick(s, h, i, k)) add(n, i)
    return out
  }
  const a = weekAt(h, addWeeks(rel, 1))
  const b = weekAt(h, addWeeks(rel, DROP_WEEKS))
  if (a < 0 || b < 0) return out
  // le più care si scelgono all'uscita, le altre per rarità; poi si aspetta il calo
  const keys = s.what === 'top' ? pick({ ...s, min: 0, max: undefined }, h, a, k) : Object.keys(h.c).filter((n) => whatOf(h.r[n]) === s.what)
  for (const n of keys) {
    const first = near(h.c[n], a)
    if (!first) continue
    for (let i = a + 1; i <= b && i + s.hold < h.d.length; i++) {
      const p = h.c[n][i]
      if (!p || p > first * (1 - s.drop / 100)) continue
      if (priceOk(s, p, k)) add(n, i)
      break
    }
  }
  return out
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)

/** La prova: tutti i set con lo storico dall'uscita. only = limita a questi set (per confronti alla pari) */
export function backtest(s: Strategy, hists: Record<string, Hist | undefined>, rel: Record<string, string>, k = 1, only?: Set<string>): Outcome {
  const cards: Bought[] = []
  const sets: SetRes[] = []
  let early = 0
  for (const [id, date] of Object.entries(rel)) {
    const h = hists[id]
    if (!h || !fromStart(h, date) || (only && !only.has(id))) continue
    if (!ready(s, h, date)) {
      early++
      continue
    }
    const b = buyIn(s, id, h, date, k)
    if (!b.length) continue
    cards.push(...b)
    sets.push({ set: id, n: b.length, g: mean(b.map((x) => x.g)) })
  }
  sets.sort((a, b) => b.g - a.g)
  cards.sort((a, b) => b.g - a.g)
  const net = (g: number) => (1 + g) * (1 - s.fee / 100)
  return {
    sets,
    cards,
    g: mean(sets.map((x) => x.g)),
    rest: sets.length >= 6 ? mean(sets.slice(3).map((x) => x.g)) : undefined,
    spent: sets.length * s.stake,
    back: sets.reduce((a, x) => a + s.stake * net(x.g), 0),
    win: sets.filter((x) => net(x.g) > 1).length,
    up: cards.filter((x) => x.g > 0).length,
    early,
  }
}

/** Le altre strade con cui confrontarsi */
export function rivals(s: Strategy): Strategy[] {
  const out: Strategy[] = [{ ...s, drop: undefined, wait: !s.drop && s.wait === 1 ? 8 : 1 }]
  for (const w of ['ir', 'sir', 'ultra'] as What[]) if (w !== s.what) out.push({ ...s, what: w })
  return out.slice(0, 3)
}

export interface Turn {
  set: string
  date: string // quando comprare (per un calo: oggi)
  now: boolean // è il momento
  cards: { num: string; usd: number }[] // che ci rientrano con i prezzi di oggi
}
/** Se la usassi da oggi: i set che stanno per entrare o sono entrati da poco (10 giorni) */
export function turns(s: Strategy, hists: Record<string, Hist | undefined>, rel: Record<string, string>, today: string, k = 1): Turn[] {
  const out: Turn[] = []
  const t = Date.parse(today)
  for (const [id, date] of Object.entries(rel)) {
    const h = hists[id]
    if (!h || !h.d.length || !fromStart(h, date) || Date.parse(date) > t) continue
    const last = h.d.length - 1
    if (s.drop) {
      if (t > Date.parse(date) + DROP_WEEKS * WEEK) continue
      const a = weekAt(h, addWeeks(date, 1))
      if (a < 0) continue
      const keys = s.what === 'top' ? pick({ ...s, min: 0, max: undefined }, h, a, k) : Object.keys(h.c).filter((n) => whatOf(h.r[n]) === s.what)
      const cards = keys
        .map((num) => ({ num, usd: near(h.c[num], last) ?? 0, first: near(h.c[num], a) ?? 0 }))
        .filter((c) => c.first > 0 && last > a && c.usd > 0 && c.usd <= c.first * (1 - s.drop! / 100) && priceOk(s, c.usd, k))
        .map(({ num, usd }) => ({ num, usd }))
      out.push({ set: id, date: today, now: cards.length > 0, cards })
      continue
    }
    const buy = addWeeks(date, s.wait ?? 8)
    const late = (t - Date.parse(buy)) / 86400000
    if (late > 10) continue
    const cards = pick(s, h, last, k).map((num) => ({ num, usd: near(h.c[num], last)! }))
    if (!cards.length) continue
    out.push({ set: id, date: buy, now: late >= 0, cards })
  }
  for (const x of out) x.cards.sort((a, b) => b.usd - a.usd)
  return out.filter((x) => x.now || !s.drop).sort((a, b) => a.date.localeCompare(b.date))
}

export const EXAMPLES: { title: string; sub: string; s: Pick<Strategy, 'what' | 'min' | 'wait' | 'drop' | 'hold'> }[] = [
  { title: 'Aspetto due mesi e tengo un anno', sub: 'Illustration Rare di ogni set nuovo', s: { what: 'ir', min: 5, wait: 8, hold: 52 } },
  { title: 'Compro subito all’uscita', sub: 'conviene davvero la fretta?', s: { what: 'sir', min: 5, wait: 1, hold: 52 } },
  { title: 'Compro solo dopo un crollo', sub: 'carte scese del 40% dal primo prezzo', s: { what: 'sir', min: 5, drop: 40, hold: 52 } },
  { title: 'Prendo le più care del set', sub: 'le prime tre, e le tengo', s: { what: 'top', min: 5, wait: 8, hold: 52 } },
]
