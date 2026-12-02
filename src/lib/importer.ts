// Importazione della collezione da un file CSV o Excel (es. esportazione Cardmarket,
// UnaCollezione o un tuo foglio di calcolo).
import { db, type CardRec, type CopyLot, type Game, type OwnedRec, type SetRec, type Variant } from '../db'
import { ensureSetList, loadSetCards, newLotId, normNum } from './catalog'
import { fitVariant } from './value'
import { parseQuery, scoreText } from './fuzzy'

export type Field = 'ignore' | 'name' | 'number' | 'set' | 'qty' | 'lang' | 'cond' | 'foil' | 'reverse' | 'firstEd' | 'paid' | 'game'

export const FIELD_LABEL: Record<Field, string> = {
  ignore: '— ignora —',
  name: 'Nome carta',
  number: 'Numero',
  set: 'Set / espansione',
  qty: 'Quantità',
  lang: 'Lingua',
  cond: 'Condizioni',
  foil: 'Foil / holo',
  reverse: 'Reverse',
  firstEd: 'Prima edizione',
  paid: 'Prezzo pagato',
  game: 'Gioco',
}

// ---------- lettura del file ----------

/** CSV con virgolette, separatore indovinato (, ; tab) */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/, 1)[0]
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim())) rows.push(row)
  return rows.map((r) => r.map((c) => c.trim()))
}

export async function readTable(file: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser')
    const rows = await readSheet(file)
    return rows.map((r) => r.map((c) => (c == null ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c)).trim()))
  }
  if (/\.xls$/i.test(file.name)) throw new Error('I file .xls vecchi non sono supportati: salvalo come .xlsx o .csv')
  return parseCsv(await file.text())
}

