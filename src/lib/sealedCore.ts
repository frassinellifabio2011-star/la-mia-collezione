// Calcoli dei sigillati senza database (si provano da soli in tests/sealed.test.mts):
// storico del prezzo (Cardmarket + mercato americano riportato in euro), prezzo di negozio indicativo,
// stato dei desideri e grafico degli investimenti.

export interface Pt {
  d: string // AAAA-MM-GG
  p: number
  us?: boolean // punto preso dal mercato americano (TCGplayer), riportato in euro
}

/** File dello storico: date in fila e, per ogni prodotto, i prezzi allineati alle date */
export interface Columns {
  d: string[]
  c: Record<string, (number | null)[]>
}

const seriesOf = (f: Columns | undefined, id: number | undefined): Pt[] => {
  if (!f || id == null) return []
  const arr = f.c[String(id)]
  if (!arr) return []
  const out: Pt[] = []
  arr.forEach((v, i) => v != null && v > 0 && out.push({ d: f.d[i], p: v }))
  return out
}

/**
 * Unisce lo storico Cardmarket (in euro, da quando lo registriamo) con quello americano (in dollari, settimanale, dal 2024).
 * La parte americana viene "agganciata" al primo prezzo Cardmarket: conta la forma della curva, non il prezzo in dollari.
 * Senza storico Cardmarket si aggancia al prezzo di oggi.
 */
export function mergeHistory(cm: Columns | undefined, cmId: number, us: Columns | undefined, tcgId: number | undefined, today?: { d: string; p: number }): Pt[] {
  const eu = seriesOf(cm, cmId)
  if (today && (!eu.length || eu[eu.length - 1].d < today.d)) eu.push(today)
  const am = seriesOf(us, tcgId)
  if (!am.length || !eu.length) return eu
  const first = eu[0]
  // prezzo americano più vicino (prima o al massimo 10 giorni dopo) al primo prezzo Cardmarket
  let ref = [...am].reverse().find((x) => x.d <= first.d)
  if (!ref) ref = am.find((x) => (Date.parse(x.d) - Date.parse(first.d)) / 86400000 <= 10)
  if (!ref) return eu
  const k = first.p / ref.p
  const before = am.filter((x) => x.d < first.d).map((x) => ({ d: x.d, p: Math.round(x.p * k * 100) / 100, us: true }))
  return [...before, ...eu]
}

/** Solo i punti dopo una certa data (sempre almeno due, se ci sono) */
export function since(pts: Pt[], from?: string): Pt[] {
  if (!from) return pts
  const out = pts.filter((x) => x.d >= from)
  return out.length >= 2 ? out : pts.slice(-2)
}

export function extremes(pts: Pt[]) {
  if (!pts.length) return undefined
  let max = pts[0],
    min = pts[0]
  for (const x of pts) {
    if (x.p > max.p) max = x
    if (x.p < min.p) min = x
  }
  return { max, min }
}

/** Data di N mesi fa (AAAA-MM-GG) */
export function monthsAgo(n: number, now = new Date()) {
  const d = new Date(now)
  d.setMonth(d.getMonth() - n)
  return d.toLocaleDateString('sv-SE')
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
/** "aprile", "aprile 2025" se non è quest'anno, "oggi" */
export function whenLabel(d: string, now = new Date()) {
  const t = now.toLocaleDateString('sv-SE')
  if (d === t) return 'oggi'
  const [y, m] = d.split('-').map(Number)
  return y === now.getFullYear() ? MESI[m - 1] : `${MESI[m - 1]} ${y}`
}

// ---------- desideri ----------

/** Prezzo di negozio indicativo (prezzo consigliato in Italia), dal nome del prodotto. Si può cambiare. */
export function shopPrice(name: string): number | undefined {
  const n = name.toLowerCase()
  if (/\bcase\b|display case/.test(n)) return undefined
  if (/pok[eé]mon center elite trainer box/.test(n)) return 70
  if (/elite trainer box/.test(n)) return 55
  if (/booster bundle display/.test(n)) return undefined
  if (/booster bundle/.test(n)) return 35
  if (/half booster box/.test(n)) return 100
  if (/booster box|booster display/.test(n)) return 200
  if (/ultra.premium collection/.test(n)) return 130
  if (/super.premium collection/.test(n)) return 100
  if (/premium collection/.test(n)) return 50
  if (/mini tin display/.test(n)) return 100
  if (/mini tin/.test(n)) return 12
  if (/\btin\b/.test(n)) return 25
  if (/3.pack blister/.test(n)) return 18
  if (/checklane blister|1.pack blister/.test(n)) return 8
  if (/build (and|&) battle box/.test(n)) return 25
  if (/binder collection|poster collection|tech sticker/.test(n)) return 20
  if (/sleeved booster|\bbooster$/.test(n)) return 6
  return undefined
}

export interface SealedWish {
  id: number // prodotto Cardmarket
  name: string
  cat: string
  exp: number // espansione Cardmarket
  setName?: string
  tcg?: number // prodotto TCGplayer, per la foto
  target?: number // avvisami sotto questo prezzo
  shop?: number // avvisami anche sotto il prezzo di negozio (se impostato)
  at: number
}

export type WishState = { kind: 'under'; by: number } | { kind: 'shop' } | { kind: 'missing'; by: number } | { kind: 'none' }

export function wishState(price: number | undefined, w: Pick<SealedWish, 'target' | 'shop'>): WishState {
  if (price == null) return { kind: 'none' }
  if (w.target != null && price <= w.target) return { kind: 'under', by: Math.round((w.target - price) * 100) / 100 }
  if (w.shop != null && price <= w.shop) return { kind: 'shop' }
  if (w.target != null) return { kind: 'missing', by: Math.round((price - w.target) * 100) / 100 }
  return { kind: 'none' }
}

// ---------- grafico degli investimenti ----------

export interface InvLine {
  at: string // data d'acquisto
  n: number
  paid?: number // pagato in totale
  each: number // valore di oggi di un pezzo
  pts: Pt[] // prezzi passati di un pezzo (può essere vuoto)
}

/** Prezzo di un pezzo in un giorno: l'ultimo noto prima, altrimenti il primo noto dopo, altrimenti quello di oggi */
function priceAt(l: InvLine, d: string) {
  let last: number | undefined
  for (const x of l.pts) {
    if (x.d > d) break
    last = x.p
  }
  return last ?? l.pts[0]?.p ?? l.each
}

/** Valore e speso, una volta a settimana dal primo acquisto a oggi */
export function investSeries(lines: InvLine[], today: string): { d: string; value: number; spent: number }[] {
  if (!lines.length) return []
  const start = lines.reduce((a, l) => (l.at < a ? l.at : a), today)
  const days: string[] = []
  const t0 = Date.parse(start + 'T12:00:00Z')
  const t1 = Date.parse(today + 'T12:00:00Z')
  const step = Math.max(1, Math.ceil((t1 - t0) / 86400000 / 60)) // al massimo ~60 punti
  for (let t = t0; t < t1; t += step * 86400000) days.push(new Date(t).toISOString().slice(0, 10))
  days.push(today)
  return days.map((d) => {
    let value = 0,
      spent = 0
    for (const l of lines) {
      if (l.at > d) continue
      value += d === today ? l.each * l.n : priceAt(l, d) * l.n
      spent += l.paid ?? 0
    }
    return { d, value: Math.round(value * 100) / 100, spent: Math.round(spent * 100) / 100 }
  })
}
