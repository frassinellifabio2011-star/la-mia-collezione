// Quanto pagare al massimo: conti puri, provati in tests/buy.test.mts. Li usano «Mi conviene?» e «Quanto offrire».

/** Per rivendere: costi compresi, al massimo questa parte della più bassa su Cardmarket (si cambia dal Profilo) */
export const RESALE_PCT = 65
export const RESALE_MIN = 40
export const RESALE_MAX = 90
/** Busta e francobollo di quando la rivendi */
export const ENVELOPE = 0.3
export const VINTED_SHIP = 2.59

export type Where = 'vinted' | 'fiera' | 'altro'
export interface Costs {
  pct: number // parte del prezzo (0,05 = 5%)
  fixed: number // euro fissi, spedizione compresa
}

const r2 = (x: number) => Math.round(x * 100) / 100

export const costsOf = (where: Where, ship = 0): Costs => (where === 'fiera' ? { pct: 0, fixed: 0 } : where === 'vinted' ? { pct: 0.05, fixed: r2(0.7 + ship) } : { pct: 0, fixed: ship })
/** Quanto paghi in tutto */
export const totalFor = (ask: number, c: Costs) => r2(ask * (1 + c.pct) + c.fixed)
/** Il prezzo più alto che, con i costi, resta dentro la cifra (mai un centesimo di più) */
export const maxFor = (budget: number, c: Costs) => Math.max(0, Math.floor(((budget - c.fixed) / (1 + c.pct)) * 100 + 1e-6) / 100)
/** La percentuale scelta, sempre dentro i limiti */
export const readPct = (x: unknown) => (typeof x === 'number' && x >= RESALE_MIN && x <= RESALE_MAX ? x : RESALE_PCT)

export interface Resale {
  id: 'scrivi' | 'si' | 'meno' | 'no'
  budget: number // la parte della più bassa che puoi spendere in tutto
  max: number // il prezzo da non superare
  total?: number
  gain?: number // se la rivendi alla più bassa, tolta la busta
}
export function resale(low: number, ask: number | undefined, c: Costs, pct = RESALE_PCT): Resale {
  const budget = r2((low * pct) / 100)
  const max = maxFor(budget, c)
  if (ask == null) return { id: 'scrivi', budget, max }
  const total = totalFor(ask, c)
  const id = max <= 0 ? 'no' : ask <= max ? 'si' : total < low ? 'meno' : 'no'
  return { id, budget, max, total, gain: r2(low - total - ENVELOPE) }
}

export interface Keep {
  id: 'scrivi' | 'great' | 'good' | 'fair' | 'bad'
  max: number // per stare all'85% del valore
  total?: number
}
/** Per la collezione: il prezzo contro quello che vale */
export function keep(value: number, ask: number | undefined, c: Costs): Keep {
  const max = maxFor(value * 0.85, c)
  if (ask == null) return { id: 'scrivi', max }
  const total = totalFor(ask, c)
  const q = total / value
  return { id: q <= 0.8 ? 'great' : q <= 1 ? 'good' : q <= 1.15 ? 'fair' : 'bad', max, total }
}

/** Valore realistico di un lotto: le carte sotto 1 € contano la metà, perché rivenderle una per una è difficile */
export const lotWorth = (xs: { value: number; qty: number }[]) => {
  const many = xs.length > 1 || xs.some((x) => x.qty > 1)
  return r2(xs.reduce((a, x) => a + (many && x.value < 1 ? x.value / 2 : x.value) * x.qty, 0))
}
