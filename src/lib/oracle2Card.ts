// Oracolo 2 per una carta: dal suo storico settimanale e dalla previsione già pronta ricava
// grafico (passato + futuro), verdetto, prezzo obiettivo, tre motivi in parole semplici e la pagella.
import { cardHist2, type CardHist2 } from './oracle2Data'
import { HORIZONS, shown2, verdict2, type Cls2, type Verdict2 } from './oracle2'
import { sigEffect, signals } from './oracle2Signals'

const DAY = 86400000
export interface Reason {
  icon: 'trend' | 'calendar' | 'set' | 'trophy' | 'calm'
  title: string
  text: string
  w: number // forza, per l'ordine
}
/** Un motivo controllato sul passato: quante carte nella stessa situazione sono salite (o scese) 3 mesi dopo */
export interface SigReason {
  id: string
  title: string
  text: string
  share: number // salite (per i motivi "su") o scese (per i motivi "giù"), da 0 a 1
  usual: number // lo stesso, di solito
  n: number // casi veri contati
  lift: number
  other?: { share: number; usual: number } // l'altra direzione (scese per i motivi "su", salite per i "giù"), se cambia anche quella
}
export interface Why {
  up: SigReason[]
  down: SigReason[]
  weak: { title: string; text: string }[] // motivi che sembrano contare ma in passato non hanno cambiato niente, o fatti non verificati
}

