// Oracolo dei set: come si muove di solito il prezzo di una carta in base all'età del set e alla rarità.
// Lo usano sia GitHub (scripts/oracolo.mjs, che costruisce il modello ogni giorno) sia l'app (che fa la previsione).
// Niente import: deve funzionare anche in Node.
//
// Idea: per migliaia di carte di set di età diverse misuriamo quanto sta cambiando il prezzo adesso.
// - dal primo giorno: rapporto tra media a 7 giorni e media a 30 giorni di Cardmarket (≈ variazione degli ultimi 11 giorni)
// - con lo storico raccolto ogni giorno: variazione vera della media a 7 giorni su 7 e su 28 giorni
// Mettendo insieme le carte per rarità e per età del set si ottiene la "deriva" tipica di ogni età;
// sommandola sul futuro si ottiene la curva prevista per una carta di quell'età.

export type RarityClass = 'base' | 'doppia' | 'ultra' | 'ir' | 'sir' | 'iper'

export const CLASS_LABEL: Record<RarityClass, string> = {
  base: 'Comuni e rare',
  doppia: 'Rare doppie, V e VMAX',
  ultra: 'Ultrarare e full art',
  ir: 'Rare illustrazione',
  sir: 'Rare illustrazione speciale',
  iper: 'Iper rare e segrete',
}

/** Rarità di TCGdex (in italiano) → famiglia */
export function rarityClass(r?: string): RarityClass | undefined {
  if (!r) return undefined
  const x = r.toLowerCase()
  if (x.includes('illustrazione speciale') || x.includes('bianco e nero') || x === 'mega attack rare') return 'sir'
  if (x.includes('illustrazione') || x === 'shiny rare' || x === 'rara lucente') return 'ir'
  if (x.includes('iper') || x.includes('segreto') || x === 'futuristic rare') return 'iper'
  if (x.includes('ultrarara') || x.includes('arte completa') || x.startsWith('shiny rare v')) return 'ultra'
  if (x === 'rara doppia' || x.startsWith('olografica rara v') || x.includes('asso tattico')) return 'doppia'
  if (['comune', 'non comune', 'rara', 'olografica rara'].includes(x)) return 'base'
  return undefined
}

/** Età del set in giorni: confini dei gruppi (l'ultimo va all'infinito) */
export const BUCKETS = [0, 14, 30, 45, 60, 90, 120, 180, 270, 365, 545, 730, 1095]
export const bucketOf = (age: number) => {
  let i = 0
  while (i + 1 < BUCKETS.length && age >= BUCKETS[i + 1]) i++
  return i
}

export interface Sample {
  cls: RarityClass
  age: number // età del set (giorni) a metà del periodo misurato
  d: number // variazione giornaliera del logaritmo del prezzo
  span: number // su quanti giorni è misurata la variazione (11,5 / 7 / 28)
  set?: string // set della carta (per l'effetto del set)
}

/** Riassunto di un giorno: movimento del mercato e, per famiglia ed età, lo scarto dal mercato */
export type Cell = [n: number, med: number, sd: number] // carte, scarto mediano al giorno, dispersione su 1 giorno
export interface DayAgg {
  m: number // movimento giornaliero di tutto il mercato (mediana)
  n: number
  all: Cell[]
  cls: Partial<Record<RarityClass, Cell[]>>
  sets?: Record<string, [n: number, dev: number]> // per set: scarto mediano dalla curva della sua età
}

/** Quanto ci ha preso l'oracolo: previsioni a 28 giorni confrontate con i prezzi veri */
export interface Accuracy {
  n: number // previsioni verificate
  skill: number // 1 − errore oracolo / errore di "resta uguale" (0 = come tirare a indovinare, 1 = perfetto)
  hit: number // direzione indovinata (su o giù), tra le previsioni con un movimento chiaro
  hitN: number
}

export interface OracleModel {
  v: 2
  updated: string // data
  days: number // giorni di storico raccolto
  cards: number // carte misurate nell'ultimo giorno
  sets?: number // set seguiti
  market: number // movimento recente del mercato (al giorno)
  all: Cell[]
  cls: Partial<Record<RarityClass, Cell[]>>
  setFx?: Record<string, [n: number, dev: number]> // effetto dei set (recente)
  accuracy?: Accuracy
}

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0
  const i = (sorted.length - 1) * q
  const a = Math.floor(i)
  const b = Math.ceil(i)
  return sorted[a] + (sorted[b] - sorted[a]) * (i - a)
}
const round = (x: number) => Math.round(x * 1e6) / 1e6

