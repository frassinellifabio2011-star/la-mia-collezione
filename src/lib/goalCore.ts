// Obiettivo con piano di più mesi (idea G5): conti puri (provati in tests/goal.test.mts)

export interface GoalCard {
  key: string
  name: string
  num: string
  eur: number
  trend?: 'up' | 'down' // dall'Oracolo, solo se la previsione è affidabile
}
export interface PlanMonth {
  ym: string // AAAA-MM
  items: GoalCard[]
  total: number
}
export interface GoalPlan {
  months: PlanMonth[]
  total: number
  end: string // mese in cui finisci con questo budget
  onTime: boolean
  needed: number // € al mese per finire entro la scadenza
  priced: number // carte con un prezzo
  noPrice: number // carte senza prezzo (escluse dal conto)
}

/** "2026-12" + 3 → "2027-03" */
export function addMonths(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
/** mesi da a a b, estremi compresi ("2026-12", "2027-06" → 7) */
export const monthsBetween = (a: string, b: string) => {
  const [ya, ma] = a.split('-').map(Number)
  const [yb, mb] = b.split('-').map(Number)
  return yb * 12 + mb - (ya * 12 + ma) + 1
}

/** L'ordine furbo: prima quelle in salita, poi le altre (dalle più economiche), in fondo quelle in calo; se chiesto, le più care alla fine */
export function order(cards: GoalCard[], expensiveLast = 0): GoalCard[] {
  const rank = (c: GoalCard) => (c.trend === 'up' ? 0 : c.trend === 'down' ? 2 : 1)
  const s = [...cards].sort((a, b) => rank(a) - rank(b) || a.eur - b.eur)
  if (!expensiveLast) return s
  const top = [...cards].sort((a, b) => b.eur - a.eur).slice(0, expensiveLast)
  return [...s.filter((c) => !top.includes(c)), ...top.sort((a, b) => a.eur - b.eur)]
}

/**
 * Riempie i mesi: quello che non spendi in un mese resta per il successivo, così anche una carta che costa più
 * del budget mensile entra (nel mese in cui hai messo da parte abbastanza).
 */
export function makeGoalPlan(cards: GoalCard[], from: string, deadline: string, monthly: number, expensiveLast = 0): GoalPlan {
  const priced = cards.filter((c) => c.eur > 0)
  const list = order(priced, expensiveLast)
  const total = Math.round(list.reduce((a, c) => a + c.eur, 0) * 100) / 100
  const span = Math.max(1, monthsBetween(from, deadline))
  const needed = Math.ceil(total / span)
  const months: PlanMonth[] = []
  let cum = 0
  for (const c of list) {
    cum += c.eur
    const i = monthly > 0 ? Math.max(0, Math.ceil(cum / monthly - 1e-9) - 1) : 0
    const ym = addMonths(from, i)
    let m = months.at(-1)
    if (!m || m.ym !== ym) months.push((m = { ym, items: [], total: 0 }))
    m.items.push(c)
    m.total = Math.round((m.total + c.eur) * 100) / 100
  }
  const end = months.at(-1)?.ym ?? from
  return { months, total, end, onTime: monthsBetween(end, deadline) >= 1, needed, priced: priced.length, noPrice: cards.length - priced.length }
}

/** "2027-06" → "giugno 2027" */
export const monthName = (ym: string, year = true) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', year ? { month: 'long', year: 'numeric' } : { month: 'long' })
