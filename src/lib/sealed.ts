// Prodotti sigillati (buste, box, display, tin…) dal listino ufficiale di Cardmarket, preparato ogni notte
// da scripts/cardmarket.mjs nel ramo "dati" (cardmarket/sigillati.json). I nomi sono in inglese:
// per cercare in italiano traduciamo il nome del set con l'elenco dei set di TCGdex.
import { db, getMeta, setMeta, type UniqueRec } from '../db'
import { load } from './cardmarket'
import { norm } from './fuzzy'

/** [id, nome, tipo, espansione, tendenza, media 30 giorni, prezzo più basso, media 7 giorni] */
export type SealedRow = [number, string, string, number, number | null, number | null, number | null, number | null]

export const loadSealed = () => load<SealedRow[]>('sigillati.json', (j) => j.rows as SealedRow[])

/** Prezzo di un pezzo: la media del mese (o della settimana, o la tendenza), mai troppo sopra l'offerta più bassa */
export function sealedPrice(r: SealedRow): number | undefined {
  const base = r[5] ?? r[7] ?? r[4] ?? undefined
  const low = r[6] ?? undefined
  if (base == null) return low
  return Math.round((low != null ? Math.min(base, low * 1.3) : base) * 100) / 100
}

export type SealedKind = 'all' | 'buste' | 'box' | 'display' | 'tin' | 'altro'
export const SEALED_KINDS: [SealedKind, string][] = [
  ['all', 'Tutti'],
  ['buste', 'Buste'],
  ['box', 'Box'],
  ['display', 'Display'],
  ['tin', 'Tin'],
  ['altro', 'Altro'],
]
export function kindOf(cat: string): SealedKind {
  if (/Booster|Blister/i.test(cat)) return 'buste'
  if (/Display/i.test(cat)) return 'display'
  if (/Tin/i.test(cat)) return 'tin'
  if (/Box|Elite|Theme|Trainer|Set/i.test(cat)) return 'box'
  return 'altro'
}
const CAT_IT: Record<string, string> = {
  Booster: 'busta',
  Blisters: 'blister',
  Display: 'display',
  Tins: 'tin',
  'Elite Trainer Boxes': 'Elite Trainer Box',
  'Box Set': 'box',
  'Theme Decks': 'mazzo tematico',
  'Trainer Kits': 'kit allenatore',
  Coins: 'moneta',
  Lot: 'lotto',
}
export const catLabel = (cat: string) => CAT_IT[cat] ?? cat

/** Nomi inglesi dei set Pokémon (TCGdex), tenuti una settimana sul telefono */
async function englishSetNames(): Promise<Map<string, string>> {
  const saved = await getMeta<{ at: number; list: [string, string][] }>('enSetNames')
  if (saved && Date.now() - saved.at < 7 * 86400000) return new Map(saved.list)
  try {
    const r = await fetch('https://api.tcgdex.net/v2/en/sets')
    const list: { id: string; name: string }[] = await r.json()
    const pairs = list.map((s) => [s.id, s.name] as [string, string])
    await setMeta('enSetNames', { at: Date.now(), list: pairs })
    return new Map(pairs)
  } catch {
    return new Map(saved?.list ?? [])
  }
}

export interface SealedHit {
  row: SealedRow
  price?: number
  setName?: string // nome italiano del set, se lo conosciamo
}

/**
 * Cerca nel listino. Le parole possono essere il nome del prodotto in inglese ("Elite Trainer Box")
 * o il nome del set in italiano ("Evoluzioni Prismatiche") o in inglese.
 */
export async function searchSealed(q: string, kind: SealedKind = 'all', limit = 60): Promise<SealedHit[] | undefined> {
  const rows = await loadSealed()
  if (!rows) return undefined
  const words = norm(q).split(' ').filter((w) => w.length > 1)
  if (!words.length) return []
  const sets = await db.sets.where('game').equals('pokemon').toArray()
  const en = await englishSetNames()
  // set italiani che corrispondono alla ricerca → nome inglese (per il nome del prodotto) ed espansione Cardmarket
  const setExp = (await getMeta<Record<string, Record<number, number>>>('cmSetExp')) ?? {}
  const itMatch = sets.filter((s) => {
    const n = norm(s.name)
    return words.every((w) => n.includes(w)) || (words.length >= 2 && n.includes(words.join(' ')))
  })
  const enNames = new Map<string, string>() // nome inglese normalizzato → nome italiano
  const exps = new Map<number, string>() // espansione → nome italiano
  for (const s of itMatch) {
    const e = en.get(s.id)
    if (e) enNames.set(norm(e), s.name)
    for (const x of Object.keys(setExp[s.key] ?? {})) exps.set(Number(x), s.name)
  }
  // nome italiano dei set per l'etichetta, anche quando si cerca in inglese
  const itByEn = new Map<string, string>()
  for (const s of sets) {
    const e = en.get(s.id)
    if (e) itByEn.set(norm(e), s.name)
  }
  const out: SealedHit[] = []
  for (const r of rows) {
    if (kind !== 'all' && kindOf(r[2]) !== kind) continue
    const name = norm(r[1])
    let setName: string | undefined = exps.get(r[3])
    let ok = !!setName
    if (!ok)
      for (const [e, it] of enNames)
        if (name.startsWith(e)) {
          ok = true
          setName = it
        }
    if (!ok) ok = words.every((w) => name.includes(w))
    if (!ok) continue
    if (!setName) for (const [e, it] of itByEn) if (e.length > 3 && name.startsWith(e)) setName = it
    out.push({ row: r, price: sealedPrice(r), setName })
  }
  // prima i set più recenti; dentro lo stesso set i prodotti "normali" (nome più corto) prima delle confezioni speciali
  return out.sort((a, b) => b.row[3] - a.row[3] || a.row[1].length - b.row[1].length).slice(0, limit)
}

export async function sealedById(id: number): Promise<SealedRow | undefined> {
  return (await loadSealed())?.find((r) => r[0] === id)
}

/** Codici a barre imparati: la prima volta scegli il prodotto, poi basta inquadrarlo */
export async function sealedByEan(ean: string): Promise<number | undefined> {
  const mine = await db.uniques.filter((u) => u.kind === 'sigillato' && u.ean === ean && !!u.cmId).first()
  if (mine?.cmId) return mine.cmId
  return (await getMeta<Record<string, number>>('sealedEan'))?.[ean]
}
export async function learnEan(ean: string, id: number) {
  const m = (await getMeta<Record<string, number>>('sealedEan')) ?? {}
  m[ean] = id
  await setMeta('sealedEan', m)
}

/** Aggiorna il valore dei sigillati collegati al listino (al massimo una volta ogni 12 ore) */
export async function refreshSealedValues(force = false) {
  const list = (await db.uniques.where('kind').equals('sigillato').toArray()).filter((u) => u.cmId && !u.valueManual)
  if (!list.length) return
  const stale = list.filter((u) => force || !u.priceAt || Date.now() - u.priceAt > 12 * 3600000)
  if (!stale.length) return
  const rows = await loadSealed()
  if (!rows) return
  const byId = new Map(rows.map((r) => [r[0], r]))
  for (const u of stale) {
    const r = byId.get(u.cmId!)
    const p = r ? sealedPrice(r) : undefined
    if (p == null) continue
    const changes: Partial<UniqueRec> = { value: p, priceAt: Date.now() }
    await db.uniques.update(u.key, changes)
  }
}

export const cmSealedUrl = (name: string) => `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(name)}`
