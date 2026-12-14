// Prezzi delle carte gradate (idea 51): calcoli senza database (tests/graded.test.mts).
// I dati arrivano ogni notte da Pokémon Price Tracker (scripts/gradate.mjs) nel documento Firebase di questo telefono.

/** Una carta come la salva lo script: mediana delle vendite per voto, in dollari */
export interface GradedRec {
  at: string // giorno dell'aggiornamento
  miss?: boolean // carta non trovata
  raw?: number // prezzo non gradata (dollari)
  g?: Record<string, { m: number; c: number; d?: string }> // "psa10" → mediana, numero di vendite, ultima vendita
}

export const COMPANIES = ['PSA', 'CGC', 'BGS', 'SGC', 'TAG'] as const

export interface GradedTable {
  companies: string[]
  grades: string[] // dal più alto: "10", "9.5", "9", "8"
  cell: (company: string, grade: string) => { eur: number; n: number } | undefined
  sales: number
}

/** "psa10" → ["PSA", "10"]; "cgc9.5" → ["CGC", "9.5"] */
export function splitKey(k: string): [string, string] | undefined {
  const m = /^([a-z]+)[ _-]?(\d+(?:[._]\d)?)$/i.exec(k)
  return m ? [m[1].toUpperCase(), m[2].replace('_', '.')] : undefined
}

export function table(rec: GradedRec | undefined, rate: number): GradedTable | undefined {
  if (!rec?.g) return undefined
  const cells = new Map<string, { eur: number; n: number }>()
  const comps = new Set<string>()
  const grades = new Set<string>()
  let sales = 0
  for (const [k, v] of Object.entries(rec.g)) {
    const kg = splitKey(k)
    if (!kg || !(v.m > 0)) continue
    const [c, g] = kg
    if (Number(g) < 7) continue
    comps.add(c)
    grades.add(g)
    sales += v.c ?? 0
    cells.set(`${c}|${g}`, { eur: Math.round(v.m * rate * 100) / 100, n: v.c ?? 0 })
  }
  if (!cells.size) return undefined
  const order = (c: string) => {
    const i = COMPANIES.indexOf(c as (typeof COMPANIES)[number])
    return i < 0 ? 99 : i
  }
  return {
    companies: [...comps].sort((a, b) => order(a) - order(b)),
    grades: [...grades].sort((a, b) => Number(b) - Number(a)).slice(0, 4),
    cell: (c, g) => cells.get(`${c}|${g}`),
    sales,
  }
}

/** Il voto della tua copia ("PSA" + "10") nella tabella */
export function mine(t: GradedTable | undefined, by?: string, score?: string) {
  if (!t || !by || !score) return undefined
  const c = by.toUpperCase().replace(/[^A-Z]/g, '')
  const g = String(Number(score.replace(',', '.')))
  return t.cell(c, g) ? { company: c, grade: g, ...t.cell(c, g)! } : undefined
}

export const GRADING_COST = 40 // gradazione + spedizioni, circa, in euro

/** Conviene farla gradare? Guarda PSA 9 e PSA 8 contro il prezzo non gradata */
export function gradeAdvice(t: GradedTable | undefined, rawEur: number | undefined) {
  if (!t || !rawEur) return undefined
  const best = ['PSA', 'CGC', 'BGS', 'SGC'].find((c) => t.cell(c, '9'))
  if (!best) return undefined
  const g9 = t.cell(best, '9')!.eur
  const g8 = t.cell(best, '8')?.eur
  const gain9 = Math.round(g9 - rawEur - GRADING_COST)
  const gain8 = g8 != null ? Math.round(g8 - rawEur - GRADING_COST) : undefined
  return { company: best, gain9, gain8 }
}
