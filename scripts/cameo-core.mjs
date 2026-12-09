// Regole pure per collegare l'elenco «Cameo Pokémon Card Database» (foglio Google pubblico)
// alle carte di TCGdex. Usate dallo script notturno cameo.mjs e dai test.

/** Nomi di espansione scritti nel foglio in modo diverso da TCGdex (inglese) */
export const SET_ALIAS = {
  'wizards promos': 'basep',
  'nintendo promos': 'np',
  'dp promos': 'dpp',
  'hgss promos': 'hgssp',
  'bw promos': 'bwp',
  'xy promos': 'xyp',
  'sm promos': 'smp',
  'swsh promos': 'swshp',
  'sv promos': 'svp',
  'mep promos': 'mep',
  expedition: 'ecard1',
  'heartgold & soulsilver': 'hgss1',
  'twlight masquerade': 'sv06',
  'scarlet & violet 151': 'sv03.5',
}

/** Nome di espansione semplificato: minuscole, & = and, niente punteggiatura */
export function normSet(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Mappa nome → id di espansione, da /v2/en/sets di TCGdex più gli alias */
export function setIndex(sets) {
  const m = new Map()
  for (const s of sets) m.set(normSet(s.name), s.id)
  for (const [k, v] of Object.entries(SET_ALIAS)) m.set(normSet(k), v)
  return m
}

/**
 * Sottoinsiemi che TCGdex tiene come espansioni a parte (Galarian Gallery, Trainer Gallery, Shiny Vault,
 * Classic Collection): quelli il cui nome comincia con il nome dell'espansione principale.
 */
export function relatedSets(sets, id) {
  const main = sets.find((s) => s.id === id)
  if (!main) return []
  const n = normSet(main.name) + ' '
  return sets.filter((s) => s.id !== id && normSet(s.name).startsWith(n)).map((s) => s.id)
}

/** Riga CSV in campi (gestisce le virgolette) */
export function csvRow(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++
      else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ',') out.push(cur), (cur = '')
    else cur += ch
  }
  out.push(cur)
  return out
}

/**
 * Una scheda del foglio (Gen 1…Gen 9) in righe complete: le celle vuote ripetono il valore di sopra
 * (numero del Pokédex, nome del Pokémon, nome della carta).
 */
export function parseTab(csv) {
  const rows = []
  let dex = 0
  let poke = ''
  let card = ''
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue
    const [nd, p, c, set, num, note] = csvRow(line)
    if (nd && /^\d+$/.test(nd.trim())) dex = Number(nd)
    if (p?.trim()) (poke = p.trim()), (card = '')
    if (c?.trim()) card = c.trim()
    if (!dex || !poke || !card || !set?.trim()) continue
    rows.push({ dex, poke, card, set: set.trim(), num: (num ?? '').trim(), note: (note ?? '').trim() })
  }
  return rows
}

const digits = (s) => String(s).replace(/^\D+/, '').replace(/^0+(?=\d)/, '')
const normName = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '')

/** Distanza tra due parole (lettere da cambiare, togliere o aggiungere) */
function dist(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[b.length]
}

/** Stesso nome di carta, perdonando refusi del foglio (Cincinno = Cinccino) e aggiunte (Mew = Mew ex) */
export function sameName(a, b) {
  const x = normName(a)
  const y = normName(b)
  if (!x || !y) return false
  return x === y || x.includes(y) || y.includes(x) || dist(x, y) <= 2
}

/**
 * Trova la carta del set con quel numero e lo stesso nome. Prima il numero esatto (GG61, 152b),
 * poi lo stesso numero senza prefisso e zeri (SWSH137 = 137, 001 = 1).
 * Se il nome non torna, non la collega: meglio fuori elenco che una carta sbagliata.
 */
export function findCard(cards, num, name) {
  if (!num || num === '-') return undefined
  const N = num.toUpperCase()
  const exact = cards.filter((c) => String(c.localId).toUpperCase() === N && sameName(c.name, name))
  if (exact.length === 1) return exact[0]
  if (!/^\d+$/.test(num)) return undefined
  const d = digits(num)
  const same = cards.filter((c) => /^[A-Za-z]*\d+$/.test(String(c.localId)) && digits(c.localId) === d && sameName(c.name, name))
  return same.length === 1 ? same[0] : undefined
}
