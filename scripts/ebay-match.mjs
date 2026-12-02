// Regole del cacciatore di affari: come cercare una carta su eBay e quali annunci tenere.
// Senza dipendenze, così si può provare da solo (tests/ebay.test.mts).

/** Parole che indicano che l'annuncio non è la carta singola originale che cerchi */
const EXCLUDE = [
  'proxy', 'custom', 'fake', 'replica', 'repro', 'orica', 'non originale', 'not original', 'fan made', 'fanmade',
  'metal', 'metallo', '24k', 'placcata', 'gold plated',
  'lotto', 'lot', 'bundle', 'set completo', 'complete set', 'collezione completa', 'x10', 'x20', 'x50', 'x100',
  'psa', 'cgc', 'bgs', 'beckett', 'graded', 'gradata', 'gradato', 'slab',
  'jumbo', 'oversize', 'oversized',
  'japanese', 'japan', 'jap', 'jpn', 'giapponese', 'giappone', 'chinese', 'cinese', 's-chinese', 't-chinese', 'korean', 'coreana', 'coreano',
  'sleeve', 'bustine', 'bustina', 'booster', 'display', 'etb', 'elite trainer', 'tin', 'blister', 'box',
  'empty', 'vuota', 'vuoto', 'digital', 'digitale', 'code card', 'codice online', 'tcg live', 'ptcgl',
  'cerco', 'wanted', 'scambio solo', 'leggi descrizione',
]
const SMALL = new Set(['ex', 'gx', 'v', 'vmax', 'vstar', 'mega', 'm', 'di', 'de', 'la', 'il', 'lo', 'le', 'of', 'the', 'and', 'e', 'tera', 'radiant', 'radioso'])

export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim()

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Le parole del nome che contano (es. "Mega Rayquaza-ex" → ["rayquaza"]) */
export function nameWords(name) {
  const w = norm(name).split(/[\s/]+/).filter((x) => x.length >= 3 && !SMALL.has(x))
  return w.length ? w : norm(name).split(/\s+/).filter(Boolean)
}

/** Numero della carta come compare negli annunci: "199/165", "199 / 165", "0199/165", "SVP 085" */
export function numberRegex(num, tot) {
  const n = String(num).replace(/^0+(?=\d)/, '')
  if (!/^\d+$/.test(n)) return new RegExp(`(^|[^a-z0-9])${esc(norm(String(num)))}([^a-z0-9]|$)`)
  if (tot) return new RegExp(`(^|\\D)0*${n}\\s*/\\s*0*${String(tot).replace(/^0+/, '')}(\\D|$)`)
  return new RegExp(`(^|\\D)0*${n}(\\D|$)`)
}

/** Testo da cercare su eBay */
export function buildQuery(c) {
  const name = (c.en || c.name).replace(/-/g, ' ')
  if (c.g === 'magic') return name
  const n = String(c.num).replace(/^0+(?=\d)/, '')
  return c.tot && /^\d+$/.test(n) ? `${name} ${n}/${c.tot}` : `${name} ${c.num}`
}

/** L'annuncio è proprio quella carta? Restituisce il motivo dello scarto, o null se va bene */
export function rejectReason(title, c) {
  const t = ` ${norm(title)} `
  for (const w of EXCLUDE) if (t.includes(` ${w} `)) return `parola "${w}"`
  // il nome: basta una delle parole importanti, in italiano o in inglese
  const words = [...new Set([...nameWords(c.name), ...(c.en ? nameWords(c.en) : [])])]
  if (!words.some((w) => t.includes(` ${w} `) || t.includes(` ${w}`))) return 'nome diverso'
  if (c.g === 'pokemon' && c.num && !numberRegex(c.num, c.tot).test(norm(title))) return 'numero diverso'
  return null
}

/** Prezzo totale (oggetto + spedizione più economica verso l'Italia); undefined se la spedizione non è nota */
export function totalPrice(item) {
  const p = Number(item.price?.value)
  if (!(p > 0) || item.price?.currency !== 'EUR') return undefined
  const ships = (item.shippingOptions ?? []).map((o) => Number(o.shippingCost?.value)).filter((x) => x >= 0)
  const ship = ships.length ? Math.min(...ships) : undefined
  return ship == null ? undefined : { p, ship, tot: Math.round((p + ship) * 100) / 100 }
}

/** Soglia sotto cui è un affare: il tuo prezzo, oppure il 25% sotto il prezzo di mercato */
export function limitFor(c, market) {
  if (c.t != null && c.t > 0) return { lim: c.t, why: 't' }
  if (market && market >= 2) return { lim: Math.round(market * 0.75 * 100) / 100, why: 'm' }
  return undefined
}
