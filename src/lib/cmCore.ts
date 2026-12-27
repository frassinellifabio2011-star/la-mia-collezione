// Prezzi Cardmarket precisi, la parte di calcolo (senza rete, si prova da sola: tests/cardmarket.test.mts).
// - prezzo stabile: la "tendenza" di Cardmarket confrontata con le medie delle vendite (1, 7, 30 giorni):
//   se salta troppo per una vendita strana usiamo le medie
// - collegamento giusto: la carta deve puntare al suo prodotto Cardmarket; se il collegamento è sbagliato
//   (prodotto di un'altra carta) cerchiamo nella stessa espansione il prodotto con lo stesso nome
// - link esatto: la sigla del set e il numero ("MEW199") aprono su Cardmarket proprio la pagina della carta

/** Una riga del listino Cardmarket, come la salva ogni notte scripts/cardmarket.mjs */
export type CmRow = [
  id: number,
  name: string,
  trend: number | null,
  avg1: number | null,
  avg7: number | null,
  avg30: number | null,
  low: number | null,
  avg: number | null,
  trendH: number | null,
  avg1H: number | null,
  avg7H: number | null,
  avg30H: number | null,
  lowH: number | null,
  avgH: number | null,
  still?: number | null, // da quanti giorni le medie delle vendite sono ferme (contati da scripts/cardmarket.mjs)
  stillH?: number | null,
]

/** I campi di prezzo come li chiama Cardmarket (anche TCGdex li ripete uguali) */
export type CmFields = Record<string, number | string | null | undefined>

export function rowFields(r: CmRow): CmFields {
  const [, , trend, avg1, avg7, avg30, low, avg, trendH, avg1H, avg7H, avg30H, lowH, avgH, still, stillH] = r
  return {
    trend,
    avg1,
    avg7,
    avg30,
    low,
    avg,
    'trend-holo': trendH,
    'avg1-holo': avg1H,
    'avg7-holo': avg7H,
    'avg30-holo': avg30H,
    'low-holo': lowH,
    'avg-holo': avgH,
    still,
    'still-holo': stillH,
  }
}

const pos = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const round = (n: number) => Math.round(n * 100) / 100

export type PriceNote = 'salto' | 'poche'

const STILL_DAYS = 7
/**
 * Quasi nessuna vendita. Cardmarket riempie sempre le medie, anche senza vendite: allora restano quelle dell'ultima.
 * Si riconosce perché settimana e mese sono uguali al centesimo (e così ieri, se c'è), o perché sono ferme da giorni.
 * Sotto i 50 centesimi non si guarda: lì le medie sono uguali per caso.
 */
export function fewSales(f: CmFields, holo = false): boolean {
  const k = (name: string) => pos(f[holo ? `${name}-holo` : name])
  const a1 = k('avg1'),
    a7 = k('avg7'),
    a30 = k('avg30')
  if (a7 == null && a30 == null) return true
  if (Math.max(a7 ?? 0, a30 ?? 0) < 0.5) return false
  return (a7 === a30 && (a1 == null || a1 === a7)) || (k('still') ?? 0) >= STILL_DAYS
}

/**
 * Il prezzo più affidabile tra quelli di Cardmarket: la sua "tendenza", se è in linea con le vendite (entro il 15%).
 * Quando se ne allontana contano le medie delle vendite, la settimana il doppio del mese: controllato su 8.000 casi veri
 * (dicembre 2026), così l'errore sulle vendite dei 7 giorni dopo passa dal 19% al 9%.
 * La media di ieri non si usa: spesso è una vendita sola.
 * `holo`: i campi "-holo" (su Cardmarket sono la versione reverse delle carte Pokémon).
 * note: "salto" = la tendenza era lontana dalle vendite e abbiamo usato le medie;
 *       "poche" = quasi nessuna vendita, prezzo meno sicuro.
 */
export function stablePrice(f: CmFields | undefined, holo = false): { price?: number; note?: PriceNote } {
  if (!f) return {}
  const r = pickPrice(f, holo)
  return r.price != null && fewSales(f, holo) ? { ...r, note: 'poche' } : r
}

