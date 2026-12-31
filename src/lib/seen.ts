// I prezzi visti da te: record sincronizzati "x:seen:" e, a ogni cambio, le stime corrette. I calcoli: seenCore.ts
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, type CardRec, type Variant } from '../db'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { getLearned, setLearned, type CardLang } from './langPriceCore'
import { allSeen, learn, seenId, setSeen, type Seen, type SeenKind } from './seenCore'
import { SEED } from './seenSeed'
import { baseEn, fitVariant, ownedValue, withOldFirstEd } from './value'

export * from './seenCore'
const PREFIX = 'x:seen:'
const SEEDED = 'x:pref:seenSeed'
const FIRST_ED = 'x:pref:firstEdFix'

let version = 0
const subs = new Set<() => void>()
function apply(list: Seen[]) {
  const same = JSON.stringify(list) === JSON.stringify(allSeen())
  setSeen(list)
  setLearned(learn(list).learned)
  if (same) return
  version++
  subs.forEach((f) => f())
}
const load = async () => (await listExtras<Seen>(PREFIX)).map((x) => x.v).filter((x) => x?.k && x.p > 0)

/** Chi la usa si ridisegna quando cambia un prezzo visto (anche da un altro dispositivo) */
export function useSeenVersion() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => version,
  )
}

async function total() {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  return owned.reduce((a, o, i) => a + ownedValue(cards[i], o), 0)
}
/**
 * Un prezzo corretto non è un movimento del mercato: si salva di quanto cambia il valore delle carte ("x:fix:"),
 * così il grafico del valore riporta i giorni prima ai conti di adesso (loadHistory in lib/stats.ts).
 */
async function change(fn: () => Promise<unknown>) {
  const before = await total()
  await fn()
  apply(await load())
  const diff = Math.round(((await total()) - before) * 100) / 100
  if (Math.abs(diff) >= 0.01) await putExtra(`x:fix:${Date.now().toString(36)}`, { t: Date.now(), diff })
}

/** Una volta sola: le prime edizioni non prendono più il prezzo della carta normale. È una correzione, non un calo del mercato */
async function fixFirstEd() {
  if (await getExtra(FIRST_ED)) return
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  if (!owned.length) return // telefono nuovo: si aspetta la sincronizzazione
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const sum = () => owned.reduce((a, o, i) => a + ownedValue(cards[i], o), 0)
  const diff = Math.round((sum() - withOldFirstEd(sum)) * 100) / 100
  await putExtra(FIRST_ED, 1)
  if (Math.abs(diff) >= 0.01) await putExtra(`x:fix:${Date.now().toString(36)}-1ed`, { t: Date.now(), diff })
}

/** All'avvio, prima di disegnare: i prezzi visti devono esserci già al primo conto */
export async function startSeen() {
  apply(await load())
  liveQuery(load).subscribe({ next: apply, error: () => undefined })
  await fixFirstEd()
  if (await getExtra(SEEDED)) return
  await putExtra(SEEDED, 1)
  await change(async () => {
    for (const s of SEED) if (!(await getExtra(PREFIX + seenId(s)))) await putExtra(PREFIX + seenId(s), s)
  })
}

export async function saveSeen(card: CardRec, x: { v: Variant; l: CardLang; c: string; p: number; s: SeenKind }) {
  const v = fitVariant(card, x.v)
  const s: Seen = { ...x, v, k: card.key, t: Date.now(), e: baseEn(card, v) }
  await change(() => putExtra(PREFIX + seenId(s), s))
}
/** Rimette un prezzo com'era, con la sua data */
export const restoreSeen = (s: Seen) => change(() => putExtra(PREFIX + seenId(s), s))
export const removeSeen = (s: Seen) => change(() => deleteExtra(PREFIX + seenId(s)))

/** Le correzioni imparate, per gli avvisi del mattino che calcola GitHub */
export const learnedText = () => JSON.stringify(getLearned())
