// Checklist da file (CSV o Excel): numero, nome, rarità e — se c'è — se la carta ce l'hai.
// Es. il foglio "Ce l'ho? | Nome Carta | Numero Carta | Rarità".
import { db, type CardRec } from '../db'
import { changeQty, updateCardByUser } from './catalog'
import { readTable } from './importer'

export interface ChecklistEntry {
  num: string
  name: string
  rarity?: string
  qty?: number // copie possedute, se il file lo dice
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const normNum = (n: string) => n.trim().toUpperCase().replace(/\s+/g, ' ').replace(/(^|\D)0+(\d)/g, '$1$2')

const COLS = {
  num: /^(n|nr|num|numero|numero carta|number|no|card number|#|codice)$/,
  name: /^(nome|nome carta|name|card name|carta|personaggio|titolo)$/,
  rarity: /^(rarita|rarity|rarita carta|tipo|versione)$/,
  owned: /(ce l ho|possedut|owned|have|ho$|quantita|copie|qty|qta|collezione)/,
}

/** Valore "ce l'ho": VERO/TRUE/sì/x → 1, un numero → quel numero, altrimenti 0 */
function ownedValue(v: string) {
  const t = norm(v)
  if (/^\d+$/.test(t)) return Number(t)
  return /^(true|vero|si|yes|x|ok|y|s)$/.test(t) ? 1 : 0
}

export function parseChecklistTable(rows: string[][]): { entries: ChecklistEntry[]; hasOwned: boolean } {
  const head = (rows[0] ?? []).map(norm)
  const find = (re: RegExp) => head.findIndex((h) => re.test(h))
  let iNum = find(COLS.num),
    iName = find(COLS.name)
  const iRar = find(COLS.rarity),
    iOwn = find(COLS.owned)
  const hasHeader = iNum >= 0 || iName >= 0
  const data = hasHeader ? rows.slice(1) : rows
  // senza intestazione: numero nella prima colonna, nome nella seconda
  if (!hasHeader) {
    iNum = 0
    iName = 1
  }
  const seen = new Map<string, number>()
  const entries: ChecklistEntry[] = []
  for (const r of data) {
    const name = (r[iName] ?? '').trim()
    let num = (r[iNum] ?? '').trim()
    if (!name && !num) continue
    if (!num) num = String(entries.length + 1)
    const rarity = iRar >= 0 ? r[iRar]?.trim() || undefined : undefined
    // stesso numero due volte (es. 161 normale e 161 "numerata"): distinguiamo con la rarità
    const k = normNum(num)
    const n = seen.get(k) ?? 0
    seen.set(k, n + 1)
    if (n > 0) num = `${num} ${rarity ?? String.fromCharCode(97 + n)}`
    entries.push({ num, name: name || `Carta ${num}`, rarity, qty: iOwn >= 0 ? ownedValue(r[iOwn] ?? '') : undefined })
  }
  return { entries, hasOwned: iOwn >= 0 }
}

export async function readChecklistFile(file: File) {
  const parsed = parseChecklistTable(await readTable(file))
  if (!parsed.entries.length) throw new Error('Non trovo carte nel file')
  return parsed
}

/**
 * Aggiorna un set personalizzato con la checklist: nomi e rarità delle carte che ci sono già
 * (abbinate per numero), aggiunge quelle nuove, riordina come nel file e — se richiesto —
 * imposta le copie possedute.
 */
export async function applyChecklist(setKey: string, entries: ChecklistEntry[], opts: { owned: boolean }) {
  const cards = await db.cards.where('setKey').equals(setKey).toArray()
  const byNum = new Map(cards.map((c) => [normNum(c.num), c]))
  const now = Date.now()
  let added = 0,
    renamed = 0,
    qtyChanged = 0
  const order: string[] = []
  for (const e of entries) {
    let card = byNum.get(normNum(e.num))
    if (!card) {
      card = { key: `${setKey}-${Math.random().toString(36).slice(2, 10)}`, game: 'custom', setKey, apiId: '', num: e.num, idx: 0, name: e.name, rarity: e.rarity, userAt: now }
      await db.cards.add(card)
      byNum.set(normNum(e.num), card)
      added++
    } else if (card.name !== e.name || (e.rarity && card.rarity !== e.rarity)) {
      await updateCardByUser(card.key, { name: e.name, rarity: e.rarity ?? card.rarity })
      renamed++
    }
    order.push(card.key)
    if (opts.owned && e.qty != null) {
      const o = await db.owned.get(card.key)
      const delta = e.qty - (o?.total ?? 0)
      if (delta) {
        await changeQty(card as CardRec, 'normal', delta)
        qtyChanged++
      }
    }
  }
  // ordine del file; le carte che nel file non ci sono restano in fondo
  const rest = (await db.cards.where('setKey').equals(setKey).sortBy('idx')).filter((c) => !order.includes(c.key)).map((c) => c.key)
  await db.transaction('rw', db.cards, async () => {
    for (const [idx, key] of [...order, ...rest].entries()) await db.cards.update(key, { idx })
  })
  await db.sets.update(setKey, { total: order.length + rest.length, userAt: now })
  return { added, renamed, qtyChanged, extra: rest.length }
}
