// I miei mazzi: mazzi Pokémon che possiedi o che stai costruendo. Ognuno è un record sincronizzato "x:deck:<id>".
// Le carte sono scritte in inglese (nome, sigla e numero) perché così le vogliono Pokémon TCG Live e i tornei;
// la proprietà si conta con gli id TCGdex, uguali in tutte le lingue.
import { db, getMeta, setMeta, type CardRec } from '../db'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { loadSetCards } from './catalog'
import { addWish } from './wishlist'
import { rawPrice } from './value'
import type { PkCard, PkDeck } from './deckMatch'
import { isBasicEnergy, type MyCard, type MyDeck, type ParsedLine } from './deckText'

export * from './deckText'

const API = 'https://api.tcgdex.net/v2/en'
const KEY = (id: string) => `x:deck:${id}`
export const newId = () => Math.random().toString(36).slice(2, 10)

export async function listMyDecks() {
  return (await listExtras<MyDeck>('x:deck:')).map((x) => x.v).sort((a, b) => b.at - a.at)
}
export const getMyDeck = (id: string) => getExtra<MyDeck>(KEY(id))
export async function saveMyDeck(d: MyDeck) {
  await putExtra(KEY(d.id), { ...d, at: Date.now() })
}
export async function deleteMyDeck(id: string) {
  await deleteExtra(KEY(id))
}

// ---------- dati delle carte (catalogo inglese, salvati sul telefono) ----------

interface EnCard {
  id: string
  localId: string
  name: string
  category?: string
  stage?: string
  energyType?: string
  regulationMark?: string
  legal?: { standard?: boolean; expanded?: boolean }
  image?: string
  set?: { id: string }
}
const cardMem = new Map<string, Promise<EnCard | null>>()
async function enCard(id: string): Promise<EnCard | null> {
  if (!cardMem.has(id))
    cardMem.set(
      id,
      (async () => {
        const saved = await getMeta<EnCard>(`en-card:${id}`)
        if (saved) return saved
        try {
          const r = await fetch(`${API}/cards/${encodeURIComponent(id)}`)
          if (!r.ok) return null
          const c = (await r.json()) as EnCard
          const slim: EnCard = { id: c.id, localId: c.localId, name: c.name, category: c.category, stage: c.stage, energyType: c.energyType, regulationMark: c.regulationMark, legal: c.legal, image: c.image, set: c.set && { id: c.set.id } }
          await setMeta(`en-card:${id}`, slim)
          return slim
        } catch {
          cardMem.delete(id)
          return null
        }
      })(),
    )
  return cardMem.get(id)!
}

async function sameName(name: string): Promise<{ id: string; localId: string; image?: string }[]> {
  const key = `en-name:${name.toLowerCase()}`
  const saved = await getMeta<{ id: string; localId: string; image?: string }[]>(key)
  if (saved) return saved
  try {
    const r = await fetch(`${API}/cards?name=eq:${encodeURIComponent(name)}`)
    if (!r.ok) return []
    const xs = ((await r.json()) as { id: string; localId: string; image?: string }[]).map((c) => ({ id: c.id, localId: c.localId, image: c.image }))
    await setMeta(key, xs)
    return xs
  } catch {
    return []
  }
}

/** Sigla del set come la stampano le carte (TWM, MEG…) */
async function setCode(setId: string): Promise<string | undefined> {
  const local = await db.sets.get(`pokemon:${setId}`)
  if (local?.code) return local.code
  const key = `en-set-code:${setId}`
  const saved = await getMeta<string>(key)
  if (saved !== undefined) return saved || undefined
  try {
    const r = await fetch(`${API}/sets/${encodeURIComponent(setId)}`)
    const s = r.ok ? ((await r.json()) as { abbreviation?: { official?: string } }) : undefined
    const code = s?.abbreviation?.official ?? ''
    await setMeta(key, code)
    return code || undefined
  } catch {
    return undefined
  }
}

const KIND: Record<string, PkCard['k']> = { Pokemon: 'p', Trainer: 't', Energy: 'e' }
/** Nei mazzi il prezzo si salva senza lingua (come nelle liste dei tornei): la lingua si applica quando si mostra */
const rawOf = (c: CardRec | undefined) => (c ? (rawPrice(c) ?? 0) : 0)
const numOf = (localId: string) => localId.replace(/^0+(?=\d)/, '')

/** Una carta dal catalogo (id TCGdex) pronta per il mazzo. Senza rete usa quello che c'è sul telefono */
export async function cardForDeck(id: string, count = 1): Promise<MyCard | null> {
  const en = await enCard(id)
  if (!en) {
    const local = await db.cards.get(`pokemon:${id}`)
    if (!local) return null
    const set = await db.sets.get(local.setKey)
    return { k: 'p', c: count, n: local.name, s: set?.code ? `${set.code} ${numOf(local.num)}` : '', id, ids: [id], eur: rawPrice(local) ?? 0, img: local.img?.replace(/\/low\.(webp|png|jpg)$/, '') ?? null }
  }
  const k = KIND[en.category ?? ''] ?? 'p'
  const code = en.set ? await setCode(en.set.id) : undefined
  const same = await sameName(en.name)
  const basic = k === 'e' && en.energyType === 'Normal'
  return {
    k,
    c: count,
    n: en.name,
    s: code ? `${code} ${numOf(en.localId)}` : '',
    id,
    ids: [id, ...same.map((x) => x.id).filter((x) => x !== id)],
    eur: rawOf(await db.cards.get(`pokemon:${id}`)),
    img: en.image ?? null,
    ...(basic ? { b: 1 as const } : {}),
    reg: en.regulationMark,
    std: en.legal?.standard,
    exp: en.legal?.expanded,
    base: k === 'p' ? en.stage === 'Basic' : undefined,
  }
}

