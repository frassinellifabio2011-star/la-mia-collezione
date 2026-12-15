// Futuro della collezione: raccoglie i pezzi con il loro valore e i prezzi passati. I calcoli: futureCore.ts
import { db, type CardRec } from '../db'
import type { FutItem } from './futureCore'
import { movieValue } from './movies'
import { loadReprints, sealedHistory } from './sealed'
import { uniqueValue } from './uniques'
import { histOf, ownedValue } from './value'

export async function loadFutureItems(): Promise<FutItem[]> {
  const items: FutItem[] = []
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const prices = await db.prices.bulkGet(owned.map((o) => o.cardKey))
  owned.forEach((o, i) => {
    const c = cards[i] as CardRec | undefined
    const value = ownedValue(c, o)
    if (!c || value <= 0) return
    items.push({ key: c.key, name: c.name, value, kind: o.lots?.some((l) => l.grade) ? 'graded' : 'card', pts: histOf(c, prices[i]?.points) ?? [] })
  })
  const reprints = await loadReprints().catch(() => ({}) as Record<string, unknown>)
  for (const u of await db.uniques.toArray()) {
    const value = uniqueValue(u)
    if (value <= 0) continue
    if (u.kind === 'sigillato' && u.cmId) {
      const pts = await sealedHistory({ cmId: u.cmId, exp: u.cmExp, tcgId: u.tcgId, tcgSet: u.tcgSet }).catch(() => [])
      items.push({ key: u.key, name: u.title, value, kind: 'sealed', pts, reprint: u.cmExp != null && !!reprints[String(u.cmExp)] })
    } else items.push({ key: u.key, name: u.title, value, kind: u.kind === 'sigillato' ? 'sealed' : 'other', pts: [] })
  }
  for (const m of await db.movies.toArray()) {
    const value = movieValue(m)
    if (value > 0) items.push({ key: m.key, name: m.title, value, kind: 'other', pts: [] })
  }
  return items
}
