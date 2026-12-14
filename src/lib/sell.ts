// Vendi le doppie: prezzo consigliato per piattaforma, guadagno netto e cosa conviene fare.
// Solo calcoli (niente database), così si prova da solo: tests/sell.test.mts

export type Platform = 'cardmarket' | 'vinted' | 'ebay'

export interface Fees {
  pct: number // commissione in % del prezzo (0.05 = 5%)
  fixed: number // costo fisso per vendita (€)
  pack: number // busta, protezione, etichetta per ogni spedizione (€)
}

/** Valori di partenza: si cambiano nella pagina (le piattaforme aggiornano le loro tariffe) */
export const DEFAULT_FEES: Record<Platform, Fees> = {
  cardmarket: { pct: 0.05, fixed: 0, pack: 0.3 },
  vinted: { pct: 0, fixed: 0, pack: 0.3 }, // su Vinted la protezione acquisti la paga chi compra
  ebay: { pct: 0.08, fixed: 0.35, pack: 0.3 },
}

export const PLATFORM_LABEL: Record<Platform, string> = { cardmarket: 'Cardmarket', vinted: 'Vinted', ebay: 'eBay' }

/** Sotto questo prezzo una carta si vende meglio in un lotto */
export const LOT_UNDER = 3
/** Sconto del lotto rispetto alla somma dei prezzi singoli */
export const LOT_DISCOUNT = 0.85

const r2 = (x: number) => Math.round(x * 100) / 100
const down = (x: number, step: number) => Math.floor(x / step + 1e-9) * step

/**
 * Prezzo consigliato.
 * - Cardmarket: appena sotto l'offerta più bassa (si vende in fretta), se quell'offerta è credibile
 * - Vinted: un po' sotto la tendenza, arrotondato ai 10 centesimi (lì si tratta)
 * - eBay: la tendenza, arrotondata ai 10 centesimi
 */
export function suggestPrice(platform: Platform, trend: number, low?: number) {
  if (platform === 'cardmarket') {
    const base = low != null && low > 0 && low >= trend * 0.5 && low <= trend * 1.5 ? low : trend
    const step = base < 1 ? 0.01 : base < 10 ? 0.05 : base < 50 ? 0.1 : Math.max(0.5, r2(base * 0.01))
    return Math.max(0.02, r2(base - step))
  }
  if (platform === 'vinted') return Math.max(0.5, r2(down(trend * 0.95, 0.1)))
  return Math.max(0.5, r2(down(trend, 0.1)))
}

/** Quanto ti resta in tasca da una vendita */
export const netOf = (price: number, f: Fees) => r2(price * (1 - f.pct) - f.fixed - f.pack)

export type SellVerdict = 'vendi' | 'tieni' | 'lotto'

export interface SellInput {
  key: string
  extra: number // copie da vendere
  trend: number // prezzo di mercato di una copia
  low?: number // offerta più bassa (Cardmarket)
  oracleSell?: 'vendi' | 'tieni' | 'stabile'
  holdWeeks?: number // se l'oracolo dice di tenerla: per quanto
  pct90?: number // variazione prevista a 3 mesi
}

export interface SellRow extends SellInput {
  price: number
  net: number // per copia
  verdict: SellVerdict
  why: string
}

const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

// ---------- il tuo prezzo (idea 54): le tue vendite passate correggono il prezzo consigliato ----------

/** Una vendita segnata nell'app: incasso netto e prezzo di mercato di quel giorno */
export interface PastSale {
  got: number // incassato, già tolte commissioni e spese
  ref: number // prezzo di tendenza della carta quel giorno
  at: string // AAAA-MM-GG
  platform?: Platform
}
export const MIN_SALES = 5

