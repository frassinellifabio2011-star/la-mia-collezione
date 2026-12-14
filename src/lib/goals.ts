// Obiettivi (idea G5): record "x:goal:<id>" sincronizzati; il piano si ricalcola ogni volta dai prezzi di oggi
import { db, type CardRec } from '../db'
import { loadSetCards } from './catalog'
import { deleteExtra, listExtras, putExtra } from './extras'
import type { GoalCard } from './goalCore'
import { cardV2 } from './oracle2Card'
import { loadModel2, loadSets2, splitId } from './oracle2Data'
import { priceFor } from './value'

export type GoalKind = 'set' | 'list' | 'card'
export interface Goal {
  id: string
  kind: GoalKind
  name: string // "Completare 151", "La lista dei desideri", "Charizard ex"
  setKey?: string
  cardKey?: string
  deadline: string // AAAA-MM
  monthly: number
  last?: number // quante carte più care lasciare alla fine
  made: number
}

const PREFIX = 'x:goal:'
export async function listGoals(): Promise<Goal[]> {
  return (await listExtras<Goal>(PREFIX))
    .map((x) => x.v)
    .filter((g) => g?.id)
    .sort((a, b) => a.made - b.made)
}
export async function saveGoal(g: Omit<Goal, 'id' | 'made'> & { id?: string; made?: number }) {
  const goal: Goal = { ...g, id: g.id ?? Date.now().toString(36), made: g.made ?? Date.now() }
  await putExtra(PREFIX + goal.id, goal)
  return goal
}
export const deleteGoal = (id: string) => deleteExtra(PREFIX + id)

/** Le carte dell'obiettivo e quante ne hai già */
export async function goalCards(g: Goal): Promise<{ all: CardRec[]; have: Set<string> }> {
  let all: CardRec[] = []
  if (g.kind === 'set' && g.setKey) {
    await loadSetCards(g.setKey).catch(() => undefined)
    all = await db.cards.where('setKey').equals(g.setKey).toArray()
  } else if (g.kind === 'list') {
    const w = await db.wishlist.toArray()
    all = (await db.cards.bulkGet(w.map((x) => x.cardKey))).filter((c): c is CardRec => !!c)
  } else if (g.cardKey) {
    const c = await db.cards.get(g.cardKey)
    if (c) all = [c]
  }
  const owned = await db.owned.bulkGet(all.map((c) => c.key))
  const have = new Set(all.filter((_, i) => (owned[i]?.total ?? 0) > 0).map((c) => c.key))
  return { all, have }
}

/** Per il piano: prezzo di oggi e, dove l'Oracolo è affidabile, se la carta sale o scende nei prossimi 3 mesi */
export async function toGoalCards(cards: CardRec[]): Promise<GoalCard[]> {
  const poke = cards.filter((c) => c.game === 'pokemon' && c.apiId)
  if (poke.length) {
    await loadModel2().catch(() => undefined)
    await loadSets2([...new Set(poke.map((c) => splitId(c.apiId)?.set).filter((s): s is string => !!s))]).catch(() => undefined)
  }
  return cards.map((c) => {
    const eur = priceFor(c) ?? 0
    let trend: GoalCard['trend']
    if (c.game === 'pokemon' && eur > 0) {
      const v = cardV2(c.apiId, eur)
      if (v?.active && v.curve.length) {
        const p = v.curve.reduce((a, b) => (Math.abs(b.t - 91) < Math.abs(a.t - 91) ? b : a))
        const ch = p.e / eur - 1
        trend = ch >= 0.03 ? 'up' : ch <= -0.03 ? 'down' : undefined
      }
    }
    return { key: c.key, name: c.name, num: c.num, eur: Math.round(eur * 100) / 100, trend }
  })
}
