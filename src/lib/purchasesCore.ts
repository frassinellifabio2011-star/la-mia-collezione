// Pagella dei tuoi acquisti: conti puri (provati in tests/purchases.test.mts)

export type Where = 'fiera' | 'negozio' | 'cardmarket' | 'online' | 'scambio'
export const WHERE_LABEL: Record<Where, string> = {
  fiera: 'Fiera',
  negozio: 'Negozio',
  cardmarket: 'Cardmarket',
  online: 'Altro online',
  scambio: 'Scambio',
}
export const WHERES = Object.keys(WHERE_LABEL) as Where[]

/** Un acquisto: prezzo pagato in tutto, copie, posto, prezzo di mercato di quel giorno (per copia) */
export interface Purchase {
  id: string
  k: string // carta
  n: number
  p: number // pagato in tutto (€)
  w: Where
  d: string // AAAA-MM-GG
  f?: 2 // conti del prezzo di mercato: 2 = inglese Near Mint e italiano stimato
  l?: string // lingua del prezzo di mercato (manca negli acquisti vecchi)
  m?: number // prezzo di mercato per copia quel giorno (€): senza, l'acquisto non entra nella pagella
}

/** Differenza col mercato: +0,10 = pagato il 10% in più */
export const overPct = (paid: number, market: number) => paid / market - 1

export interface Report {
  n: number // acquisti con un prezzo di mercato
  paid: number
  market: number
  pct: number
  since?: string
  byWhere: { w: Where; n: number; pct: number }[]
  best: (Purchase & { pct: number })[]
  worst: (Purchase & { pct: number })[]
}

export function report(list: Purchase[]): Report | undefined {
  const ok = list.filter((x) => x.m && x.m > 0 && x.p > 0 && x.n > 0)
  if (!ok.length) return undefined
  const paid = ok.reduce((a, x) => a + x.p, 0)
  const market = ok.reduce((a, x) => a + x.m! * x.n, 0)
  const groups = new Map<Where, { n: number; paid: number; market: number }>()
  for (const x of ok) {
    const g = groups.get(x.w) ?? { n: 0, paid: 0, market: 0 }
    g.n++
    g.paid += x.p
    g.market += x.m! * x.n
    groups.set(x.w, g)
  }
  const byWhere = [...groups.entries()].map(([w, g]) => ({ w, n: g.n, pct: overPct(g.paid, g.market) })).sort((a, b) => b.n - a.n)
  const each = ok.map((x) => ({ ...x, pct: overPct(x.p, x.m! * x.n) }))
  // affari e prezzi alti: solo quelli che si notano (almeno il 5% di differenza)
  const best = each.filter((x) => x.pct <= -0.05).sort((a, b) => a.pct - b.pct).slice(0, 3)
  const worst = each.filter((x) => x.pct >= 0.05).sort((a, b) => b.pct - a.pct).slice(0, 3)
  const since = ok.map((x) => x.d).sort()[0]
  return { n: ok.length, paid: Math.round(paid * 100) / 100, market: Math.round(market * 100) / 100, pct: overPct(paid, market), since, byWhere, best, worst }
}

/** "+9%", "−8%", "0%" */
export const pctLabel = (x: number) => {
  const v = Math.round(x * 100)
  return v > 0 ? `+${v}%` : v < 0 ? `−${-v}%` : '0%'
}
