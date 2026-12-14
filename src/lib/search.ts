// Ricerca di una carta in tutti i set: prima nella collezione, poi online.
import { db, type CardRec, type Game, type OwnedRec, type UniqueRec, type Variant } from '../db'
import { ensureSetList, loadSetCards } from './catalog'
import { fuzzyMatches, parseQuery, scoreText } from './fuzzy'
import { isPocketSetId } from '../sources/pokemon'
import { jpFindIndex, jpImg } from '../sources/pokemonJp'
import { passes, type NameStat, type SmartPart } from './smartQuery'
import { priceFor } from './value'

export interface SearchHit {
  key: string // stessa chiave che avrà la carta nel database
  setKey: string
  game: Game
  name: string
  num: string
  img?: string
  imgAlt?: string
  setName?: string
}

// ricerca tollerante: errori di battitura, numeri delle carte, punteggio per l'ordine (lib/fuzzy)
export function matches(text: string | undefined, q: string) {
  return fuzzyMatches(text, q)
}

/** Cerca tra le carte che possiedi, nei tuoi set personalizzati e nei pezzi unici */
export async function searchLocal(q: string) {
  const pq = parseQuery(q)
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const ownedCards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
  const setsAll = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  const cardScore = (c: CardRec) => {
    const set = setsAll.get(c.setKey)
    // anche il nome o la sigla del set aiutano ("charizard 151", "pikachu svp")
    return Math.max(scoreText(pq, c.name, c.num, set?.official), scoreText(pq, `${c.name} ${set?.name ?? ''} ${set?.code ?? ''}`, c.num, set?.official) * 0.9)
  }
  const byScore = <T,>(xs: { x: T; s: number }[]) => xs.filter((r) => r.s > 0).sort((a, b) => b.s - a.s).map((r) => r.x)
  const mine = byScore(ownedCards.map((c) => ({ x: c, s: cardScore(c) })))
  const mineKeys = new Set(mine.map((c) => c.key))
  const customAll = await db.cards.filter((c) => c.game === 'custom' && !mineKeys.has(c.key)).toArray()
  const custom = byScore(customAll.map((c) => ({ x: c, s: cardScore(c) }))).slice(0, 60)
  const uniques = byScore((await db.uniques.toArray()).map((u: UniqueRec) => ({ x: u, s: Math.max(...[u.title, u.artist, u.baseCard, u.franchise, u.notes].map((t) => scoreText(pq, t))) })))
  const movies = byScore((await db.movies.toArray()).map((m) => ({ x: m, s: Math.max(...[m.title, m.director, m.ean, m.notes].map((t) => scoreText(pq, t))) })))
  const setNames = new Map([...mine, ...custom].map((c) => [c.setKey, setsAll.get(c.setKey)?.name ?? '']))
  return { mine, custom, uniques, movies, setNames }
}

