// Valuta un blocco (idea J3): quanto offrire per un raccoglitore o una scatola di carte comprata tutta insieme.
// Conti puri, provati in tests/block.test.mts.

export interface BlockItem {
  price?: number // mercato per una copia (undefined = prezzo sconosciuto)
  have?: boolean // ce l'hai già
}
export interface BlockValue {
  n: number
  market: number // somma ai prezzi di mercato
  good: number // quante valgono davvero (≥ GOOD €)
  goodValue: number
  bulk: number // valore di tutte le altre insieme
  share: number // quota del valore nelle carte buone (0–1)
  have: number
  missing: number // carte buone che non hai
  noPrice: number
  max: number // oltre questo non conviene
  offer: number // da qui parti a trattare
}

export const GOOD = 3 // sotto i 3 € una carta si rivende male (spedizione, commissioni, tempo)

const roundDown = (x: number) => (x >= 20 ? Math.floor(x / 5) * 5 : Math.floor(x))

/** Le carte buone valgono l'85% (le rivendi o le tieni), le comuni il 30% (si vendono solo a lotti, piano) */
export function blockValue(items: BlockItem[]): BlockValue {
  let market = 0
  let good = 0
  let goodValue = 0
  let have = 0
  let missing = 0
  let noPrice = 0
  for (const it of items) {
    if (it.have) have++
    if (it.price == null || !(it.price > 0)) {
      noPrice++
      continue
    }
    market += it.price
    if (it.price >= GOOD) {
      good++
      goodValue += it.price
      if (!it.have) missing++
    }
  }
  const bulk = market - goodValue
  const max = roundDown(goodValue * 0.85 + bulk * 0.3)
  return {
    n: items.length,
    market: Math.round(market * 100) / 100,
    good,
    goodValue: Math.round(goodValue * 100) / 100,
    bulk: Math.round(bulk * 100) / 100,
    share: market > 0 ? goodValue / market : 0,
    have,
    missing,
    noPrice,
    max,
    offer: roundDown(max * 0.85),
  }
}

/** Divide quanto hai pagato tra le carte, in proporzione al loro valore (per la pagella degli acquisti) */
export function splitPaid(paid: number, prices: (number | undefined)[]): number[] {
  const p = prices.map((x) => (x && x > 0 ? x : 0))
  const tot = p.reduce((a, b) => a + b, 0)
  if (!prices.length) return []
  const raw = tot > 0 ? p.map((x) => (paid * x) / tot) : prices.map(() => paid / prices.length)
  const out = raw.map((x) => Math.round(x * 100) / 100)
  const diff = Math.round((paid - out.reduce((a, b) => a + b, 0)) * 100) / 100
  const i = raw.indexOf(Math.max(...raw))
  out[i] = Math.round((out[i] + diff) * 100) / 100
  return out
}

/** Le 9 caselle di una pagina 3×3 (frazioni della foto), con un piccolo margine per non tagliare i bordi della carta vicina */
export function gridCells(rows = 3, cols = 3, pad = 0.015): { x: number; y: number; w: number; h: number }[] {
  const out = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = Math.max(0, c / cols - pad)
      const y = Math.max(0, r / rows - pad)
      out.push({ x, y, w: Math.min(1, (c + 1) / cols + pad) - x, h: Math.min(1, (r + 1) / rows + pad) - y })
    }
  return out
}