function cells(samples: Sample[], m: number): Cell[] {
  const out: Cell[] = []
  for (let b = 0; b < BUCKETS.length; b++) {
    const mine = samples.filter((s) => bucketOf(s.age) === b)
    const xs = mine.map((s) => s.d - m).sort((p, q) => p - q)
    // dispersione di una carta su 1 giorno: IQR/1,35 riportato da "media su span giorni" a 1 giorno
    const span = mine.length ? mine.reduce((a, s) => a + s.span, 0) / mine.length : 1
    const sd = ((quantile(xs, 0.75) - quantile(xs, 0.25)) / 1.35) * Math.sqrt(span)
    out.push([xs.length, round(quantile(xs, 0.5)), round(sd)])
  }
  return out
}

/** Riassunto dei campioni di oggi */
export function buildDay(samples: Sample[]): DayAgg {
  // variazioni assurde (errori di listino) fuori: più del ±6% al giorno
  const ok = samples.filter((s) => Number.isFinite(s.d) && Math.abs(s.d) < 0.06 && s.age >= 0)
  const m = quantile(ok.filter((s) => s.cls !== 'base').map((s) => s.d).sort((a, b) => a - b), 0.5)
  const cls: DayAgg['cls'] = {}
  for (const c of Object.keys(CLASS_LABEL) as RarityClass[]) {
    const mine = ok.filter((s) => s.cls === c)
    if (mine.length) cls[c] = cells(mine, m)
  }
  const all = cells(ok, m)
  // effetto del set: di quanto le sue carte si muovono rispetto alla curva tipica della loro età
  const groups = new Map<string, number[]>()
  for (const x of ok) {
    if (!x.set) continue
    const cell = cls[x.cls]?.[bucketOf(x.age)] ?? all[bucketOf(x.age)]
    const dev = x.d - m - (cell?.[1] ?? 0)
    groups.set(x.set, [...(groups.get(x.set) ?? []), dev])
  }
  const sets: DayAgg['sets'] = {}
  for (const [k, v] of groups) if (v.length >= 3) sets[k] = [v.length, round(quantile(v.sort((a, b) => a - b), 0.5))]
  return { m: round(m), n: ok.length, all, cls, sets }
}

/** Unisce i giorni raccolti: media degli scarti pesata per il numero di carte */
function merge(list: Cell[][]): Cell[] {
  return BUCKETS.map((_, b) => {
    let n = 0
    let med = 0
    let sd = 0
    let days = 0
    for (const c of list) {
      const x = c[b]
      if (!x || !x[0]) continue
      n += x[0]
      med += x[0] * x[1]
      sd += x[0] * x[2]
      days++
    }
    // n medio al giorno: le stesse carte si rivedono ogni giorno, non sono dati indipendenti
    return n ? [Math.round(n / days), round(med / n), round(sd / n)] : [0, 0, 0]
  })
}

export function buildModel(daysAgg: Record<string, DayAgg>, historyDays: number, updated: string): OracleModel {
  const dates = Object.keys(daysAgg).sort()
  const aggs = dates.map((d) => daysAgg[d])
  const last7 = aggs.slice(-7)
  const cls: OracleModel['cls'] = {}
  for (const c of Object.keys(CLASS_LABEL) as RarityClass[]) {
    const list = aggs.map((a) => a.cls[c]).filter(Boolean) as Cell[][]
    if (list.length) cls[c] = merge(list)
  }
  return {
    v: 2,
    updated,
    days: historyDays,
    cards: aggs[aggs.length - 1]?.n ?? 0,
    market: round(last7.reduce((a, x) => a + x.m, 0) / Math.max(1, last7.length)),
    all: merge(aggs.map((a) => a.all)),
    cls,
    setFx: mergeSets(aggs.slice(-30)),
  }
}