/** A che percentuale del prezzo di tendenza vendi di solito (mediana delle ultime 12 vendite) */
export function myRatio(sales: PastSale[], fees: Record<Platform, Fees> = DEFAULT_FEES): { n: number; ratio: number; points: number[] } | undefined {
  const pts = [...sales]
    .filter((x) => x.ref > 0 && x.got >= 0)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((x) => {
      const f = fees[x.platform ?? 'cardmarket']
      // dal netto torniamo al prezzo a cui l'hai venduta
      const gross = (x.got + f.fixed + f.pack) / (1 - f.pct)
      return gross / x.ref
    })
    .filter((r) => r > 0.4 && r < 1.6)
    .slice(0, 12)
  if (pts.length < MIN_SALES) return undefined
  const sorted = [...pts].sort((a, b) => a - b)
  const mid = sorted.length % 2 ? sorted[sorted.length >> 1] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
  return { n: pts.length, ratio: Math.round(Math.min(1.15, Math.max(0.75, mid)) * 100) / 100, points: pts.reverse() }
}

export type Pace = 'veloce' | 'solito' | 'paziente'
/** Percentuale del prezzo di tendenza per ogni ritmo */
export const paceFactor = (pace: Pace, ratio: number) => (pace === 'veloce' ? Math.min(0.9, Math.round((ratio - 0.04) * 100) / 100) : pace === 'paziente' ? Math.max(1, ratio) : ratio)

/** Prezzo dalla tendenza per una percentuale, arrotondato come gli altri */
export function priceAt(trend: number, factor: number) {
  const base = trend * factor
  const step = base < 1 ? 0.01 : base < 10 ? 0.05 : base < 50 ? 0.1 : 0.5
  return Math.max(0.02, r2(down(base, step)))
}

export function planSale(items: SellInput[], platform: Platform, fees: Fees, factor?: number) {
  const rows: SellRow[] = items
    .filter((i) => i.trend > 0 && i.extra > 0)
    .map((i) => {
      const price = factor ? priceAt(i.trend, factor) : suggestPrice(platform, i.trend, platform === 'cardmarket' ? i.low : undefined)
      const net = netOf(price, fees)
      let verdict: SellVerdict = 'vendi'
      let why = ''
      if (i.oracleSell === 'tieni') {
        verdict = 'tieni'
        why = `L’oracolo la vede in salita${i.pct90 != null && i.pct90 > 0 ? `: circa +${Math.round(i.pct90 * 100)} % tra 3 mesi` : ''}`
      } else if (price < LOT_UNDER || net <= 0.2) {
        verdict = 'lotto'
        why = `Sotto i ${LOT_UNDER} €: meglio venderla in un lotto`
      } else if (factor) {
        why = `Il ${Math.round(factor * 100)}% del prezzo di tendenza (${eur(i.trend)}), come le tue vendite`
      } else if (platform === 'cardmarket' && i.low != null && price < i.low) {
        why = `Offerta più bassa ${eur(i.low)}: un po’ sotto, si vende in fretta`
      } else if (i.oracleSell === 'vendi') {
        why = 'L’oracolo la vede in calo: meglio adesso'
      } else {
        why = 'Prezzo in linea con il mercato'
      }
      return { ...i, price, net, verdict, why }
    })
  const lot = rows.filter((r) => r.verdict === 'lotto')
  const lotCopies = lot.reduce((a, r) => a + r.extra, 0)
  const lotPrice = lotCopies ? r2(Math.max(1, lot.reduce((a, r) => a + r.price * r.extra, 0) * LOT_DISCOUNT)) : 0
  const lotNet = lotCopies ? netOf(lotPrice, fees) : 0
  const singles = rows.filter((r) => r.verdict === 'vendi')
  const net = r2(singles.reduce((a, r) => a + r.net * r.extra, 0) + Math.max(0, lotNet))
  // ordine: prima quelle da vendere (le più redditizie), poi da tenere, poi il lotto
  const order: Record<SellVerdict, number> = { vendi: 0, tieni: 1, lotto: 2 }
  rows.sort((a, b) => order[a.verdict] - order[b.verdict] || b.net * b.extra - a.net * a.extra)
  return {
    rows,
    net,
    toSell: singles.reduce((a, r) => a + r.extra, 0) + lotCopies,
    kept: rows.filter((r) => r.verdict === 'tieni').length,
    lot: { copies: lotCopies, price: lotPrice, net: lotNet },
  }
}