function pickPrice(f: CmFields, holo: boolean): { price?: number; note?: PriceNote } {
  const k = (name: string) => pos(f[holo ? `${name}-holo` : name])
  const trend = k('trend')
  const avg7 = k('avg7'),
    avg30 = k('avg30')
  const few = avg7 == null && avg30 == null
  const refs = [avg7, avg30].filter((x): x is number => x != null)
  const ref = refs.length ? refs.reduce((a, b) => a + b, 0) / refs.length : (k('avg1') ?? k('avg'))
  // prezzi di pochi centesimi: le differenze non contano, teniamo la tendenza
  if (trend && ref && Math.max(trend, ref) < 0.5) return { price: trend, note: few ? 'poche' : undefined }
  if (trend && ref) {
    const ratio = trend / ref
    if (few) return ratio >= 0.6 && ratio <= 1.6 ? { price: trend, note: 'poche' } : { price: round((ref + trend) / 2), note: 'salto' }
    if (ratio >= 1 / 1.15 && ratio <= 1.15) return { price: trend, note: undefined }
    return { price: round(median([trend, ...(avg7 ? [avg7, avg7] : []), ...(avg30 ? [avg30] : [])])), note: 'salto' }
  }
  const price = trend ?? avg7 ?? avg30 ?? k('avg1') ?? k('avg')
  return price ? { price, note: few || !trend ? 'poche' : undefined } : {}
}

/** Sigle tra quadre che fanno parte del nome, non attacchi: "Gallade [4] LV.X" → "Gallade E4 LV.X", "Unown [H]" → "Unown H" */
const tags = (name: string) => name.replace(/\[(FB|GL|[A-Z4!?])\]/g, (_, x) => (x === '4' ? 'E4' : x))

/** Il nome della carta senza attacchi tra parentesi quadre e numeri di versione: "Charizard ex [Brave Wing]" → "charizard ex" */
export function baseName(name: string) {
  return tags(name)
    .replace(/\bGold Star\b/i, 'Star')
    .replace(/^Basic (?=.*Energy)/i, '')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\bLv\.\s*\d+/gi, ' ') // "Leafeon Lv.42"
    .replace(/\bDelta Species\b/gi, ' ')
    .replace(/\((V\.?\s*\d+|[^)]*version[^)]*)\)/gi, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Quanto due prezzi sono lontani (1 = uguali, 2 = uno il doppio dell'altro) */
const gap = (a: number, b: number) => Math.max(a, b) / Math.min(a, b)
/** Prezzo Cardmarket e prezzo americano troppo lontani per essere la stessa carta (con 1 € di tolleranza per le carte da pochi centesimi) */
const far = (p: number, usd: number, k = 5) => gap(p + 1, usd + 1) > k
const compact = (s: string) => baseName(s).replace(/\s+/g, '')
/** Gli attacchi scritti tra quadre nel nome Cardmarket: "Charizard ex [Brave Wing | Explosive Vortex]" */
export const attacksOf = (name: string) =>
  [...tags(name).matchAll(/\[(.*?)\]/g)]
    .flatMap((m) => m[1].split('|'))
    .map(compact)
    .filter((x) => x.length > 1 && x !== 'top' && x !== 'bottom') // le due metà delle LEGEND
    .sort()

/** Una lettera di differenza al massimo (es. "Impostor" / "Imposter") */
function nearlySame(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a.length < 8) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)
}

/** Due nomi di attacco uguali o scritti quasi uguali ("Psy Ball" / "Psychic Ball", "Dazzling Gaze" / "Dazzling Glare") */
function similar(a: string, b: string) {
  if (a === b || nearlySame(a, b)) return true
  let p = 0
  while (p < a.length && a[p] === b[p]) p++
  let q = 0
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++
  return p >= 0.75 * Math.min(a.length, b.length) || (p >= 3 && q >= 4)
}

export interface CardForLink {
  name: string // nome inglese (come su Cardmarket)
  attacks?: string[] // attacchi e abilità in inglese, se li sappiamo
}

/** Quanto il prodotto corrisponde alla carta: 0 = no, 1 = nome simile, 2 = nome uguale, 3 = nome e attacchi uguali */
export function productMatch(card: CardForLink, productName: string): number {
  const a = compact(card.name)
  const b = compact(productName)
  const nameScore = a === b ? 2 : a && b && (b.startsWith(a) || a.startsWith(b) || nearlySame(a, b)) ? 1 : 0
  if (!nameScore) return 0
  // tra le quadre Cardmarket mette attacchi e abilità, a volte anche sigle per distinguere (es. "SIT", "s10a", "299")
  const pa = attacksOf(productName)
  const ca = (card.attacks ?? []).filter(Boolean).map(compact).filter(Boolean)
  if (pa.length && ca.length) {
    const has = (list: string[], x: string) => list.some((y) => similar(x, y))
    const hit = pa.filter((x) => has(ca, x)).length
    if (!hit) return 0 // stesso nome ma altri attacchi: è un'altra carta
    const words = pa.filter((x) => !/\d/.test(x) && x.length > 4)
    if (ca.every((x) => has(pa, x)) || words.every((x) => has(ca, x))) return 3
  }
  return nameScore
}

