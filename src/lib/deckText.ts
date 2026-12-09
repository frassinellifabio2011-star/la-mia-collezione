// Regole, esportazione e lettura delle liste dei mazzi (senza import: lo usano anche le prove automatiche)
import type { PkCard } from './deckMatch'

export interface MyCard extends PkCard {
  reg?: string // segno di regolamento (G, H, I…)
  std?: boolean // valida in Standard (TCGdex)
  exp?: boolean // valida in Expanded
  base?: boolean // Pokémon Base
}
export interface MyDeck {
  id: string
  name: string
  format: 'standard' | 'expanded'
  built?: boolean // montato: le carte sono nella scatola del mazzo
  from?: string // mazzo dei tornei da cui è partito
  cards: MyCard[]
  at: number
}

// ---------- regole ----------

export const isBasicEnergy = (c: Pick<PkCard, 'k' | 'n' | 'b'>) => !!c.b || (c.k === 'e' && /^(basic\s+)?(\{[A-Z]\}|grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)\s+energy$/i.test(c.n.trim()))
export const deckCount = (d: Pick<MyDeck, 'cards'>) => d.cards.reduce((a, c) => a + c.c, 0)

export interface Rule {
  ok: boolean
  text: string
}
export function deckRules(d: MyDeck): Rule[] {
  const n = deckCount(d)
  const byName = new Map<string, number>()
  for (const c of d.cards) if (!isBasicEnergy(c)) byName.set(c.n, (byName.get(c.n) ?? 0) + c.c)
  const over = [...byName].filter(([, k]) => k > 4).map(([name]) => name)
  const known = d.cards.filter((c) => c.k === 'p' && c.base !== undefined)
  const hasBase = d.cards.some((c) => c.k === 'p' && c.base)
  const field = d.format === 'standard' ? 'std' : 'exp'
  const bad = d.cards.filter((c) => !isBasicEnergy(c) && c[field] === false).map((c) => c.n)
  const rules: Rule[] = [
    n === 60 ? { ok: true, text: 'Esattamente 60 carte' } : { ok: false, text: n < 60 ? `Ne mancano ${60 - n} per arrivare a 60` : `Ce ne sono ${n - 60} di troppo` },
    over.length ? { ok: false, text: `Più di 4 copie: ${over.join(', ')}` } : { ok: true, text: 'Al massimo 4 copie con lo stesso nome' },
  ]
  if (known.length || !d.cards.some((c) => c.k === 'p')) rules.push(hasBase ? { ok: true, text: 'C’è almeno un Pokémon Base' } : { ok: false, text: 'Serve almeno un Pokémon Base' })
  rules.push(bad.length ? { ok: false, text: `Non valide in ${d.format === 'standard' ? 'Standard' : 'Expanded'}: ${[...new Set(bad)].join(', ')}` } : { ok: true, text: `Tutte valide in ${d.format === 'standard' ? 'Standard' : 'Expanded'} oggi` })
  return rules
}
export const deckValid = (d: MyDeck) => deckRules(d).every((r) => r.ok)

// ---------- esportazione ----------

const ORDER: PkCard['k'][] = ['p', 't', 'e']
const TITLE = { p: 'Pokémon', t: 'Trainer', e: 'Energy' }

/** Lista nel formato di Pokémon TCG Live (lo stesso di Limitless) */
export function exportLive(d: Pick<MyDeck, 'cards'>) {
  const parts = ORDER.map((k) => {
    const xs = d.cards.filter((c) => c.k === k && c.c > 0)
    return `${TITLE[k]}: ${xs.reduce((a, c) => a + c.c, 0)}\n${xs.map((c) => `${c.c} ${c.n}${c.s ? ` ${c.s}` : ''}`).join('\n')}`
  })
  return `${parts.join('\n\n')}\n\nTotal Cards: ${deckCount(d)}`
}

/** Legge una lista incollata (TCG Live, Limitless, PokemonCard.io…) */
export interface ParsedLine {
  k: PkCard['k']
  c: number
  n: string
  code?: string
  num?: string
}
export function parseList(text: string): ParsedLine[] {
  const out: ParsedLine[] = []
  let k: PkCard['k'] = 'p'
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[*•\-\s]+/, '').trim()
    if (!line) continue
    const head = /^(pok[eé]mon|trainers?|allenatori|energy|energies|energie)\b\s*(\(\d+\))?:?\s*\d*\s*$/i.exec(line)
    if (head) {
      const w = head[1].toLowerCase()
      k = w.startsWith('pok') ? 'p' : w.startsWith('tr') || w.startsWith('all') ? 't' : 'e'
      continue
    }
    if (/^total cards/i.test(line)) continue
    const m = /^(\d{1,2})x?\s+(.+)$/i.exec(line)
    if (!m) continue
    const rest = m[2].trim()
    const sn = /^(.+?)\s+([A-Z][A-Z0-9-]{1,5})\s+([A-Z]{0,4}\d+[a-z]?)$/.exec(rest)
    const n = (sn ? sn[1] : rest).trim()
    const kind = /\benergy\b/i.test(n) && k !== 't' ? 'e' : k
    out.push({ k: kind, c: +m[1], n, code: sn?.[2], num: sn?.[3] })
  }
  return out
}


/** Stagione Play! Pokémon in corso: da settembre conta l'anno dopo */
export function season(now = new Date()) {
  return now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear()
}
/** Categoria dalla data di nascita (Junior, Senior o Masters), con le fasce della stagione */
export function division(dob: string, now = new Date()): 'Junior' | 'Senior' | 'Masters' | undefined {
  const y = +(/(\d{4})\s*$/.exec(dob)?.[1] ?? NaN)
  if (!y) return undefined
  const s = season(now)
  if (y >= s - 12) return 'Junior'
  if (y >= s - 16) return 'Senior'
  return 'Masters'
}
