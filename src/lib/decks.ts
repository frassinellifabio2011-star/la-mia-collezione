// Mazzi da costruire: liste vere dai tornei Pokémon (Limitless) e mazzi Commander ufficiali (MTGJSON),
// preparate da GitHub ogni mattina nel ramo "dati". Qui le confrontiamo con le carte che hai: tutto sul telefono.
import { useEffect, useState } from 'react'
import { db, getMeta, setMeta } from '../db'
import type { MgData, PkData } from './deckMatch'
export * from './deckMatch'

const BASE = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/mazzi'
const FRESH = 12 * 3600 * 1000

const mem: { p?: PkData; m?: MgData } = {}
const loading: Partial<Record<'p' | 'm', Promise<void>>> = {}
const listeners = new Set<() => void>()

function load(kind: 'p' | 'm') {
  loading[kind] ??= (async () => {
    const key = kind === 'p' ? 'decks-pokemon' : 'decks-magic'
    const saved = await getMeta<{ at: number; d: PkData & MgData }>(key)
    if (saved?.d) mem[kind] = saved.d
    listeners.forEach((l) => l())
    if (navigator.onLine && (!saved || Date.now() - saved.at > FRESH)) {
      try {
        const r = await fetch(`${BASE}/${kind === 'p' ? 'pokemon' : 'magic'}.json`, { cache: 'no-cache' })
        if (r.ok) {
          const d = await r.json()
          if (d?.v === 1) {
            mem[kind] = d
            await setMeta(key, { at: Date.now(), d })
          }
        }
      } catch {
        /* offline */
      }
    }
    listeners.forEach((l) => l())
  })()
  return loading[kind]
}

export function useDeckData(kind: 'p' | 'm') {
  const [, setV] = useState(0)
  useEffect(() => {
    const l = () => setV((v) => v + 1)
    listeners.add(l)
    load(kind)
    return () => {
      listeners.delete(l)
    }
  }, [kind])
  return kind === 'p' ? mem.p : mem.m
}

/** In quanti mazzi da torneo compare una carta (per i motivi dell'Oracolo); undefined se i mazzi non sono caricati */
let shareIdx: Map<string, number> | undefined
export function deckShareOf(apiId: string) {
  const d = mem.p
  if (!d) {
    load('p')
    return undefined
  }
  if (!shareIdx) {
    shareIdx = new Map()
    for (const k of d.decks) for (const c of k.cards) for (const id of c.ids) shareIdx.set(id, Math.max(shareIdx.get(id) ?? 0, 0) + k.share)
  }
  return Math.min(1, shareIdx.get(apiId) ?? 0)
}

// ---------- quello che hai ----------

/** Copie che hai per id TCGdex (Pokémon) */
export async function ownedPokemon() {
  const out = new Map<string, number>()
  const owned = await db.owned.where('game').equals('pokemon').toArray()
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  owned.forEach((o, i) => {
    const c = cards[i]
    if (c?.apiId && o.total > 0) out.set(c.apiId, (out.get(c.apiId) ?? 0) + o.total)
  })
  return out
}

/** Copie che hai per carta Magic (oracle id, uguale per tutte le stampe). Gli oracle id si chiedono a Scryfall una volta sola */
export async function ownedMagic() {
  const owned = await db.owned.where('game').equals('magic').toArray()
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const known = (await getMeta<Record<string, string>>('oracle-ids')) ?? {}
  const need = [...new Set(cards.map((c) => c?.apiId).filter((id): id is string => !!id && !known[id]))]
  for (let i = 0; i < need.length && navigator.onLine; i += 75) {
    try {
      const r = await fetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ identifiers: need.slice(i, i + 75).map((id) => ({ id })) }),
      })
      const j = await r.json()
      for (const c of j.data ?? []) if (c.oracle_id) known[c.id] = c.oracle_id
    } catch {
      break
    }
  }
  if (need.length) await setMeta('oracle-ids', known)
  const out = new Map<string, number>()
  owned.forEach((o, i) => {
    const oid = cards[i]?.apiId ? known[cards[i]!.apiId] : undefined
    if (oid && o.total > 0) out.set(oid, (out.get(oid) ?? 0) + o.total)
  })
  return out
}
