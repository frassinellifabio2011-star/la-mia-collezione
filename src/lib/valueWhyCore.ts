// Perché è cambiato il valore della collezione: conti puri, provati in tests/valueWhy.test.mts.
// La variazione si divide in: carte aggiunte, carte tolte o vendute, mercato (carte che avevi già), altro.

export interface WhyCard {
  k: string
  name: string
  value: number // valore di tutte le tue copie oggi
  qty: number // copie oggi
  ratio?: number // prezzo di allora / prezzo di oggi (undefined = non lo sappiamo: niente variazione di mercato)
  pThen?: number
  pNow?: number
}
export interface WhyEvent {
  k: string
  name: string
  delta: number // copie in più (+) o in meno (−)
  value: number // valore di quelle copie (sempre positivo)
  d: string // giorno
}
export interface WhyMove {
  k: string
  name: string
  amount: number
  qty: number
  pThen?: number
  pNow?: number
}
export interface Why {
  total: number
  added: number
  removed: number // negativo
  market: number
  other: number
  movers: WhyMove[] // carte che si sono mosse di più (per il mercato), dalla più grande
  topShare?: number // quota del mercato spiegata dalle prime 3 (0–1), se vanno nello stesso verso
  restMoved: number // quanto si sono mosse in tutto le altre carte
  restCount: number
  events: WhyEvent[] // aggiunte e uscite, dalla più grande
}

const r2 = (x: number) => Math.round(x * 100) / 100

export function explain(total: number, cards: WhyCard[], events: WhyEvent[]): Why {
  const byKey = new Map<string, number>()
  for (const e of events) byKey.set(e.k, (byKey.get(e.k) ?? 0) + e.delta)
  let added = 0
  let removed = 0
  for (const e of events) {
    if (e.delta > 0) added += e.value
    else removed -= e.value
  }
  // mercato: solo le copie che avevi già all'inizio del periodo
  const moves: WhyMove[] = []
  for (const c of cards) {
    if (c.ratio == null || c.qty <= 0) continue
    const start = Math.max(0, c.qty - Math.max(0, byKey.get(c.k) ?? 0))
    if (!start) continue
    const unit = c.value / c.qty
    const amount = unit * start * (1 - c.ratio)
    if (Math.abs(amount) >= 0.005) moves.push({ k: c.k, name: c.name, amount: r2(amount), qty: start, pThen: c.pThen, pNow: c.pNow })
  }
  moves.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  const market = moves.reduce((a, m) => a + m.amount, 0)
  const top = moves.slice(0, 3)
  const topSum = top.reduce((a, m) => a + m.amount, 0)
  const same = top.length > 0 && Math.abs(market) >= 1 && Math.sign(topSum) === Math.sign(market)
  const rest = moves.slice(3)
  return {
    total: r2(total),
    added: r2(added),
    removed: r2(removed),
    market: r2(market),
    other: r2(total - added - removed - market),
    movers: moves.slice(0, 8),
    topShare: same ? Math.min(1, topSum / market) : undefined,
    restMoved: r2(rest.reduce((a, m) => a + m.amount, 0)),
    restCount: rest.length,
    events: [...events].sort((a, b) => b.value - a.value),
  }
}

/** Il prezzo di allora dallo storico: l'ultimo punto entro quel giorno, altrimenti il primo dopo (lo storico è iniziato dopo) */
export function priceAt(points: { d: string; p: number }[] | undefined, day: string): number | undefined {
  if (!points?.length) return undefined
  let best: number | undefined
  for (const pt of points) if (pt.d <= day) best = pt.p
  return best ?? points[0].p
}

/** Le copie cambiate dal registro (giorno per giorno): differenza tra due fotografie delle quantità */
export function qtyChanges(before: Record<string, number>, after: Record<string, number>): { k: string; delta: number }[] {
  const out: { k: string; delta: number }[] = []
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[k] ?? 0) - (before[k] ?? 0)
    if (d) out.push({ k, delta: d })
  }
  return out
}