export interface V2Info {
  past: { d: string; p: number }[] // prezzo in euro degli ultimi due anni (una misura a settimana)
  curve: { t: number; e: number; lo: number; hi: number }[] // giorni da oggi
  verdict: Verdict2
  target: number // prezzo obiettivo (per l'avviso)
  targetDays: number
  headline: string // "probabilmente sotto 6,50 € entro febbraio"
  reasons: Reason[]
  why?: Why // motivi controllati sul passato (quando il modello ha il conteggio)
  right?: [number, number] // quante volte questo consiglio è stato giusto nella verifica, su carte come questa
  chance?: number // quante volte sarebbe stato giusto a caso (0-1)
  rightAll?: boolean // pochi casi per questa famiglia: il voto è su tutte le carte
  line: boolean // mostra la linea prevista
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

const pctS = (x: number) => `${Math.round(Math.abs(x) * 100)}%`
/** Titolo del motivo con i numeri della carta */
function sigTitle(id: string, v: number): string | undefined {
  switch (id) {
    case 'su1m': return `Nell’ultimo mese è salita del ${pctS(v)}`
    case 'giu1m': return `Nell’ultimo mese è scesa del ${pctS(v)}`
    case 'su3m': return `Negli ultimi 3 mesi è salita del ${pctS(v)}`
    case 'giu3m': return `Negli ultimi 3 mesi è scesa del ${pctS(v)}`
    case 'sottoMax': return `È il ${pctS(v)} sotto il suo massimo di 3 mesi`
    case 'fermo': return 'Prezzo fermo da 3 mesi'
    case 'alMax': return 'È al prezzo più alto dell’anno'
    case 'alMin': return 'È al prezzo più basso dell’anno'
    case 'pianoSu': return `Sale piano da 6 mesi (+${pctS(v)})`
    case 'setSu': return `Tutto il set sta salendo (+${pctS(v)} in 3 mesi)`
    case 'setGiu': return `Tutto il set sta scendendo (−${pctS(v)} in 3 mesi)`
    case 'nuovo': return 'Il set è uscito da meno di 3 mesi'
    case 'giovane': return 'Il set è uscito meno di un anno fa'
    case 'vecchio': return 'Il set ha più di 5 anni'
    case 'eta1': return 'Il set ha tra 1 e 2 anni'
    case 'eta2': return 'Il set ha tra 2 e 5 anni'
    case 'instabile': return `Prezzo molto instabile (fino al ${pctS(v)} di differenza in 3 mesi)`
    case 'economica': return 'Costa pochi euro'
    case 'costosa': return 'È una carta costosa'
    case 'nuovoSet': return 'È appena uscito un set nuovo'
    case 'regina': return 'È tra le carte più care del set'
  }
  return undefined
}

/** Motivi della carta di oggi, ognuno con quello che è successo in passato a carte nella stessa situazione */
function whyOf(h: CardHist2, deckShare?: number): Why | undefined {
  const m = h.model
  const sx = m.sx?.[h.setId]
  if (!m.sig || !sx || h.rankIn == null) return undefined
  const hits = signals({ p: h.usd, ageW: sx[1], setM13: sx[0], sinceNewW: m.sinceNewW ?? 52, rankIn: h.rankIn })
  const up: SigReason[] = []
  const down: SigReason[] = []
  const weak: Why['weak'] = []
  for (const [id, v] of Object.entries(hits)) {
    const title = sigTitle(id, v)
    if (!title) continue
    const e = sigEffect(m.sig, id, h.cls)
    if (!e) {
      // contato sul passato ma senza effetto: lo diciamo, così nessuno ci conta (solo se i casi sono abbastanza)
      if (m.sig.s[id]?.all?.[0] >= 300) weak.push({ title, text: 'Sembra un motivo, ma in passato dopo una situazione così le carte non hanno fatto né meglio né peggio del solito.' })
      continue
    }
    const big = (a: number, b: number) => Math.abs(a - b) >= 0.04
    if (e.dir === 'su')
      up.push({ id, title, text: big(e.up, e.bUp) ? 'Carte nella stessa situazione sono salite più spesso del solito.' : 'Carte nella stessa situazione sono scese meno spesso del solito.', share: e.up, usual: e.bUp, n: e.n, lift: e.lift, other: big(e.down, e.bDown) ? { share: e.down, usual: e.bDown } : undefined })
    else
      down.push({ id, title, text: big(e.down, e.bDown) ? 'Carte nella stessa situazione sono scese più spesso del solito.' : 'Carte nella stessa situazione sono salite meno spesso del solito.', share: e.down, usual: e.bDown, n: e.n, lift: e.lift, other: big(e.up, e.bUp) ? { share: e.up, usual: e.bUp } : undefined })
  }
  if (deckShare != null)
    weak.push({
      title: deckShare >= 0.05 ? `Giocata nel ${pctS(deckShare)} dei mazzi da torneo` : 'Quasi mai usata nei tornei',
      text: 'Un fatto vero, ma non ancora controllato sui prezzi passati.',
    })
  up.sort((a, b) => b.lift - a.lift)
  down.sort((a, b) => a.lift - b.lift)
  return { up: up.slice(0, 4), down: down.slice(0, 4), weak: weak.slice(0, 3) }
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
    if (v && v > 0 && Date.now() - new Date(h.weeks[i]).getTime() <= 738 * DAY) past.push({ d: h.weeks[i], p: r2(v * k) })
  })
  const m = h.model
  // carte giapponesi: conta la verifica fatta sul loro storico
  const cal = h.setId.startsWith('jp-') && m.calJ ? m.calJ : m.cal
  const active = HORIZONS.some((x) => (cal?.[x] ?? 0) > 0)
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
  const { low, lowW } = verdict2(pred)
  const v = shown2(pred, h.cls, m, h.buy, h.wait)
  const dip = m.dip?.[h.cls] ?? m.dip?.all ?? [-0.15, -0.1]
  let target: number
  let targetDays: number
  let headline: string
  if (v === 'aspetta') {
    // l'evento verificato è "costerà almeno il 5% in meno"
    const deep = low <= Math.log(0.95)
    target = nice(eurNow * (deep ? Math.exp(low) : 0.95))
    targetDays = deep ? lowW * 7 : 91
    headline = `probabilmente sotto ${eur(target)} entro ${month(targetDays)}`
  } else if (v === 'compra') {
    // l'evento verificato è "sale almeno del 3% senza scendere più del 5%"
    target = nice(eurNow * Math.exp(Math.max(pred[2], Math.log(1.03))))
    targetDays = 91
    headline = `probabilmente sopra ${eur(target)} entro ${month(91)}`
  } else {
    target = nice(eurNow * Math.exp(dip[1]))
    targetDays = 91
    headline = `Può salire o scendere: i dati non bastano per dirlo. Una volta su due scende sotto ${eur(target)} entro ${month(91)}.`
  }
  if (target >= eurNow && v !== 'compra') target = nice(eurNow * 0.95)
  // il voto di questo consiglio su carte come questa (se i casi sono pochi, su tutte)
  let right: V2Info['right']
  let chance: number | undefined
  let rightAll = false
  if (v !== 'fermo') {
    const own = m.advice?.cls[h.cls]?.[v]
    const st = own && own[1] >= 50 ? own : m.advice?.cls.all?.[v]
    if (st) {
      right = [st[0], st[1]]
      chance = st[2]
      rightAll = st !== own
    }
  }
  // la linea prevista si mostra solo se va nella stessa direzione del consiglio
  const line = v === 'aspetta' ? low <= Math.log(0.97) : v === 'compra' && pred[2] >= 0
  return {
    past,
    curve,
    verdict: v,
    target,
    targetDays,
    headline,
    reasons: facts(h, eurNow, k, deckShare).slice(0, 3),
    why: whyOf(h, deckShare),
    right,
    chance,
    rightAll,
    line,
    weeks: m.weeks,
    active,
    cls: h.cls,
  }
}