export async function searchPokemon(q: string): Promise<SearchHit[]> {
  await ensureSetList('pokemon')
  const pq = parseQuery(q)
  const sets = new Map((await db.sets.where('game').equals('pokemon').toArray()).map((s) => [s.id, s]))
  type TCard = { id: string; localId: string; name: string; image?: string }
  const one = async (lang: 'it' | 'en', name: string): Promise<TCard[]> => {
    const res = await fetch(`https://api.tcgdex.net/v2/${lang}/cards?name=${encodeURIComponent(name)}`)
    if (!res.ok) throw new Error('TCGdex non risponde')
    return res.json()
  }
  // catalogo italiano, più le carte che esistono solo in quello inglese (set mai usciti in italiano o incompleti)
  const ask = async (name: string): Promise<TCard[]> => {
    const [it, en] = await Promise.all([one('it', name), one('en', name).catch(() => [] as TCard[])])
    const seen = new Set(it.map((c) => c.id))
    return [...it, ...en.filter((c) => !seen.has(c.id))]
  }
  const name = pq.words.join(' ')
  if (!name) return []
  // carte giapponesi: dal nostro indice dei nomi (stesse regole di somiglianza)
  const jpHits = jpFindIndex()
    .then((ix) => {
      if (!ix) return []
      const nameScore = ix.n.map((n) => (scoreText(pq, n) > 0 ? 1 : 0))
      const out = []
      for (const [gid, pid, ni, num] of ix.c) {
        if (!nameScore[ni]) continue
        const set = sets.get(`jp-${gid}`)
        const score = scoreText(pq, ix.n[ni], num, set?.official)
        if (score <= 0) continue
        out.push({
          key: `pokemon:jp-${gid}-${pid}`,
          setKey: `pokemon:jp-${gid}`,
          game: 'pokemon' as const,
          name: ix.n[ni],
          num,
          img: jpImg(pid),
          imgAlt: jpImg(pid, true),
          setName: `${set?.name ?? 'Set giapponese'} · Giappone`,
          // a parità di somiglianza prima le occidentali, poi le giapponesi dalla più recente
          order: (set?.order ?? 0) - 100000,
          score,
          pocket: false,
        })
      }
      return out
    })
    .catch(() => [])
  let list = await ask(name).catch(async (e) => {
    // TCGdex non risponde: restano le giapponesi, se ci sono
    if ((await jpHits).length) return []
    throw e
  })
  // niente risultati? forse c'è un errore di battitura: chiediamo l'inizio della parola più lunga e scegliamo noi
  if (!list.length) {
    const longest = [...pq.words].sort((a, b) => b.length - a.length)[0]
    if (longest.length >= 5) list = await ask(longest.slice(0, 4))
  }
  const western = list
    .map((c) => {
      const setId = c.id.slice(0, c.id.length - c.localId.length - 1)
      const set = sets.get(setId)
      return {
        key: `pokemon:${c.id}`,
        setKey: `pokemon:${setId}`,
        game: 'pokemon' as const,
        name: c.name,
        num: c.localId,
        img: c.image ? `${c.image}/low.webp` : undefined,
        imgAlt: set?.serieId ? `https://assets.tcgdex.net/en/${set.serieId}/${setId}/${c.localId}/low.webp` : undefined,
        setName: set?.name ?? setId,
        order: set?.order ?? -1,
        score: scoreText(pq, c.name, c.localId, set?.official),
        pocket: isPocketSetId(setId),
      }
    })
    // niente carte di Pokémon TCG Pocket (solo digitale)
    .filter((h) => h.score > 0 && !h.pocket)
  return [...western, ...(await jpHits)]
    // prima i più somiglianti, poi i set più recenti
    .sort((a, b) => b.score - a.score || b.order - a.order)
    .slice(0, 200)
}

