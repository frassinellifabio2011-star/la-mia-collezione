// Abbinamento carte ↔ prodotti Cardmarket, tutto il set insieme (lo fa GitHub ogni notte: scripts/abbina.mjs).
// Guardare il set intero è più sicuro che guardare una carta alla volta: ogni prodotto va a una carta sola,
// e quando ci sono più carte con lo stesso nome (comune, rara, segreta) decidono insieme
// il collegamento di TCGdex, gli attacchi, la posizione nel set e il prezzo americano.
// Calcolo puro, provato in tests/cmMatch.test.mts.
import { productMatch, rowFields, stablePrice, type CmRow } from './cmCore.ts'

export interface MatchCard {
  id: string
  name: string
  attacks?: string[]
  num: string
  cm?: number // prodotto secondo TCGdex
  eur?: number // prezzo americano convertito
}
/** id carta → prodotto giusto; 0 = nessun prodotto sicuro (meglio il prezzo americano) */
export type MatchResult = Record<string, number>

/** Assegnazione di costo minimo (algoritmo ungherese, righe ≤ colonne): per ogni riga la colonna scelta */
export function assign(cost: number[][]): number[] {
  const n = cost.length
  const m = cost[0]?.length ?? 0
  const u = Array(n + 1).fill(0)
  const v = Array(m + 1).fill(0)
  const p = Array(m + 1).fill(0)
  const way = Array(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = Array(m + 1).fill(Infinity)
    const used = Array(m + 1).fill(false)
    do {
      used[j0] = true
      const i0 = p[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta
          v[j] -= delta
        } else minv[j] -= delta
      }
      j0 = j1
    } while (p[j0] !== 0)
    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0)
  }
  const out = Array(n).fill(-1)
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1
  return out
}

const number = (s: string) => Number(/\d+/.exec(s)?.[0] ?? NaN)
const letters = (s: string) => s.replace(/\d+/g, '')
const NONE = 6 // costo di lasciare una carta senza prodotto

/**
 * @param cards le carte del set
 * @param rows i prodotti delle espansioni Cardmarket del set
 */
