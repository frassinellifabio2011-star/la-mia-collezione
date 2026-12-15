// Listino Cardmarket ufficiale, preparato ogni notte da scripts/cardmarket.mjs nel ramo "dati".
// Scarichiamo solo le espansioni che servono e le teniamo sul telefono per mezza giornata.
import { db, getMeta, setMeta, type CardRec } from '../db'
import { checkLink, rowFields, type CardForLink, type CmFields, type CmRow } from './cmCore'

const DATI = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati'
const BASE = `${DATI}/cardmarket`
const FRESH = 12 * 3600 * 1000

interface Saved<T> {
  at: string // data del listino
  got: number // quando l'abbiamo scaricato
  data: T
}

const mem = new Map<string, Promise<unknown>>()
/** Un file del listino: dalla memoria, dal telefono se recente, altrimenti dalla rete (se manca la rete, quello vecchio) */
export function load<T>(path: string, pick: (j: { at: string } & Record<string, unknown>) => T): Promise<T | undefined> {
  let p = mem.get(path) as Promise<T | undefined> | undefined
  if (!p) {
    p = (async () => {
      const key = `cm:${path}`
      const url = path.startsWith('../') ? `${DATI}/${path.slice(3)}` : `${BASE}/${path}`
      const saved = await getMeta<Saved<T>>(key)
      if (saved && Date.now() - saved.got < FRESH) return saved.data
      try {
        const r = await fetch(url)
        if (!r.ok) return saved?.data
        const j = await r.json()
        const data = pick(j)
        await setMeta(key, { at: j.at, got: Date.now(), data })
        return data
      } catch {
        return saved?.data
      }
    })()
    mem.set(path, p)
    // se fallisce, la prossima volta si riprova
    p.then((v) => v === undefined && mem.delete(path))
  }
  return p
}

const index = () => load<[number, number][]>('idx.json', (j) => j.runs as [number, number][])
export const expansion = (e: number) => load<CmRow[]>(`e/${e}.json`, (j) => j.rows as CmRow[])
/** Carta → prodotto Cardmarket, deciso ogni notte guardando tutto il set (scripts/abbina.mjs); 0 = nessun prodotto sicuro */
export const pairsOf = (setId: string) => load<Record<string, number>>(`../abbina/${encodeURIComponent(setId)}.json`, (j) => j.c as Record<string, number>)
/** La data del listino che l'app sta usando */
export async function listDate(): Promise<string | undefined> {
  await index()
  return (await getMeta<Saved<unknown>>('cm:idx.json'))?.at
}

/** L'espansione Cardmarket di un prodotto */
export async function expansionOf(id: number): Promise<number | undefined> {
  const runs = await index()
  if (!runs?.length || id < runs[0][0]) return undefined
  let lo = 0,
    hi = runs.length - 1
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (runs[m][0] <= id) lo = m
    else hi = m - 1
  }
  return runs[lo][1]
}

/** Per ogni set, in quale espansione Cardmarket stanno le sue carte (imparato dalle carte già controllate) */
type SetExp = Record<string, Record<number, number>>
async function setExpansion(setKey: string): Promise<number | undefined> {
  const m = (await getMeta<SetExp>('cmSetExp'))?.[setKey]
  if (!m) return undefined
  return Number(Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0]) || undefined
}
async function learnSetExpansion(setKey: string, exp: number) {
  const all = (await getMeta<SetExp>('cmSetExp')) ?? {}
  const m = (all[setKey] ??= {})
  m[exp] = Math.min(50, (m[exp] ?? 0) + 1)
  await setMeta('cmSetExp', all)
}

export interface CmResult {
  id?: number
  fixed?: boolean // il collegamento di TCGdex mancava o era sbagliato: corretto
  wrong?: boolean // collegamento sbagliato e prodotto giusto non trovato
  fields?: CmFields // prezzi del prodotto scelto
  name?: string // nome del prodotto su Cardmarket (inglese)
}

/**
 * Il prodotto Cardmarket giusto per la carta, con i prezzi di stanotte.
 * undefined = listino non disponibile (offline, o non ancora preparato): si usa TCGdex come prima.
 */
export async function cardmarketFor(card: CardRec, cmId: number | undefined, link: CardForLink, usdEur: number | undefined, priceV: number): Promise<CmResult | undefined> {
  // l'abbinamento di stanotte, fatto su tutto il set, vale più di quello carta per carta qui sotto
  const pair = (await pairsOf(card.apiId.slice(0, card.apiId.lastIndexOf('-'))))?.[card.apiId]
  if (pair === 0) return { id: undefined, wrong: true }
  if (pair) {
    const e = await expansionOf(pair)
    const row = e ? (await expansion(e))?.find((x) => x[0] === pair) : undefined
    if (row) return { id: pair, fixed: pair !== cmId || undefined, fields: rowFields(row), name: row[1] }
  }
  const ownExp = cmId ? await expansionOf(cmId) : undefined
  const setExp = (await setExpansion(card.setKey)) ?? ownExp
  if (!setExp) return undefined
  const lists = await Promise.all([...new Set([setExp, ownExp].filter((x): x is number => !!x))].map(expansion))
  const rows = lists.flatMap((l) => l ?? [])
  if (!rows.length) return undefined
  // prodotti già presi da altre carte del set (solo quelle già controllate con questo sistema)
  const others = await db.cards.where('setKey').equals(card.setKey).toArray()
  const used = new Set(others.filter((c) => c.key !== card.key && c.cmId && (c.priceV ?? 0) >= priceV && c.priceSrc !== 'tcgplayer').map((c) => c.cmId!))
  const r = checkLink(link, cmId, rows, used, usdEur)
  const row = r.id ? rows.find((x) => x[0] === r.id) : undefined
  if (row && !r.wrong) {
    const e = await expansionOf(row[0])
    if (e) await learnSetExpansion(card.setKey, e)
  }
  return { ...r, fields: row ? rowFields(row) : undefined, name: row?.[1] }
}