/** Effetto dei set negli ultimi 30 giorni raccolti (pesato per numero di carte) */
function mergeSets(aggs: DayAgg[]) {
  const acc = new Map<string, [number, number, number]>() // somma n, somma n·dev, giorni
  for (const a of aggs)
    for (const [k, [n, dev]] of Object.entries(a.sets ?? {})) {
      const x = acc.get(k) ?? [0, 0, 0]
      acc.set(k, [x[0] + n, x[1] + n * dev, x[2] + 1])
    }
  const out: Record<string, [number, number]> = {}
  for (const [k, [n, sum, days]] of acc) out[k] = [Math.round(n / days), round(sum / n)]
  return out
}

/**
 * Quanto fidarsi delle curve, dalla verifica delle previsioni passate:
 * senza verifica 1; se l'oracolo sbaglia più di "resta uguale" scende fino a 0,3; se ci prende sale fino a 1,3
 */
export function trustOf(m: OracleModel) {
  const a = m.accuracy
  if (!a || a.n < 200) return 1
  return Math.max(0.3, Math.min(1.3, 1 + a.skill * 2))
}

const K = 15 // sotto le 15 carte l'effetto dell'età viene ridotto (prudenza)
const SD_DEFAULT = 0.012

/** Scarto tipico di una famiglia a una certa età rispetto al mercato */
function relAt(m: OracleModel, cls: RarityClass | undefined, age: number) {
  const b = bucketOf(age)
  const c = cls ? m.cls[cls]?.[b] : undefined
  const a = m.all[b]
  const pick = c && c[0] >= 5 ? c : a
  const n = pick?.[0] ?? 0
  // prudenza: poche carte simili o pochi giorni raccolti → l'effetto dell'età conta poco
  const shrink = (n / (n + K)) * ((m.days + 7) / (m.days + 37)) * trustOf(m)
  return { d: (pick?.[1] ?? 0) * shrink, sd: Math.max(0.01, pick?.[2] || SD_DEFAULT), n }
}

export interface Forecast {
  curve: { t: number; e: number; lo: number; hi: number }[] // giorni da oggi → prezzo previsto e fascia (metà dei casi)
  verdict: 'aspetta' | 'compra' | 'stabile'
  sell: 'vendi' | 'tieni' | 'stabile'
  waitDays?: number // tra quanto il minimo previsto
  minPct: number // variazione al minimo previsto (negativa)
  maxPct: number // variazione al massimo previsto (positiva)
  maxDays?: number
  pct90: number // variazione prevista tra 90 giorni
  confidence: 'bassa' | 'media' | 'alta'
  samples: number
}

const HORIZON = 182
const MARKET_FADE = 30 // il movimento di tutto il mercato si esaurisce in circa un mese