export async function searchMagic(q: string): Promise<SearchHit[]> {
  await ensureSetList('magic')
  // "nome 123" → numero di collezione (sintassi di Scryfall)
  const pq = parseQuery(q)
  const sq = [pq.words.join(' '), ...pq.nums.filter((n) => /^\d+$/.test(n)).map((n) => `cn:${n.replace(/^0+(?=\d)/, '')}`)].filter(Boolean).join(' ')
  if (!sq) return []
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(sq)}&unique=prints&order=released`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (res.status === 404) return [] // nessun risultato
  if (!res.ok) throw new Error('Scryfall non risponde')
  const data: {
    data: {
      id: string
      name: string
      printed_name?: string
      set: string
      set_name: string
      collector_number: string
      image_uris?: { small: string }
      card_faces?: { image_uris?: { small: string } }[]
      digital?: boolean
    }[]
  } = await res.json()
  return data.data
    .filter((c) => !c.digital)
    .map((c) => ({
      key: `magic:${c.id}`,
      setKey: `magic:${c.set}`,
      game: 'magic' as const,
      name: c.printed_name ?? c.name,
      num: c.collector_number,
      img: (c.image_uris ?? c.card_faces?.[0]?.image_uris)?.small,
      setName: c.set_name,
    }))
}

/** Prima di aprire un risultato online scarichiamo il suo set (poi resta offline) */
export async function prepareHit(hit: SearchHit) {
  await loadSetCards(hit.setKey)
  return !!(await db.cards.get(hit.key))
}

export async function ownedMap(): Promise<Map<string, OwnedRec>> {
  return new Map((await db.owned.toArray()).map((o) => [o.cardKey, o]))
}

/** Ricerca con i filtri capiti dal testo (prezzo, reverse, le mie, mi mancano, doppie): carte tue e carte dei set
 *  già sul telefono, che hanno il prezzo. Il nome può mancare ("doppie sotto 1"): allora guarda tutte le tue. */
export async function searchSmart(name: string, parts: SmartPart[], max = 120) {
  const pq = parseQuery(name)
  const hasName = pq.raw.length >= 2
  const owned = new Map((await db.owned.toArray()).map((o) => [o.cardKey, o]))
  const sets = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  const variant = (parts.find((p) => p.f.kind === 'variant')?.f as { v: Variant } | undefined)?.v
  const ok = (c: CardRec) => passes(parts, c, owned.get(c.key), (v) => priceFor(c, v as Variant))
  const onlyMine = parts.some((p) => p.f.kind === 'mine' || p.f.kind === 'dupes')
  const scored: { c: CardRec; s: number }[] = []
  const look = (c: CardRec) => {
    if (c.game === 'custom' && !owned.get(c.key)?.total) return
    const set = sets.get(c.setKey)
    const s = hasName ? Math.max(scoreText(pq, c.name, c.num, set?.official), scoreText(pq, `${c.name} ${set?.name ?? ''} ${set?.code ?? ''}`, c.num, set?.official) * 0.9) : 1
    if (s > 0 && ok(c)) scored.push({ c, s })
  }
  if (!hasName || onlyMine) {
    const mineCards = (await db.cards.bulkGet([...owned.values()].filter((o) => o.total > 0).map((o) => o.cardKey))).filter(Boolean) as CardRec[]
    mineCards.forEach(look)
  } else await db.cards.each(look)
  // prima il nome, poi il prezzo (dal più alto se cerchi "sopra", dal più basso se cerchi "sotto")
  const desc = parts.some((p) => p.f.kind === 'min')
  const price = (c: CardRec) => priceFor(c, variant ?? 'normal') ?? 0
  scored.sort((a, b) => b.s - a.s || (desc ? price(b.c) - price(a.c) : price(a.c) - price(b.c)))
  const list = scored.map((r) => r.c)
  const mine = list.filter((c) => (owned.get(c.key)?.total ?? 0) > 0).slice(0, max)
  const others = onlyMine ? [] : list.filter((c) => !((owned.get(c.key)?.total ?? 0) > 0)).slice(0, max)
  const setNames = new Map([...mine, ...others].map((c) => [c.setKey, sets.get(c.setKey)?.name ?? '']))
  return { mine, others, setNames, variant }
}

/** Nomi delle carte sul telefono, con quante ne hai: per suggerire come finire la parola */
let statsCache: { at: number; list: NameStat[] } | undefined
export async function nameStats(): Promise<NameStat[]> {
  if (statsCache && Date.now() - statsCache.at < 60_000) return statsCache.list
  const owned = new Map((await db.owned.toArray()).map((o) => [o.cardKey, o.total]))
  const m = new Map<string, NameStat>()
  await db.cards.each((c) => {
    const k = c.name.toLowerCase()
    const s = m.get(k) ?? { name: c.name, n: 0, mine: 0 }
    s.n++
    if ((owned.get(c.key) ?? 0) > 0) s.mine++
    m.set(k, s)
  })
  statsCache = { at: Date.now(), list: [...m.values()] }
  return statsCache.list
}

/** Illustratori già scaricati dalla pagina Illustratori (se non ci sei mai stato, la lista è vuota) */
export function knownArtists(): string[] {
  try {
    return (JSON.parse(localStorage.getItem('tcgdex-illustrators') ?? 'null') as { list: string[] } | null)?.list ?? []
  } catch {
    return []
  }
}

/** Senza rete: cerca in tutte le carte dei set già scaricati sul telefono (non solo in quelle che hai) */
export async function searchCatalogLocal(q: string, max = 40): Promise<SearchHit[]> {
  const pq = parseQuery(q)
  const sets = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  const out: (SearchHit & { score: number })[] = []
  await db.cards.each((c) => {
    if (c.game === 'custom') return
    const set = sets.get(c.setKey)
    const score = scoreText(pq, c.name, c.num, set?.official)
    if (score > 0) out.push({ key: c.key, setKey: c.setKey, game: c.game, name: c.name, num: c.num, img: c.img, imgAlt: c.imgAlt, setName: set?.name, score })
  })
  return out.sort((a, b) => b.score - a.score).slice(0, max)
}
