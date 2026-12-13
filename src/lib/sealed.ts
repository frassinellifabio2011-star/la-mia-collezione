// Prodotti sigillati (buste, box, display, tin…) dal listino ufficiale di Cardmarket, preparato ogni notte
// da scripts/cardmarket.mjs nel ramo "dati" (cardmarket/sigillati.json). I nomi sono in inglese:
// per cercare in italiano traduciamo il nome del set con l'elenco dei set di TCGdex.
import { db, getMeta, setMeta, type UniqueRec } from '../db'
import { load } from './cardmarket'
import { norm } from './fuzzy'
import { getExtra, listExtras, putExtra, deleteExtra } from './extras'
import { mergeHistory, type Columns, type Pt, type SealedWish } from './sealedCore'

/** [id, nome, tipo, espansione, tendenza, media 30 giorni, prezzo più basso, media 7 giorni, prodotto TCGplayer?, set TCGdex?] */
export type SealedRow = [number, string, string, number, number | null, number | null, number | null, number | null, number?, string?]

/** Foto del prodotto (dal catalogo TCGplayer), se l'abbiamo collegato */
export const sealedImg = (tcg?: number, big = false) => (tcg ? `https://tcgplayer-cdn.tcgplayer.com/product/${tcg}_${big ? '400w' : '200w'}.jpg` : undefined)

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
  const list = (await db.uniques.where('kind').equals('sigillato').toArray()).filter((u) => u.cmId)
  if (!list.length) return
  const stale = list.filter((u) => force || !u.priceAt || Date.now() - u.priceAt > 12 * 3600000 || u.cmExp == null)
  if (!stale.length) return
  const rows = await loadSealed()
  if (!rows) return
  const byId = new Map(rows.map((r) => [r[0], r]))
  for (const u of stale) {
    const r = byId.get(u.cmId!)
    if (!r) continue
    const p = sealedPrice(r)
    const changes: Partial<UniqueRec> = { cmExp: r[3] }
    if (p != null && !u.valueManual) Object.assign(changes, { value: p, priceAt: Date.now() })
    if (r[8]) Object.assign(changes, { tcgId: r[8], tcgSet: r[9] })
    await db.uniques.update(u.key, changes)
  }
}

export const cmSealedUrl = (name: string) => `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(name)}`

// ---------- storico dei prezzi e ristampe (ramo "dati") ----------

const RAW = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati'
const rawMem = new Map<string, Promise<unknown>>()
/** Un file del ramo dati, tenuto sul telefono mezza giornata (senza rete: quello vecchio) */
function raw<T>(path: string): Promise<T | undefined> {
  let p = rawMem.get(path) as Promise<T | undefined> | undefined
  if (!p) {
    p = (async () => {
      const key = `raw:${path}`
      const saved = await getMeta<{ got: number; data: T }>(key)
      if (saved && Date.now() - saved.got < 12 * 3600000) return saved.data
      try {
        const r = await fetch(`${RAW}/${path}`)
        if (!r.ok) return saved?.data
        const data = (await r.json()) as T
        await setMeta(key, { got: Date.now(), data })
        return data
      } catch {
        return saved?.data
      }
    })()
    rawMem.set(path, p)
    p.then((v) => v === undefined && rawMem.delete(path))
  }
  return p
}

/** Storico del prezzo di un sigillato: Cardmarket da quando lo registriamo, prima il mercato americano */
export async function sealedHistory(x: { cmId: number; exp?: number; tcgId?: number; tcgSet?: string; price?: number }): Promise<Pt[]> {
  let exp = x.exp
  if (exp == null) exp = (await sealedById(x.cmId))?.[3]
  const [cm, us] = await Promise.all([
    exp != null ? raw<Columns>(`sig-storico/${exp}.json`) : undefined,
    x.tcgSet ? raw<Columns>(`storico/sigillati/${x.tcgSet}.json`) : undefined,
  ])
  const today = x.price != null ? { d: new Date().toLocaleDateString('sv-SE'), p: x.price } : undefined
  return mergeHistory(cm, x.cmId, us, x.tcgId, today)
}

export interface Reprint {
  at: string
  n: number // prodotti scesi insieme
  pct: number // calo medio (negativo)
}
/** Set con una possibile ristampa nelle ultime 3 settimane, per espansione Cardmarket */
export const loadReprints = async () => (await raw<Record<string, Reprint>>('sig-storico/ristampe.json')) ?? {}

// ---------- desideri sigillati (record "x:" sincronizzati) ----------

export const listSealedWishes = async () => (await listExtras<SealedWish>('x:sealwish:')).map((x) => x.v).sort((a, b) => b.at - a.at)
export const getSealedWish = (id: number) => getExtra<SealedWish>(`x:sealwish:${id}`)
export async function saveSealedWish(w: SealedWish) {
  await putExtra(`x:sealwish:${w.id}`, w)
  import('./alerts').then((m) => m.pushWatch()).catch(() => {})
}
export async function removeSealedWish(id: number) {
  await deleteExtra(`x:sealwish:${id}`)
  import('./alerts').then((m) => m.pushWatch()).catch(() => {})
}

// ---------- Oracolo dei sigillati (scripts/oracoloSig.mjs) ----------

export interface SealedOracle {
  at: string
  ok: boolean // la prova sul passato è andata abbastanza bene da dare consigli
  why?: string
  h: number // settimane avanti
  score?: number // consigli «compra» giusti, su 100
  base?: number // a caso, su 100
  thr?: number // probabilità minima per dire «compra»
  q?: [number, number, number] // quanto sono saliti davvero (logaritmo): 25%, metà, 75%
  weeks?: number
  items?: Record<string, [number, string[]]> // prodotto TCGplayer → [probabilità su 100, motivi]
}
export const loadSealedOracle = () => raw<SealedOracle>('sig-storico/oracolo.json')

export interface SealedAdvice {
  p: number // su 100
  buy: boolean
  why: string[]
  lo?: number // forchetta di prezzo tra 3 mesi (€)
  mid?: number
  hi?: number
}
/** Consiglio per un prodotto (serve il collegamento a TCGplayer) */
export function sealedAdvice(o: SealedOracle | undefined, tcg: number | undefined, price: number | undefined): SealedAdvice | undefined {
  if (!o?.ok || !o.items || !tcg) return undefined
  const it = o.items[String(tcg)]
  if (!it) return undefined
  const buy = it[0] >= (o.thr ?? 101)
  const r = (x: number) => (price ? Math.round(price * Math.exp(x) * 100) / 100 : undefined)
  return { p: it[0], buy, why: it[1], lo: o.q && r(o.q[0]), mid: o.q && r(o.q[1]), hi: o.q && r(o.q[2]) }
}
