// Oracolo 2 per una carta: dal suo storico settimanale e dalla previsione già pronta ricava
// grafico (passato + futuro), verdetto, prezzo obiettivo, tre motivi in parole semplici e la pagella.
import { cardHist2, type CardHist2 } from './oracle2Data'
import { HORIZONS, verdict2, type Cls2, type Verdict2 } from './oracle2'

const DAY = 86400000
export interface Reason {
  icon: 'trend' | 'calendar' | 'set' | 'trophy' | 'calm'
  title: string
  text: string
  w: number // forza, per l'ordine
}
export interface V2Info {
  past: { d: string; p: number }[] // prezzo in euro dell'ultimo anno (una misura a settimana)
  curve: { t: number; e: number; lo: number; hi: number }[] // giorni da oggi
  verdict: Verdict2
  target: number // prezzo obiettivo (per l'avviso)
  targetDays: number
  headline: string // "probabilmente sotto 6,50 € entro febbraio"
  reasons: Reason[]
  right?: [number, number] // verdetti giusti nella verifica, per carte come questa
  weeks: number
  active: boolean // la previsione ha superato la verifica (altrimenti solo fatti e prezzo obiettivo)
  cls: Cls2
}

const eur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: n < 100 ? 2 : 0 })
const pctTxt = (x: number) => `${Math.abs(Math.round(x * 100))}%`
export function month(days: number) {
  return new Date(Date.now() + days * DAY).toLocaleDateString('it-IT', { month: 'long' })
}
const r2 = (x: number) => Math.round(x * 100) / 100
/** prezzo "comodo" per un obiettivo: 6,47 → 6,50; 23,4 → 23; 148 → 145 */
export function nice(x: number) {
  if (x < 2) return Math.round(x * 20) / 20
  if (x < 20) return Math.round(x * 2) / 2
  if (x < 100) return Math.round(x)
  return Math.round(x / 5) * 5
}

