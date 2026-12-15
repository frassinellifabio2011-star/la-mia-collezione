// Confronto tra una lista di mazzo e le tue carte (lo usano anche le prove automatiche)
import { langPrice } from './langPriceCore.ts'
import { mainLang } from './value.ts'

export interface PkCard {
  k: 'p' | 't' | 'e' // Pokémon, Allenatore, Energia
  c: number
  n: string // nome inglese
  s: string // sigla e numero stampati ("MEG 77")
  id: string | null // carta TCGdex della lista
  ids: string[] // tutte le stampe con lo stesso nome (valgono uguale)
  eur: number
  img: string | null
  b?: 1 // energia base: la diamo per scontata
}
export interface PkDeck {
  id: string
  name: string
  share: number
  trend: 'su' | 'giu' | 'stabile'
  from: { tour: string; placing: number | null; players: number; date: string }
  cards: PkCard[]
}
export interface PkData {
  v: 1
  at: string
  lists: number
  tournaments: number
  decks: PkDeck[]
}
export interface MgData {
  v: 1
  at: string
  cards: [oracleId: string, name: string, eur: number, scryfallId: string, setCode?: string][]
  decks: { code: string; file: string; name: string; date: string; commander: string | null; img: string | null; cards: [card: number, count: number, basic: number][] }[]
}

export interface Row {
  kind: 'p' | 't' | 'e' | 'm'
  count: number
  name: string
  code: string
  have: number // copie che hai (al massimo quelle che servono)
  missing: number
  eur: number // prezzo di una copia
  img: string | null
  id: string | null
  basic: boolean
}
export interface Match {
  rows: Row[]
  total: number
  have: number
  missing: number
  cost: number
}

/** Confronta una lista Pokémon con le tue carte: le ristampe valgono uguale, ogni copia si usa una volta sola */
export function matchPokemon(deck: PkDeck, mine: Map<string, number>): Match {
  const left = new Map(mine)
  const rows: Row[] = deck.cards.map((c) => {
    let have = 0
    if (c.b) have = c.c
    else
      for (const id of c.ids) {
        const n = Math.min(left.get(id) ?? 0, c.c - have)
        if (n > 0) {
          have += n
          left.set(id, (left.get(id) ?? 0) - n)
        }
        if (have >= c.c) break
      }
    return { kind: c.k, count: c.c, name: c.n, code: c.s, have, missing: c.c - have, eur: langPrice(c.eur, mainLang()), img: c.img ? `${c.img}/low.webp` : null, id: c.id, basic: !!c.b }
  })
  return summary(rows)
}

export function matchMagic(data: MgData, deck: MgData['decks'][number], mine: Map<string, number>): Match {
  const rows: Row[] = deck.cards.map(([i, count, basic]) => {
    const [oid, name, eur, sid] = data.cards[i]
    const have = basic ? count : Math.min(count, mine.get(oid) ?? 0)
    return { kind: 'm', count, name, code: data.cards[i][4] ? `magic:${data.cards[i][4]}|${sid}` : '', have, missing: count - have, eur, img: scry(sid), id: oid, basic: !!basic }
  })
  return summary(rows)
}

function summary(rows: Row[]): Match {
  // terre e energie base non contano: le hanno tutti, gonfierebbero la percentuale
  const total = rows.reduce((a, r) => a + (r.basic ? 0 : r.count), 0)
  const have = rows.reduce((a, r) => a + (r.basic ? 0 : r.have), 0)
  const cost = rows.reduce((a, r) => a + r.missing * r.eur, 0)
  return { rows, total, have, missing: total - have, cost: Math.round(cost * 100) / 100 }
}

export const scry = (id: string | null, size: 'small' | 'normal' = 'small') => (id ? `https://cards.scryfall.io/${size}/front/${id[0]}/${id[1]}/${id}.jpg` : null)

/** Lista nel formato di Pokémon TCG Live / Limitless */
export function exportPokemon(deck: PkDeck) {
  const part = (k: PkCard['k'], title: string) => {
    const xs = deck.cards.filter((c) => c.k === k)
    return `${title}: ${xs.reduce((a, c) => a + c.c, 0)}\n${xs.map((c) => `${c.c} ${c.n} ${c.s}`).join('\n')}`
  }
  return [part('p', 'Pokémon'), part('t', 'Trainer'), part('e', 'Energy')].join('\n\n')
}

export function exportMagic(data: MgData, deck: MgData['decks'][number]) {
  return deck.cards.map(([i, n]) => `${n} ${data.cards[i][1]}`).join('\n')
}
