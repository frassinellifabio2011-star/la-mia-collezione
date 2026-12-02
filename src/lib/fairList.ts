// Lista della spesa per la fiera: con un budget, quali carte cercare e quanto pagarle al massimo.
// Solo calcoli (niente database): tests/fairList.test.mts

export interface FairCand {
  key: string
  setKey: string
  price: number // prezzo di mercato
  low?: number // offerta più bassa di oggi
  wish?: boolean // nella lista dei desideri
  wishMax?: number // il tuo prezzo massimo, se l'hai messo
  up?: boolean // l'oracolo la vede in salita
}
export interface FairSet {
  key: string
  name: string
  total: number
  owned: number
  missing: string[] // carte che mancano
}
export interface FairPrefs {
  sets: boolean // completare i set
  wishes: boolean // desideri
  up: boolean // in salita
  onlyDeals: boolean // solo sotto prezzo
}
export const DEFAULT_PREFS: FairPrefs = { sets: true, wishes: true, up: false, onlyDeals: false }

export type FairWhy = 'chiude' | 'set' | 'wish' | 'deal' | 'up'
export interface FairPick {
  key: string
  max: number // prezzo massimo da pagare
  why: FairWhy
  label: string // motivo a parole
}

const r2 = (x: number) => Math.round(x * 100) / 100
/** Oggi c'è un'offerta chiaramente sotto il prezzo di mercato */
export const isDeal = (c: FairCand) => c.low != null && c.low > 0 && c.low <= c.price * 0.85
/** Quanto pagarla al massimo: l'offerta buona se c'è, il tuo prezzo se più basso, altrimenti il mercato */
const maxOf = (c: FairCand) => r2(Math.min(isDeal(c) ? Math.max(c.low!, c.price * 0.9) : c.price, c.wishMax ?? Infinity))

export function planFair(cands: FairCand[], sets: FairSet[], budget: number, prefs: FairPrefs) {
  const byKey = new Map(cands.map((c) => [c.key, c]))
  const setOf = new Map(sets.map((s) => [s.key, s]))
  const priced = cands.filter((c) => c.price > 0 && (!prefs.onlyDeals || isDeal(c)))

  interface Option {
    keys: string[]
    cost: number
    score: number
    why: FairWhy
    label: (key: string) => string
  }
  const options: Option[] = []

  // set da chiudere: tutte le (al massimo 3) carte mancanti insieme
  if (prefs.sets)
    for (const s of sets) {
      if (!s.missing.length || s.missing.length > 3) continue
      const cs = s.missing.map((k) => byKey.get(k))
      if (cs.some((c) => !c || !(c.price > 0))) continue
      if (prefs.onlyDeals && !cs.every((c) => isDeal(c!))) continue
      options.push({ keys: s.missing, cost: cs.reduce((a, c) => a + maxOf(c!), 0), score: 6 + s.owned / s.total, why: 'chiude', label: () => `chiude ${s.name}` })
    }

  for (const c of priced) {
    const s = setOf.get(c.setKey)
    let score = 0
    let why: FairWhy | undefined
    let label = ''
    if (prefs.wishes && c.wish) [score, why, label] = [score + 3, why ?? 'wish', label || 'desiderio']
    if (isDeal(c)) {
      score += 1.5
      if (!why) [why, label] = ['deal', 'sotto prezzo oggi']
      else label += ` · −${Math.round((1 - c.low! / c.price) * 100)} %`
    }
    if (prefs.up && c.up) [score, why, label] = [score + 1, why ?? 'up', label || 'in salita']
    if (prefs.sets && s && s.total > 0) {
      const pct = s.owned / s.total
      if (pct >= 0.5) [score, why, label] = [score + pct * 2, why ?? 'set', label || `completa ${s.name}`]
    }
    if (!why || score <= 0) continue
    options.push({ keys: [c.key], cost: maxOf(c), score, why, label: () => label })
  }

  // le scelte più utili per euro speso (la radice del costo: non premiare solo le carte da pochi centesimi)
  options.sort((a, b) => b.score / Math.sqrt(Math.max(0.5, a.cost)) - a.score / Math.sqrt(Math.max(0.5, b.cost)) || b.score - a.score)
  const picked = new Set<string>()
  const picks: FairPick[] = []
  let used = 0
  const closed: string[] = []
  for (const o of options) {
    if (o.keys.some((k) => picked.has(k))) continue
    if (used + o.cost > budget + 1e-9) continue
    used += o.cost
    for (const k of o.keys) {
      picked.add(k)
      picks.push({ key: k, max: maxOf(byKey.get(k)!), why: o.why, label: o.label(k) })
    }
    if (o.why === 'chiude') closed.push(setOf.get(byKey.get(o.keys[0])!.setKey)!.name)
  }
  return { picks, used: r2(used), closed, deals: picks.filter((p) => isDeal(byKey.get(p.key)!)).length }
}