// ---------- riconoscimento delle colonne ----------

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const HINTS: [Field, RegExp][] = [
  ['reverse', /reverse/],
  ['foil', /\b(foil|holo|isfoil|finish)\b/],
  ['firstEd', /(first ?ed|1st|prima ed|isfirsted)/],
  ['number', /^(n|nr|no|num|number|numero|collector number|card number|numero carta|cn|#)$/],
  ['set', /(expansion|espansione|^set|set name|set code|edition|edizione|serie|codice set)/],
  ['qty', /^(qty|q ta|quantity|quantita|count|copie|amount|pezzi)$/],
  ['lang', /(language|lingua|lang)/],
  ['cond', /(condition|condizion)/],
  ['paid', /(paid|pagato|purchase|acquisto|price|prezzo)/],
  ['game', /^(game|gioco)$/],
  ['name', /(name|nome|carta|card|titolo|localized name)/],
]

export function guessMapping(header: string[]): Field[] {
  const used = new Set<Field>()
  return header.map((h) => {
    const n = norm(h)
    const hit = HINTS.find(([f, re]) => !used.has(f) && re.test(n))
    if (!hit) return 'ignore'
    used.add(hit[0])
    return hit[0]
  })
}

// ---------- abbinamento al catalogo ----------

export interface ImportRow {
  line: number
  raw: string[]
  game: Game
  name?: string
  number?: string
  setText?: string
  qty: number
  lang?: string
  cond?: string
  foil: boolean
  reverse: boolean
  firstEd: boolean
  paid?: number
}

export interface Matched {
  row: ImportRow
  card: CardRec
  set: SetRec
}
export interface Unmatched {
  row: ImportRow
  reason: string
}

const truthy = (v?: string) => !!v && /^(1|true|yes|si|sì|x|y|foil|holo|reverse|vero)$/i.test(v.trim())
const toNum = (v?: string) => {
  if (!v) return undefined
  const n = Number(v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

const LANG_MAP: Record<string, string> = {
  italian: 'IT', italiano: 'IT', it: 'IT', english: 'EN', inglese: 'EN', en: 'EN', japanese: 'JP', giapponese: 'JP', jp: 'JP', ja: 'JP',
  german: 'DE', tedesco: 'DE', de: 'DE', french: 'FR', francese: 'FR', fr: 'FR', spanish: 'ES', spagnolo: 'ES', es: 'ES',
  portuguese: 'PT', portoghese: 'PT', pt: 'PT', korean: 'KO', coreano: 'KO', ko: 'KO', chinese: 'ZH', cinese: 'ZH', zh: 'ZH',
}
const COND_MAP: Record<string, string> = {
  mint: 'MT', mt: 'MT', m: 'MT', 'near mint': 'NM', nm: 'NM', excellent: 'EX', ex: 'EX', good: 'GD', gd: 'GD',
  'light played': 'LP', lp: 'LP', played: 'PL', pl: 'PL', poor: 'PO', po: 'PO',
}

export function toRows(table: string[][], mapping: Field[], defaultGame: Game, hasHeader: boolean): ImportRow[] {
  const body = hasHeader ? table.slice(1) : table
  const col = (r: string[], f: Field) => {
    const i = mapping.indexOf(f)
    return i >= 0 ? r[i] : undefined
  }
  return body.map((r, i) => {
    const g = norm(col(r, 'game') ?? '')
    const game: Game = /magic|mtg/.test(g) ? 'magic' : /pokemon|pkm/.test(g) ? 'pokemon' : defaultGame
    const lang = col(r, 'lang')
    const cond = col(r, 'cond')
    const finish = norm(col(r, 'foil') ?? '')
    return {
      line: i + (hasHeader ? 2 : 1),
      raw: r,
      game,
      name: col(r, 'name') || undefined,
      number: col(r, 'number')?.split('/')[0].trim() || undefined, // "025/198" → "025"
      setText: col(r, 'set') || undefined,
      qty: Math.max(1, Math.round(toNum(col(r, 'qty')) ?? 1)),
      lang: lang ? LANG_MAP[norm(lang)] ?? lang.toUpperCase().slice(0, 3) : undefined,
      cond: cond ? COND_MAP[norm(cond)] ?? undefined : undefined,
      foil: truthy(col(r, 'foil')) || /foil|holo/.test(finish),
      reverse: truthy(col(r, 'reverse')) || /reverse/.test(finish),
      firstEd: truthy(col(r, 'firstEd')),
      paid: toNum(col(r, 'paid')),
    }
  })
}

/** Nomi dei set Pokémon in inglese (Cardmarket li esporta così) */
async function englishPokemonNames(): Promise<Map<string, string>> {
  try {
    const res = await fetch('https://api.tcgdex.net/v2/en/sets')
    const list: { id: string; name: string }[] = await res.json()
    return new Map(list.map((s) => [norm(s.name), s.id]))
  } catch {
    return new Map()
  }
}

export async function matchRows(rows: ImportRow[], onProgress?: (msg: string) => void) {
  const games = [...new Set(rows.map((r) => r.game))].filter((g) => g !== 'custom') as ('pokemon' | 'magic')[]
  onProgress?.('Scarico l’elenco dei set…')
  for (const g of games) await ensureSetList(g)
  const sets = await db.sets.toArray()
  const en = games.includes('pokemon') ? await englishPokemonNames() : new Map<string, string>()

  // indice dei set: nome italiano, nome inglese, sigla, id
  const index = new Map<string, SetRec>()
  for (const s of sets) {
    const add = (k?: string) => k && !index.has(`${s.game}|${norm(k)}`) && index.set(`${s.game}|${norm(k)}`, s)
    add(s.name)
    add(s.code)
    add(s.id)
  }
  for (const [name, id] of en) {
    const s = sets.find((x) => x.game === 'pokemon' && x.id === id)
    if (s && !index.has(`pokemon|${name}`)) index.set(`pokemon|${name}`, s)
  }

  // set scritto in modo diverso o con un errore: il più somigliante, solo se nettamente migliore degli altri
  const fuzzyCache = new Map<string, SetRec | undefined>()
  function fuzzySet(game: Game, text: string) {
    const k = `${game}|${text}`
    if (fuzzyCache.has(k)) return fuzzyCache.get(k)
    const q = parseQuery(text.replace(/\b(pokemon|pokémon|tcg|magic|set|espansione|expansion)\b/gi, ' '))
    const ranked = sets
      .filter((x) => x.game === game)
      .map((x) => ({ x, sc: Math.max(scoreText(q, x.name), x.code ? scoreText(q, x.code) : 0, scoreText(q, `${x.serieName ?? ''} ${x.name}`) * 0.95) }))
      .filter((r) => r.sc >= 0.55)
      .sort((a, b) => b.sc - a.sc)
    const best = ranked[0] && (!ranked[1] || ranked[0].sc - ranked[1].sc >= 0.1) ? ranked[0].x : undefined
    fuzzyCache.set(k, best)
    return best
  }

  const matched: Matched[] = []
  const unmatched: Unmatched[] = []
  const bySet = new Map<string, ImportRow[]>()
  for (const r of rows) {
    if (r.game === 'custom') {
      unmatched.push({ row: r, reason: 'Gioco non riconosciuto' })
      continue
    }
    if (!r.setText) {
      unmatched.push({ row: r, reason: 'Manca il set' })
      continue
    }
    const set = index.get(`${r.game}|${norm(r.setText)}`) ?? fuzzySet(r.game, r.setText)
    if (!set) {
      unmatched.push({ row: r, reason: `Set "${r.setText}" non trovato` })
      continue
    }
    if (!bySet.has(set.key)) bySet.set(set.key, [])
    bySet.get(set.key)!.push(r)
  }

  let n = 0
  for (const [setKey, list] of bySet) {
    const set = sets.find((s) => s.key === setKey)!
    onProgress?.(`Scarico le carte dei set… ${++n}/${bySet.size}`)
    try {
      await loadSetCards(setKey)
    } catch {
      list.forEach((r) => unmatched.push({ row: r, reason: 'Set non scaricabile (sei offline?)' }))
      continue
    }
    const cards = await db.cards.where('setKey').equals(setKey).toArray()
    const byNum = new Map(cards.map((c) => [normNum(c.num), c]))
    const byName = new Map<string, CardRec[]>()
    for (const c of cards) {
      const k = norm(c.name)
      byName.set(k, [...(byName.get(k) ?? []), c])
    }
    // nome con un errore: la carta più somigliante, solo se una sola è la migliore
    const fuzzyName = (name: string) => {
      const q = parseQuery(name)
      const ranked = cards.map((c) => ({ c, sc: scoreText(q, c.name) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc)
      if (!ranked.length) return undefined
      const top = ranked.filter((x) => x.sc === ranked[0].sc)
      return top.length === 1 ? top[0].c : top.map((x) => x.c)
    }
    for (const r of list) {
      let card = r.number ? byNum.get(normNum(r.number)) : undefined
      // numero sbagliato nel file: il nome dice un'altra carta, unica nel set → vince il nome
      if (card && r.name && scoreText(parseQuery(r.name), card.name) === 0) {
        const same = byName.get(norm(r.name))
        if (same?.length === 1) card = same[0]
      }
      if (!card && r.name) {
        const same = byName.get(norm(r.name))
        if (same?.length === 1) card = same[0]
        else if (same && same.length > 1) {
          unmatched.push({ row: r, reason: `Più carte "${r.name}" nel set: serve il numero` })
          continue
        } else {
          const f = fuzzyName(r.name)
          if (Array.isArray(f)) {
            unmatched.push({ row: r, reason: `Più carte simili a "${r.name}" nel set: serve il numero` })
            continue
          }
          card = f
        }
      }
      if (card) matched.push({ row: r, card, set })
      else unmatched.push({ row: r, reason: r.number ? `Numero ${r.number} non trovato in ${set.name}` : `"${r.name ?? '?'}" non trovata in ${set.name}` })
    }
  }
  return { matched, unmatched }
}

// ---------- scrittura ----------

function variantOf(m: Matched): Variant {
  const v: Variant = m.row.reverse && m.card.game === 'pokemon' ? 'reverse' : m.row.foil ? (m.card.game === 'magic' ? 'foil' : 'holo') : 'normal'
  return fitVariant(m.card, v) // niente versioni che non esistono
}

/** Aggiunge le carte alla collezione. Restituisce lo stato precedente, per poter annullare. */
export async function applyImport(matched: Matched[]) {
  const keys = [...new Set(matched.map((m) => m.card.key))]
  const before = await db.owned.bulkGet(keys)
  const map = new Map<string, OwnedRec>()
  keys.forEach((k, i) => before[i] && map.set(k, structuredClone(before[i]!)))
  const now = Date.now()
  for (const m of matched) {
    const o = map.get(m.card.key) ?? { cardKey: m.card.key, setKey: m.card.setKey, game: m.card.game, qty: {}, total: 0, updatedAt: now }
    const v = variantOf(m)
    o.qty[v] = (o.qty[v] ?? 0) + m.row.qty
    o.total = Object.values(o.qty).reduce((a, b) => a + (b ?? 0), 0) + Object.values(o.prints ?? {}).reduce((a, b) => a + (b ?? 0), 0)
    if (m.row.paid != null) o.paid = Math.round(((o.paid ?? 0) + m.row.paid * m.row.qty) * 100) / 100
    if (m.row.lang || m.row.cond || m.row.firstEd) {
      const lot: CopyLot = { id: newLotId(), variant: v, n: m.row.qty, lang: m.row.lang, cond: m.row.cond, firstEd: m.row.firstEd || undefined }
      o.lots = [...(o.lots ?? []), lot]
    }
    o.updatedAt = now
    map.set(m.card.key, o)
  }
  await db.owned.bulkPut([...map.values()])
  return { keys, before }
}

export async function undoImport(saved: { keys: string[]; before: (OwnedRec | undefined)[] }) {
  const now = Date.now()
  await db.transaction('rw', db.owned, async () => {
    for (let i = 0; i < saved.keys.length; i++) {
      const b = saved.before[i]
      if (b) await db.owned.put({ ...b, updatedAt: now })
      else {
        const cur = await db.owned.get(saved.keys[i])
        // a zero copie (non cancellato) così anche l'altro dispositivo lo sa
        if (cur) await db.owned.put({ ...cur, qty: {}, total: 0, lots: undefined, updatedAt: now })
      }
    }
  })
}
