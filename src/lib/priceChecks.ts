// «Controlla queste 10»: le tue carte in cui un errore di prezzo pesa di più. La lista resta la stessa finché non la finisci.
import { trustOf } from '../components/PriceTrust'
import { db, type CardRec, type OwnedRec } from '../db'
import { getExtra, putExtra } from './extras'
import { allSeen, pickChecks } from './seen'
import { eraOf } from './langPriceCore'
import { fitVariant, isWest, ownedValue, seenPrice } from './value'

const KEY = 'x:pref:checks'
const DAYS = 30
interface Saved {
  t: number
  keys: string[]
}
export interface Check {
  card: CardRec
  owned: OwnedRec
  value: number
  setName?: string
  why: string
  done: boolean
}

export async function loadChecks(): Promise<Check[]> {
  const owned = new Map((await db.owned.where('game').equals('pokemon').toArray()).filter((o) => o.total > 0).map((o) => [o.cardKey, o]))
  const cards = new Map((await db.cards.bulkGet([...owned.keys()])).filter((c): c is CardRec => !!c && isWest(c) && c.manualPrice == null).map((c) => [c.key, c]))
  const doneAt = (k: string, t: number) => allSeen().some((s) => s.k === k && s.t >= t)
  let saved = await getExtra<Saved>(KEY)
  if (saved) saved = { ...saved, keys: saved.keys.filter((k) => cards.has(k)) }
  if (!saved?.keys.length || Date.now() - saved.t > DAYS * 86400000 || saved.keys.every((k) => doneAt(k, saved!.t))) {
    const keys = pickChecks(
      [...cards.values()]
        .filter((c) => !seenPrice(c, variantOf(owned.get(c.key)!))?.exact)
        // le gradate hanno un valore loro: non dipendono da questo prezzo
        .filter((c) => !owned.get(c.key)!.lots?.some((l) => l.grade))
        .map((c) => ({ k: c.key, value: ownedValue(c, owned.get(c.key)), level: trustOf(c)?.level ?? 'ok', us: eraOf(c.apiId) !== 'new' })),
    ).map((x) => x.k)
    saved = { t: Date.now(), keys }
    if (keys.length) await putExtra(KEY, saved)
  }
  const sets = new Map((await db.sets.bulkGet([...new Set(saved.keys.map((k) => cards.get(k)!.setKey))])).map((s) => [s?.key, s?.name]))
  return saved.keys.map((k) => {
    const card = cards.get(k)!
    const o = owned.get(k)!
    const t = trustOf(card)
    return {
      card,
      owned: o,
      value: ownedValue(card, o),
      setName: sets.get(card.setKey),
      why: eraOf(card.apiId) !== 'new' ? 'Carta vecchia, prezzo stimato' : t?.level === 'weak' ? 'Quasi nessuna vendita' : 'Prezzo da controllare',
      done: doneAt(k, saved!.t),
    }
  })
}
const variantOf = (o: OwnedRec) => (Object.entries(o.qty).find(([, n]) => (n ?? 0) > 0)?.[0] ?? 'normal') as ReturnType<typeof fitVariant>