/** Previsione per una carta: prezzo di oggi, età del set, famiglia di rarità */
export function forecastCard(m: OracleModel, card: { price: number; age: number; cls?: RarityClass; own?: { d: number; w: number }; set?: string }): Forecast {
  // effetto del set: pesa in base alle carte misurate e si esaurisce in circa due mesi
  const fx = card.set ? m.setFx?.[card.set] : undefined
  const setD = fx ? fx[1] * (fx[0] / (fx[0] + 20)) * ((m.days + 7) / (m.days + 37)) * trustOf(m) : 0
  let cum = 0
  let varSum = 0
  const curve: Forecast['curve'] = [{ t: 0, e: card.price, lo: card.price, hi: card.price }]
  let minT = 0
  let minE = card.price
  let maxT = 0
  let maxE = card.price
  let pct90 = 0
  const n = relAt(m, card.cls, card.age).n
  for (let t = 1; t <= HORIZON; t++) {
    const k = relAt(m, card.cls, card.age + t)
    // la tendenza propria della carta (se ne ha una vera) pesa all'inizio e si esaurisce in ~6 settimane
    const own = card.own ? card.own.w * card.own.d * Math.exp(-t / 45) : 0
    cum += k.d + m.market * Math.exp(-t / MARKET_FADE) * (1 - (card.own?.w ?? 0)) + own + setD * Math.exp(-t / 60)
    varSum += k.sd * k.sd
    const e = card.price * Math.exp(cum)
    if (e < minE) [minE, minT] = [e, t]
    if (e > maxE) [maxE, maxT] = [e, t]
    if (t === 90) pct90 = e / card.price - 1
    if (t % 7 === 0) {
      const band = Math.min(0.6, 0.674 * Math.sqrt(varSum))
      curve.push({ t, e: r2(e), lo: r2(e * Math.exp(-band)), hi: r2(e * Math.exp(band)) })
    }
  }
  const minPct = minE / card.price - 1
  const maxPct = maxE / card.price - 1
  // un verdetto solo se il movimento previsto è più grande di metà dell'incertezza a quella data
  const bandAt = (t: number) => {
    const p = curve.find((x) => x.t >= t) ?? curve[curve.length - 1]
    return Math.log(p.hi / p.e)
  }
  const clear = (pct: number, t: number, min: number) => Math.abs(pct) >= Math.max(min, 0.5 * bandAt(t))
  const verdict = minPct < 0 && minT >= 14 && clear(minPct, minT, 0.1) ? 'aspetta' : pct90 > 0 && clear(pct90, 90, 0.08) ? 'compra' : 'stabile'
  // stesse soglie dell'acquisto: un consiglio solo per movimenti di almeno il 10%
  const sell = maxPct > 0 && maxT >= 21 && clear(maxPct, maxT, 0.12) ? 'tieni' : pct90 < 0 && clear(pct90, 90, 0.1) ? 'vendi' : 'stabile'
  // più storico vero e più carte simili = più fiducia
  const verified = m.accuracy && m.accuracy.n >= 200 ? m.accuracy.skill : undefined
  const confidence = verified != null && verified <= 0 ? 'bassa' : m.days >= 60 && n >= 40 ? 'alta' : m.days >= 21 && n >= 15 ? 'media' : 'bassa'
  return { curve, verdict, sell, waitDays: verdict === 'aspetta' ? minT : undefined, minPct, maxPct, maxDays: maxT || undefined, pct90, confidence, samples: n }
}

const r2 = (x: number) => Math.round(x * 100) / 100

/** Curva tipica di una famiglia dall'uscita del set (indice 100 = prezzo all'uscita, senza il movimento del mercato) */
export function typicalCurve(m: OracleModel, cls: RarityClass, maxAge = 730, step = 10) {
  const out: { age: number; v: number; lo: number; hi: number }[] = [{ age: 0, v: 100, lo: 100, hi: 100 }]
  let cum = 0
  let varSum = 0
  for (let a = 1; a <= maxAge; a++) {
    const k = relAt(m, cls, a)
    cum += k.d
    varSum += k.sd * k.sd
    if (a % step === 0) {
      // fascia della media (non di una singola carta): molto più stretta
      const band = Math.min(0.4, 0.674 * Math.sqrt(varSum) * 0.35)
      const v = 100 * Math.exp(cum)
      out.push({ age: a, v: r2(v), lo: r2(v * Math.exp(-band)), hi: r2(v * Math.exp(band)) })
    }
  }
  return out
}

/** Quanti campioni ha una famiglia (per mostrare solo quelle con dati) */
export const classSamples = (m: OracleModel, cls: RarityClass) => (m.cls[cls] ?? []).reduce((a, c) => a + c[0], 0)

// ---------- verifica delle previsioni ----------

/** Previsione a 28 giorni (variazione del logaritmo) da salvare oggi per verificarla tra 4 settimane */
export function predict28(m: OracleModel, card: { price: number; age: number; cls?: RarityClass; set?: string }) {
  const f = forecastCard(m, card)
  const p = f.curve.find((c) => c.t === 28)
  return p ? Math.log(p.e / card.price) : 0
}

/** Confronta le previsioni di 28 giorni fa con il cambiamento vero */
export function score(pairs: { pred: number; real: number }[]): Accuracy {
  let errO = 0
  let err0 = 0
  let hit = 0
  let hitN = 0
  for (const { pred, real } of pairs) {
    errO += Math.abs(real - pred)
    err0 += Math.abs(real)
    if (Math.abs(pred) >= 0.03 && Math.abs(real) >= 0.01) {
      hitN++
      if (Math.sign(pred) === Math.sign(real)) hit++
    }
  }
  return { n: pairs.length, skill: err0 ? round(1 - errO / err0) : 0, hit: hitN ? round(hit / hitN) : 0, hitN }
}