export interface LinkCheck {
  id?: number // prodotto da usare
  fixed?: boolean // il collegamento di TCGdex mancava o era sbagliato e l'abbiamo trovato noi
  wrong?: boolean // collegamento sbagliato e nessun prodotto giusto trovato
}

/**
 * Il prodotto Cardmarket giusto per la carta.
 * - `cmId`: il prodotto a cui TCGdex collega la carta (può mancare o essere sbagliato)
 * - `expansion`: le carte singole dell'espansione Cardmarket del set (più quelle dell'espansione del prodotto collegato, se è un'altra)
 * - `used`: prodotti già usati da altre carte dello stesso set
 * - `usdEur`: prezzo americano in euro, per scegliere tra versioni con lo stesso nome (rara/segreta)
 */
export function checkLink(card: CardForLink, cmId: number | undefined, expansion: CmRow[], used: Set<number>, usdEur?: number): LinkCheck {
  const own = cmId != null ? expansion.find((r) => r[0] === cmId) : undefined
  const ownPrice = own ? stablePrice(rowFields(own)).price : undefined
  const ownMatch = own ? productMatch(card, own[1]) : 0
  const tooFar = !!usdEur && (ownPrice ? far(ownPrice, usdEur) : usdEur > 3)
  const shared = cmId != null && used.has(cmId)
  const g = (p: number) => gap(p + 1, usdEur! + 1)
  if (own && ownMatch > 0 && !shared && !tooFar) {
    // stesso nome e attacchi in più versioni (comune e rara a tutta carta): se il prezzo americano
    // è chiaramente più vicino a un'altra versione, TCGdex ha scelto quella sbagliata
    if (usdEur && ownPrice && g(ownPrice) > 2.5) {
      const alt = expansion
        .filter((r) => r[0] !== cmId && !used.has(r[0]) && productMatch(card, r[1]) >= ownMatch)
        .map((r) => ({ r, p: stablePrice(rowFields(r)).price }))
        .filter((x) => x.p)
        .sort((a, b) => g(a.p!) - g(b.p!))[0]
      if (alt && g(ownPrice) / g(alt.p!) >= 1.8) return { id: alt.r[0], fixed: true }
    }
    return { id: cmId }
  }

  // collegamento mancante o sbagliato: cerchiamo il prodotto con lo stesso nome (e attacchi) non usato da altre carte
  const cands = expansion
    .filter((r) => r[0] !== cmId && !used.has(r[0]))
    .map((r) => ({ r, m: productMatch(card, r[1]), p: stablePrice(rowFields(r)).price }))
    .filter((x) => x.m > 0)
  const top = Math.max(0, ...cands.map((x) => x.m))
  const best = cands.filter((x) => x.m === top)
  let pick: CmRow | undefined
  if (best.length === 1) {
    // un solo prodotto con quel nome: va bene, a meno che il prezzo americano dica che è tutt'altra carta
    if (!usdEur || !best[0].p || !far(best[0].p, usdEur)) pick = best[0].r
  } else if (best.length > 1 && usdEur) {
    // più versioni (normale, rara, segreta): quella col prezzo più vicino a quello americano
    const priced = best.filter((x) => x.p).sort((a, b) => gap(a.p! + 1, usdEur + 1) - gap(b.p! + 1, usdEur + 1))
    if (priced[0] && !far(priced[0].p!, usdEur)) pick = priced[0].r
  }
  if (pick) return { id: pick[0], fixed: true }
  return own && ownMatch > 0 && !shared ? { id: cmId, wrong: tooFar } : { id: undefined, wrong: true }
}

/**
 * Il numero da cercare su Cardmarket: sigla del set + numero a tre cifre ("MEW199"), che apre proprio la carta.
 * Funziona dai set Scarlatto e Violetto in poi (provato: "MEW199", "SVI025"); per i set più vecchi Cardmarket
 * usa altre sigle ("BS004" apre un'altra carta), quindi lì niente.
 */
export function cmCode(setCode: string | undefined, num: string | undefined, serieId: string | undefined): string | undefined {
  if (!setCode || !num || !/^\d{1,3}$/.test(num)) return undefined
  if (!/^(sv|me)/i.test(serieId ?? '')) return undefined
  if (!/^[A-Z]{3}$/i.test(setCode)) return undefined
  return setCode.toUpperCase() + num.padStart(3, '0')
}