function interp(pred: number[], t: number) {
  // pred a 0, 4, 8, 13 settimane (in giorni 0, 28, 56, 91): interpolazione lineare del logaritmo
  const xs = [0, ...HORIZONS.map((h) => h * 7)]
  const ys = [0, ...pred]
  for (let i = 1; i < xs.length; i++) if (t <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / (xs[i] - xs[i - 1])
  return ys[ys.length - 1]
}

/** Fatti veri dallo storico, ognuno con un peso: i tre più forti diventano i motivi */
function facts(h: CardHist2, eurNow: number, k: number, deckShare?: number): Reason[] {
  const out: Reason[] = []
  const p = h.usd
  const at = (back: number) => {
    for (let d = 0; d <= 2; d++) {
      const v = p[p.length - 1 - back - d]
      if (v && v > 0) return v
    }
    return null
  }
  const now = at(0)
  if (!now) return out
  const p4 = at(4)
  const p13 = at(13)
  if (p13) {
    const m = Math.log(now / p13)
    if (Math.abs(m) >= 0.08)
      out.push({
        icon: 'trend',
        title: m > 0 ? `Negli ultimi 3 mesi è salita del ${pctTxt(Math.expm1(m))}` : `Negli ultimi 3 mesi è scesa del ${pctTxt(Math.expm1(m))}`,
        text: `da ${eur(p13 * k)} a ${eur(eurNow)}`,
        w: Math.abs(m),
      })
    else {
      const win = p.slice(-14).filter((v): v is number => !!v)
      const spread = win.length ? Math.max(...win) / Math.min(...win) - 1 : 0
      out.push({ icon: 'calm', title: 'Prezzo fermo da 3 mesi', text: `si è mosso al massimo del ${pctTxt(spread)}, senza una direzione`, w: 0.06 })
    }
  }
  if (p4) {
    const m = Math.log(now / p4)
    if (Math.abs(m) >= 0.1) out.push({ icon: 'trend', title: m > 0 ? `Nell’ultimo mese +${pctTxt(Math.expm1(m))}` : `Nell’ultimo mese −${pctTxt(Math.expm1(m))}`, text: m > 0 ? 'una salita veloce: spesso dopo rallenta' : 'una discesa veloce: spesso dopo si ferma', w: Math.abs(m) * 0.9 })
  }
  const setM = h.model.setM[h.setId] ?? 0
  if (Math.abs(setM) >= 0.04) out.push({ icon: 'set', title: setM > 0 ? 'Tutto il set sta salendo' : 'Tutto il set sta scendendo', text: `metà delle sue carte di valore ${setM > 0 ? 'è salita' : 'è scesa'} di almeno il ${pctTxt(Math.expm1(setM))} nell’ultimo mese`, w: Math.abs(setM) * 1.2 })
  // stesso periodo dell'anno scorso, per tutto il set
  if (h.lastYear != null && Math.abs(h.lastYear) >= 0.04) {
    const from = new Date().toLocaleDateString('it-IT', { month: 'long' })
    out.push({ icon: 'calendar', title: `L’anno scorso, da ${from} a ${month(91)}, il set ${h.lastYear > 0 ? 'è salito' : 'è sceso'}`, text: `in media del ${pctTxt(Math.expm1(h.lastYear))}: i periodi dell’anno contano`, w: Math.abs(h.lastYear) * 0.8 })
  }
  if (deckShare != null)
    out.push(
      deckShare >= 0.05
        ? { icon: 'trophy', title: `Giocata nel ${pctTxt(deckShare)} dei mazzi da torneo`, text: 'i giocatori la cercano: il prezzo segue il gioco', w: 0.05 + deckShare }
        : { icon: 'trophy', title: 'Quasi mai usata nei tornei', text: 'il prezzo lo fanno i collezionisti, non i giocatori', w: 0.03 },
    )
  return out.sort((a, b) => b.w - a.w)
}

/** Informazioni dell'Oracolo 2 per una carta; eurNow = prezzo Cardmarket di oggi */
export function cardV2(apiId: string, eurNow: number, deckShare?: number): V2Info | undefined {
  const h = cardHist2(apiId)
  if (!h || !(eurNow > 0)) return undefined
  const lastI = h.usd.map((v, i) => (v && v > 0 ? i : -1)).reduce((a, b) => Math.max(a, b), -1)
  const lastUsd = lastI >= 0 ? h.usd[lastI] : null
  // storico vecchio (lo scarico arretrato non è ancora arrivato a oggi): meglio il vecchio Oracolo
  if (!lastUsd || Date.now() - new Date(h.weeks[lastI]).getTime() > 21 * DAY) return undefined
  // il grafico usa la forma dello storico americano, riportata al prezzo europeo di oggi
  const k = eurNow / lastUsd
  const past: V2Info['past'] = []
  h.usd.forEach((v, i) => {
    if (v && v > 0 && Date.now() - new Date(h.weeks[i]).getTime() <= 372 * DAY) past.push({ d: h.weeks[i], p: r2(v * k) })
  })
  const m = h.model
  const active = HORIZONS.some((x) => (m.cal?.[x] ?? 0) > 0)
  const pred = h.pred
  const band = (x: number) => m.band[x]?.[h.cls] ?? m.band[x]?.all ?? [-0.3, -0.12, 0.12, 0.3]
  const curve: V2Info['curve'] = []
  for (let t = 0; t <= 91; t += 7) {
    const y = interp(pred, t)
    // fascia: errori veri della verifica (un caso su due dentro), che si allarga col tempo
    const hz = t <= 28 ? 4 : t <= 56 ? 8 : 13
    const b = band(hz)
    const f = Math.min(1, t / (hz * 7))
    curve.push({ t, e: r2(eurNow * Math.exp(y)), lo: r2(eurNow * Math.exp(y + b[1] * f)), hi: r2(eurNow * Math.exp(y + b[2] * f)) })
  }
  const vd = verdict2(pred)
  const { low, lowW } = vd
  let v = vd.v
  // "compra": lo decidono gli alberi di decisione, e solo per le carte dove nella verifica hanno funzionato
  const bs = m.buy?.cls[h.cls]
  let buyRight: [number, number] | undefined
  if (m.buy) {
    const yes = !!bs?.on && (h.buy ?? 0) >= m.buy.thr
    if (v === 'compra' && !yes) v = 'fermo'
    if (yes && v !== 'aspetta') v = 'compra'
    if (v === 'compra' && bs) buyRight = [Math.round(bs.prec * bs.n), bs.n]
  }
  const dip = m.dip?.[h.cls] ?? m.dip?.all ?? [-0.15, -0.1]
  let target: number
  let targetDays: number
  let headline: string
  if (v === 'aspetta') {
    target = nice(eurNow * Math.exp(low))
    targetDays = lowW * 7
    headline = `probabilmente sotto ${eur(target)} entro ${month(targetDays)}`
  } else if (v === 'compra') {
    // l'evento verificato è "sale almeno del 3% senza scendere più del 5%"
    target = nice(eurNow * Math.exp(Math.max(pred[2], Math.log(1.03))))
    targetDays = 91
    headline = `probabilmente sopra ${eur(target)} entro ${month(91)}`
  } else {
    target = nice(eurNow * Math.exp(dip[1]))
    targetDays = 91
    headline = `una volta su due scende sotto ${eur(target)} entro ${month(91)}`
  }
  if (target >= eurNow && v !== 'compra') target = nice(eurNow * 0.95)
  const pg = m.pagella[h.cls] ?? m.pagella.all
  return {
    past,
    curve,
    verdict: v,
    target,
    targetDays,
    headline,
    reasons: facts(h, eurNow, k, deckShare).slice(0, 3),
    right: buyRight ?? (pg && pg.n >= 100 ? [pg.right, pg.n] : undefined),
    weeks: m.weeks,
    active,
    cls: h.cls,
  }
}