export function matchSet(input: MatchCard[], rows: CmRow[]): MatchResult {
  // gli Unown del set "Unown Collection" si distinguono solo dalla lettera, che sta nel numero
  const cards = input.map((c) => (c.name === 'Unown' && /^[A-Z!?]$/.test(c.num) ? { ...c, name: `Unown ${c.num}` } : c))
  const byId = new Map(rows.map((r) => [r[0], r]))
  const score = new Map<MatchCard, Map<number, number>>()
  for (const c of cards) {
    const m = new Map<number, number>()
    for (const r of rows) {
      const s = productMatch(c, r[1])
      if (s) m.set(r[0], s)
    }
    score.set(c, m)
  }
  const times = new Map<number, number>()
  for (const c of cards) if (c.cm) times.set(c.cm, (times.get(c.cm) ?? 0) + 1)

  // punti fermi: collegamento di TCGdex con nome giusto, usato una volta sola e unico prodotto con quel nome.
  // Cardmarket crea i prodotti quasi sempre in ordine di numero: i punti fermi dicono dove cercare gli altri
  const anchors = cards
    .filter((c) => c.cm && times.get(c.cm) === 1 && score.get(c)!.get(c.cm) && score.get(c)!.size === 1 && Number.isFinite(number(c.num)))
    .map((c) => ({ l: letters(c.num), n: number(c.num), off: c.cm! - number(c.num) }))
  const orderCost = (c: MatchCard, id: number) => {
    const n = number(c.num)
    if (!Number.isFinite(n)) return 0
    const near = anchors
      .filter((a) => a.l === letters(c.num))
      .map((a) => ({ a, d: Math.abs(a.n - n) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 5)
    if (near.length < 3) return 0
    const off = id - n
    const hit = near.filter((x) => x.a.off === off).length
    if (hit >= 2) return -1.5
    const gap = Math.min(...near.map((x) => Math.abs(x.a.off - off)))
    return gap <= 3 ? -0.5 : gap > 60 ? 0.7 : 0
  }
  const priceCost = (c: MatchCard, r: CmRow) => {
    const p = stablePrice(rowFields(r)).price
    if (!c.eur || !p) return 0.3
    // un euro di tolleranza: tra carte da pochi centesimi il prezzo non dice niente
    return Math.min(3, Math.abs(Math.log((p + 1) / (c.eur + 1))) * 1.3)
  }

  // gruppi di carte che si contendono gli stessi prodotti
  const group = new Map<MatchCard, MatchCard>()
  const root = (c: MatchCard): MatchCard => {
    const g = group.get(c)
    return !g || g === c ? c : root(g)
  }
  const owner = new Map<number, MatchCard>()
  for (const c of cards) {
    if (c.cm && byId.has(c.cm) && !score.get(c)!.size) score.get(c)!.set(c.cm, 0.3) // nome diverso ma nessun'alternativa
    for (const id of score.get(c)!.keys()) {
      const o = owner.get(id)
      if (o) group.set(root(c), root(o))
      else owner.set(id, c)
    }
  }
  const groups = new Map<MatchCard, MatchCard[]>()
  for (const c of cards) {
    const k = root(c)
    groups.set(k, [...(groups.get(k) ?? []), c])
  }

  const out: MatchResult = {}
  for (const g of groups.values()) {
    const ids = [...new Set(g.flatMap((c) => [...score.get(c)!.keys()]))]
    const cost = g.map((c) => [
      ...ids.map((id) => {
        const s = score.get(c)!.get(id)
        if (s == null) return 99
        const own = c.cm === id ? (times.get(id) === 1 ? -1.4 : -0.7) : 0
        return (s >= 3 ? 0 : s >= 2 ? 0.5 : s >= 1 ? 1.5 : 3.5) + own + orderCost(c, id) + priceCost(c, byId.get(id)!)
      }),
      ...g.map(() => NONE), // colonne «nessun prodotto»
    ])
    const pick = assign(cost)
    g.forEach((c, i) => {
      const id = ids[pick[i]]
      if (id == null || cost[i][pick[i]] >= NONE) {
        out[c.id] = 0
        return
      }
      const s = score.get(c)!.get(id)!
      const p = stablePrice(rowFields(byId.get(id)!)).price
      const gap = c.eur && p ? Math.max((p + 1) / (c.eur + 1), (c.eur + 1) / (p + 1)) : 1
      // nome che non torna: serve almeno che il prezzo non dica il contrario
      out[c.id] = (s < 1 && gap > 2.5) || (gap > 8 && c.cm !== id) ? 0 : id
    })
  }
  holoTwins(cards, byId, out)
  return out
}

/**
 * Aquapolis e Skyridge: la stessa carta esce normale ("13") e olografica ("H12"), con nome e attacchi uguali.
 * I collegamenti di TCGdex spesso le scambiano e il prezzo americano dell'olografica a volte manca.
 * L'olografica vale sempre di più: se le vendite del mese dicono il contrario, i due prodotti sono scambiati.
 */
function holoTwins(cards: MatchCard[], byId: Map<number, CmRow>, out: MatchResult) {
  const key = (c: MatchCard) => `${c.name}|${[...(c.attacks ?? [])].sort().join('|')}`
  const month = (id: number) => {
    const f = rowFields(byId.get(id)!)
    return Number(f['avg30'] ?? f['trend'] ?? 0)
  }
  for (const h of cards) {
    if (!/^H\d+$/.test(h.num) || !out[h.id]) continue
    const twins = cards.filter((c) => /^\d+$/.test(c.num) && key(c) === key(h))
    if (twins.length !== 1 || !out[twins[0].id]) continue
    const n = twins[0].id
    if (month(out[n]) > month(out[h.id]) && month(out[h.id]) > 0) [out[n], out[h.id]] = [out[h.id], out[n]]
  }
}

/**
 * Le espansioni Cardmarket dove stanno le carte di un set. Di solito lo dicono i collegamenti di TCGdex;
 * se mancano, o se portano a un'altra espansione (i nomi non tornano), si cerca quella con più nomi uguali.
 */
export function expansionsOf(cards: MatchCard[], expOf: Map<number, number>, byExp: Map<number, CmRow[]>, namesIdx: Map<string, Set<number>>, key: (name: string) => string): number[] {
  const linked = new Map<number, number>()
  for (const c of cards) {
    const e = c.cm ? expOf.get(c.cm) : undefined
    if (e != null) linked.set(e, (linked.get(e) ?? 0) + 1)
  }
  const tot = [...linked.values()].reduce((a, b) => a + b, 0)
  const own = [...linked].filter(([, k]) => k >= 3 || k / tot >= 0.1).map(([e]) => e)
  const cover = (es: number[]) => {
    const rows = es.flatMap((e) => byExp.get(e) ?? [])
    return cards.filter((c) => rows.some((r) => productMatch(c, r[1]) >= 2)).length / cards.length
  }
  const now = own.length ? cover(own) : 0
  if (now >= 0.6) return own
  const votes = new Map<number, number>()
  for (const c of cards) for (const e of namesIdx.get(key(c.name)) ?? []) votes.set(e, (votes.get(e) ?? 0) + 1)
  const cands = [...votes]
    .filter(([e, k]) => k >= Math.max(4, cards.length * 0.5) && !own.includes(e))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    // la stessa carta può stare anche in edizioni di altri paesi: a parità di nomi vince l'espansione inserita prima (quella inglese)
    .map(([e]) => ({ e, c: cover([e]), id: Math.min(...byExp.get(e)!.map((r) => r[0])), n: byExp.get(e)!.length }))
    .filter((x) => x.c >= 0.6)
  const best = Math.max(0, ...cands.map((x) => x.c))
  const pick = cands.filter((x) => x.c >= best - 0.05).sort((a, b) => a.id - b.id)[0]
  return pick && pick.c > now + 0.25 ? [pick.e] : own
}
