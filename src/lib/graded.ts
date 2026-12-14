// Prezzi delle gradate (idea 51), lato app: quali carte chiedere (le tue gradate e quelle che chiedi tu),
// e i prezzi arrivati di notte nel documento Firebase di questo telefono (campo "grp").
import { db, getMeta, setMeta, type CardRec } from '../db'
import { readMyDoc } from './cloud'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import type { GradedRec } from './gradedCore'

/** Le carte da chiedere a Pokémon Price Tracker: le tue gradate e quelle richieste dalla scheda */
export async function gradedWatch() {
  const owned = (await db.owned.where('game').equals('pokemon').toArray()).filter((o) => o.total > 0 && o.lots?.some((l) => l.grade))
  const asked = (await listExtras<{ k: string }>('x:grq:')).map((x) => x.v.k)
  const keys = [...new Set([...owned.map((o) => o.cardKey), ...asked])].slice(0, 200)
  const cards = (await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c)
  const sets = new Map((await db.sets.bulkGet([...new Set(cards.map((c) => c.setKey))])).filter((s) => !!s).map((s) => [s!.key, s!]))
  return cards.map((c) => {
    const s = sets.get(c.setKey)
    // giapponesi: il codice TCGplayer basta a trovarle senza ambiguità
    const jp = /^jp-\d+-(\d+)$/.exec(c.apiId)
    return { k: c.key, name: c.name, num: c.num, tot: s?.official ?? null, set: s?.name ?? '', ...(jp ? { t: Number(jp[1]) } : {}) }
  })
}

export const askGraded = (key: string) => putExtra(`x:grq:${key.replace(/[^\w:.-]/g, '_')}`, { k: key, at: Date.now() })
export const isAsked = async (key: string) => !!(await getExtra(`x:grq:${key.replace(/[^\w:.-]/g, '_')}`))
export const forgetGraded = (key: string) => deleteExtra(`x:grq:${key.replace(/[^\w:.-]/g, '_')}`)

/** Prende i prezzi arrivati stanotte (una volta per apertura, insieme agli altri dati) */
export async function pullGraded() {
  const d = await readMyDoc()
  if (d?.grp) await setMeta('grp', d.grp)
}

export async function gradedOf(key: string): Promise<GradedRec | undefined> {
  return (await getMeta<Record<string, GradedRec>>('grp'))?.[key.replace(/\//g, '__')]
}