/** Completa le carte di un mazzo con segno di regolamento, validità e Pokémon Base (in sottofondo, quando c'è rete) */
export async function enrichDeck(d: MyDeck): Promise<MyDeck | undefined> {
  let changed = false
  const cards: MyCard[] = []
  for (const c of d.cards) {
    if (c.id && (c.std === undefined || (c.k === 'p' && c.base === undefined))) {
      const en = await enCard(c.id)
      if (en) {
        changed = true
        cards.push({ ...c, reg: en.regulationMark, std: en.legal?.standard, exp: en.legal?.expanded, base: c.k === 'p' ? en.stage === 'Basic' : undefined, img: c.img ?? en.image ?? null })
        continue
      }
    }
    cards.push(c)
  }
  return changed ? { ...d, cards } : undefined
}

/** Trova le carte di una lista incollata nel catalogo inglese */
export async function cardsFromList(lines: ParsedLine[]): Promise<{ cards: MyCard[]; missed: string[] }> {
  const cards: MyCard[] = []
  const missed: string[] = []
  for (const l of lines) {
    const prints = await sameName(l.n.replace(/^basic\s+/i, '').replace(/^\{([A-Z])\}\s+energy$/i, (_, t) => `${ENERGY[t as string] ?? t} Energy`))
    let pick = prints[0]
    if (l.code && l.num) {
      // stessa sigla del set E stesso numero (la sola cifra non basta: Dreepy 128 esiste in più set)
      const sameNum = prints.filter((x) => numOf(x.localId) === numOf(l.num!))
      let exact: typeof pick | undefined
      for (const x of sameNum) {
        if ((await setCode(x.id.slice(0, x.id.lastIndexOf('-')))) === l.code) {
          exact = x
          break
        }
      }
      pick = exact ?? sameNum[0] ?? pick
    }
    const card = pick ? await cardForDeck(pick.id, l.c) : null
    // se la stampa esatta non c'è nel catalogo teniamo sigla e numero scritti nella lista
    if (card && l.code && l.num && card.s !== `${l.code} ${numOf(l.num)}`) card.s = `${l.code} ${numOf(l.num)}`
    if (card) cards.push({ ...card, k: l.k === 'e' || card.k === 'e' ? 'e' : card.k })
    else {
      missed.push(l.n)
      cards.push({ k: l.k, c: l.c, n: l.n, s: l.code && l.num ? `${l.code} ${l.num}` : '', id: null, ids: [], eur: 0, img: null })
    }
  }
  return { cards: merge(cards), missed }
}
const ENERGY: Record<string, string> = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', Y: 'Fairy' }

/** Somma le righe uguali (stessa carta) */
export function merge(cards: MyCard[]) {
  const out: MyCard[] = []
  for (const c of cards) {
    const same = out.find((x) => (x.id ? x.id === c.id : x.n === c.n && x.s === c.s))
    if (same) same.c += c.c
    else out.push({ ...c })
  }
  return out
}

/** Copia un mazzo dei tornei tra i tuoi */
export function fromTournament(t: PkDeck): MyDeck {
  return { id: newId(), name: t.name, format: 'standard', from: t.id, cards: t.cards.map((c) => ({ ...c, std: true })), at: Date.now() }
}

// ---------- mancanti e carte bloccate ----------

/** Le carte che mancano nei desideri (la versione del mazzo; scarica il set se serve) */
export async function wishMissing(rows: { id: string | null; missing: number; basic: boolean }[]) {
  let ok = 0
  for (const r of rows) {
    if (!r.id || r.basic || r.missing <= 0) continue
    await loadSetCards(`pokemon:${r.id.slice(0, r.id.lastIndexOf('-'))}`).catch(() => undefined)
    const card = await db.cards.get(`pokemon:${r.id}`)
    if (!card) continue
    if (!(await db.wishlist.get(card.key))) await addWish(card)
    ok++
  }
  return ok
}

/** Copie impegnate nei mazzi montati, per carta (chiave del database): non sono doppie da scambiare o vendere */
export async function deckLocks(): Promise<Map<string, number>> {
  const decks = (await listMyDecks()).filter((d) => d.built)
  const out = new Map<string, number>()
  if (!decks.length) return out
  const owned = await db.owned.where('game').equals('pokemon').toArray()
  const left = new Map(owned.map((o) => [o.cardKey, o.total]))
  for (const d of decks)
    for (const c of d.cards) {
      if (isBasicEnergy(c)) continue
      let need = c.c
      for (const id of c.ids.length ? c.ids : c.id ? [c.id] : []) {
        const k = `pokemon:${id}`
        const n = Math.min(left.get(k) ?? 0, need)
        if (n > 0) {
          left.set(k, (left.get(k) ?? 0) - n)
          out.set(k, (out.get(k) ?? 0) + n)
          need -= n
        }
        if (!need) break
      }
    }
  return out
}
/** Doppie di una carta tenendo conto dei mazzi montati */
export const spareOf = (total: number, locked = 0) => Math.max(0, total - Math.max(1, locked))
