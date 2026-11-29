// Checklist da file (CSV o Excel): numero, nome, rarità e — se c'è — se la carta ce l'hai.
// Es. il foglio "Ce l'ho? | Nome Carta | Numero Carta | Rarità".
import { db, type CardRec } from '../db'
import { changeQty, updateCardByUser } from './catalog'
import { readTable } from './importer'

export interface ChecklistEntry {
  num: string
  name: string
  rarity?: string
  artist?: string
  qty?: number // copie possedute, se il file lo dice
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const normNum = (n: string) => n.trim().toUpperCase().replace(/\s+/g, ' ').replace(/(^|\D)0+(\d)/g, '$1$2')

/**
 * Forma "canonica" di un numero: lettere e cifre indipendentemente dall'ordine, così
 * "TS01" = "1TS" e "PR3" = "PR3". Restituisce anche la sola iniziale ("L1" ≈ "1LS").
 */
function numKeys(n: string) {
  const m = n.trim().toUpperCase().match(/^([A-Z]*)\s*0*(\d+)\s*([A-Z]*)$/)
  if (!m) return { exact: normNum(n), loose: undefined }
  const letters = m[1] + m[3]
  return { exact: `${letters}|${m[2]}`, loose: `${letters[0] ?? ''}|${m[2]}` }
}

const COLS = {
  num: /^(n|nr|num|numero|numero carta|number|no|card number|#|codice)$/,
  name: /^(nome|nome carta|name|card name|carta|personaggio|titolo)$/,
  rarity: /^(rarita|rarity|rarita carta|tipo|versione)$/,
  artist: /^(artista|artist|illustratore|autore|disegnatore)$/,
  owned: /(ce l ho|possedut|owned|have|ho$|quantita|copie|qty|qta|collezione)/,
}

/** Valore "ce l'ho": VERO/TRUE/sì/x → 1, un numero → quel numero, altrimenti 0 */
function ownedValue(v: string) {
  const t = norm(v)
  if (/^\d+$/.test(t)) return Number(t)
  return /^(true|vero|si|yes|x|ok|y|s)$/.test(t) ? 1 : 0
}

/**
 * Legge la tabella. Gestisce anche fogli con più sezioni (ognuna con la sua riga di
 * intestazione, come "Num | Nome | Artista | POSSEDUTA") e righe di totale da saltare.
 */
export function parseChecklistTable(rows: string[][]): { entries: ChecklistEntry[]; hasOwned: boolean } {
  type Cols = { num: number; name: number; rarity: number; artist: number; owned: number }
  const headerOf = (r: string[]): Cols | undefined => {
    const h = r.map(norm)
    const find = (re: RegExp) => h.findIndex((x) => re.test(x))
    const c = { num: find(COLS.num), name: find(COLS.name), rarity: find(COLS.rarity), artist: find(COLS.artist), owned: find(COLS.owned) }
    return c.num >= 0 && c.name >= 0 ? c : undefined
  }
  let cols: Cols | undefined
  const anyHeader = rows.some((r) => headerOf(r))
  // senza intestazione: numero nella prima colonna, nome nella seconda
  if (!anyHeader) cols = { num: 0, name: 1, rarity: -1, artist: -1, owned: -1 }
  const seen = new Map<string, number>()
  const entries: ChecklistEntry[] = []
  let ownedCol = false
  for (const r of rows) {
    const h = anyHeader ? headerOf(r) : undefined
    if (h) {
      cols = h
      continue
    }
    if (!cols) continue
    const name = (r[cols.name] ?? '').replace(/\s+/g, ' ').trim()
    let num = (r[cols.num] ?? '').trim()
    // righe di sezione o di totale: senza un numero di carta valido
    if (!num || /^totale?$/i.test(num) || !/\d/.test(num) || num.length > 14) {
      if (!anyHeader && name && !num) num = String(entries.length + 1)
      else continue
    }
    if (!name) continue
    const rarity = cols.rarity >= 0 ? r[cols.rarity]?.trim() || undefined : undefined
    const artist = cols.artist >= 0 ? r[cols.artist]?.replace(/\s+/g, ' ').trim() || undefined : undefined
    // stesso numero due volte (es. 161 normale e 161 "numerata"): distinguiamo con la rarità
    const k = normNum(num)
    const n = seen.get(k) ?? 0
    seen.set(k, n + 1)
    if (n > 0) num = `${num} ${rarity ?? String.fromCharCode(97 + n)}`
    if (cols.owned >= 0) ownedCol = true
    entries.push({ num, name, rarity, artist, qty: cols.owned >= 0 ? ownedValue(r[cols.owned] ?? '') : undefined })
  }
  // un modello di mancolista vuoto (tutto FALSE) non dice cosa hai: non lo usiamo
  const hasOwned = ownedCol && entries.some((e) => e.qty)
  if (!hasOwned) for (const e of entries) delete e.qty
  return { entries, hasOwned }
}

export async function readChecklistFile(file: File) {
  const parsed = parseChecklistTable(await readTable(file))
  if (!parsed.entries.length) throw new Error(`Non trovo carte in "${file.name}"`)
  return parsed
}

/** Più file insieme (es. "MainSet" e "Special") */
export async function readChecklistFiles(files: File[]) {
  const all = await Promise.all(files.map(readChecklistFile))
  return { entries: all.flatMap((a) => a.entries), hasOwned: all.some((a) => a.hasOwned) }
}

/**
 * Aggiorna un set personalizzato con la checklist: nomi, rarità e artisti delle carte che ci
 * sono già (abbinate per numero, anche se scritto diversamente: "TS01" = "1TS", "L1" = "1LS"),
 * aggiunge quelle nuove e — se richiesto — imposta le copie possedute.
 * Se il set era vuoto le carte seguono l'ordine del file; altrimenti l'ordine resta il tuo
 * e le nuove vanno in fondo.
 */
export async function applyChecklist(setKey: string, entries: ChecklistEntry[], opts: { owned: boolean }) {
  const cards = await db.cards.where('setKey').equals(setKey).sortBy('idx')
  const wasEmpty = cards.length === 0
  const exact = new Map<string, CardRec>()
  const loose = new Map<string, CardRec[]>()
  for (const c of cards) {
    const k = numKeys(c.num)
    exact.set(k.exact, c)
    if (k.loose) loose.set(k.loose, [...(loose.get(k.loose) ?? []), c])
  }
  const used = new Set<string>()
  const find = (num: string) => {
    const k = numKeys(num)
    const e = exact.get(k.exact)
    if (e && !used.has(e.key)) return e
    const l = (k.loose ? loose.get(k.loose) : undefined)?.filter((c) => !used.has(c.key) && !entries.some((x) => numKeys(x.num).exact === numKeys(c.num).exact))
    return l?.length === 1 ? l[0] : undefined
  }
  const now = Date.now()
  let added = 0,
    renamed = 0,
    qtyChanged = 0
  let nextIdx = cards.reduce((m, c) => Math.max(m, c.idx), -1) + 1
  const matched: { entry: ChecklistEntry; card: CardRec }[] = []
  for (const e of entries) {
    let card = find(e.num)
    if (!card) {
      card = {
        key: `${setKey}-${Math.random().toString(36).slice(2, 10)}`,
        game: 'custom',
        setKey,
        apiId: '',
        num: e.num,
        idx: nextIdx++,
        name: e.name,
        rarity: e.rarity,
        artist: e.artist,
        userAt: now,
      }
      await db.cards.add(card)
      added++
    } else if (card.name !== e.name || (e.rarity && card.rarity !== e.rarity) || (e.artist && card.artist !== e.artist)) {
      await updateCardByUser(card.key, { name: e.name, rarity: e.rarity ?? card.rarity, artist: e.artist ?? card.artist })
      renamed++
    }
    used.add(card.key)
    matched.push({ entry: e, card })
    if (opts.owned && e.qty != null) {
      const o = await db.owned.get(card.key)
      const delta = e.qty - (o?.total ?? 0)
      if (delta) {
        await changeQty(card, 'normal', delta)
        qtyChanged++
      }
    }
  }
  // varianti già presenti come "P7 Explosion": prendono il nome della carta base
  for (const c of cards) {
    if (used.has(c.key)) continue
    const base = c.num.match(/^(\S+)\s+\S/)?.[1]
    const m = base && matched.find((x) => x.card.num === base)
    if (m && c.name !== m.entry.name && !c.name.startsWith(m.entry.name)) {
      await updateCardByUser(c.key, { name: m.entry.name, artist: m.entry.artist ?? c.artist })
      renamed++
    }
  }
  if (wasEmpty) {
    await db.transaction('rw', db.cards, async () => {
      for (const [idx, x] of matched.entries()) await db.cards.update(x.card.key, { idx })
    })
  }
  const total = await db.cards.where('setKey').equals(setKey).count()
  await db.sets.update(setKey, { total, userAt: now })
  return { added, renamed, qtyChanged }
}
