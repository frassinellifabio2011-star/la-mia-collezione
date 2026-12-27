// Quanto è sicuro il prezzo di una carta (idea «prezzi sicuri»): conti puri, provati in tests/priceTrust.test.mts.
// Usa solo quello che l'app ha già: medie Cardmarket (ieri, 7 e 30 giorni), prezzo più basso in vendita,
// quando è stato aggiornato e lo storico del prezzo registrato dall'app.

export type Trust = 'ok' | 'check' | 'weak'
export interface TrustInput {
  price?: number
  market?: { low?: number; avg1?: number; avg7?: number; avg30?: number }
  note?: 'salto' | 'poche'
  src?: 'tcgplayer'
  jp?: boolean // carta giapponese: prezzo americano convertito
  at?: number // quando è stato aggiornato
  hist?: { d: string; p: number }[]
  now?: number
}
export interface TrustResult {
  level: Trust
  reasons: string[] // il perché, in parole semplici (il primo è il più importante)
  advice?: string // cosa fare, solo se non è affidabile
  safe?: number // prezzo da usare per decidere (le vendite vere, se la tendenza è gonfiata)
}
export const TRUST_LABEL: Record<Trust, string> = { ok: 'Affidabile', check: 'Da controllare', weak: 'Poco sicuro' }

const DAY = 86400000
const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const days = (ms: number) => Math.floor(ms / DAY)

export function priceTrust(x: TrustInput): TrustResult | undefined {
  const p = x.price
  if (p == null || !(p > 0)) return undefined
  const now = x.now ?? Date.now()
  const m = x.market ?? {}
  const sales = [m.avg1, m.avg7, m.avg30].filter((v): v is number => v != null && v > 0)
  const age = x.at ? now - x.at : undefined
  const reasons: string[] = []
  let level = 'ok' as Trust
  let advice: string | undefined
  let safe: number | undefined
  const worse = (l: Trust) => {
    if (l === 'weak' || (l === 'check' && level === 'ok')) level = l
  }

  // 1. salita (o discesa) di colpo, lontana dalle vendite del mese: rialzo vero o ordini finti
  const week = x.hist?.length ? [...x.hist].reverse().find((h) => new Date(h.d + 'T12:00:00').getTime() <= now - 6 * DAY) : undefined
  const jump = week && week.p > 0 ? p / week.p - 1 : undefined
  const vsMonth = m.avg30 ? p / m.avg30 - 1 : undefined
  if (p >= 2 && vsMonth != null && Math.abs(vsMonth) >= 0.35) {
    worse('check')
    const up = vsMonth > 0
    reasons.push(
      `${jump != null && Math.abs(jump) >= 0.2 ? `Il prezzo è ${up ? 'salito' : 'sceso'} del ${Math.round(Math.abs(jump) * 100)}% in una settimana` : `Il prezzo è ${up ? 'sopra' : 'sotto'} del ${Math.round(Math.abs(vsMonth) * 100)}%`}, ma le vendite del mese sono a ${eur(m.avg30!)}.${up ? ' Può essere un rialzo vero o qualche ordine finto per gonfiare il prezzo.' : ''}`,
    )
    safe = m.avg30
    advice = up ? `per comprare conta ${eur(m.avg30!)}; per vendere aspetta qualche giorno.` : `per vendere conta ${eur(m.avg30!)}; se compri a questo prezzo è un affare, ma controlla le condizioni.`
  } else if (x.note === 'salto') {
    reasons.push('La tendenza di Cardmarket è lontana dalle vendite: uso le vendite delle ultime settimane.')
  }

  // 2. poche vendite o prezzo fermo
  if (x.note === 'poche' || (x.market && !m.avg7 && !m.avg30)) {
    worse('weak')
    reasons.push('Quasi nessuna vendita di recente: le medie di Cardmarket sono ferme.')
  }
  if (age != null && age > 90 * DAY) {
    worse('weak')
    reasons.push(`Prezzo fermo da ${Math.round(days(age) / 30)} mesi.`)
  } else if (age != null && age > 21 * DAY) {
    worse('check')
    reasons.push(`Aggiornato ${days(age)} giorni fa.`)
  }

  // 3. prezzo preso da un altro mercato
  if (x.jp || x.src === 'tcgplayer') {
    worse('check')
    reasons.push('È il prezzo del mercato americano convertito in euro: in Europa può essere diverso.')
  }
  if (!x.market && !x.jp && x.src !== 'tcgplayer' && level === 'ok') {
    worse('check')
    reasons.push('Non ho le medie delle vendite: solo la tendenza.')
  }

  // le buone notizie (solo se non c'è niente di meglio da dire)
  if (level === 'ok') {
    if (age != null) reasons.push(age < 2 * DAY ? 'Aggiornato da poco dal listino Cardmarket.' : `Aggiornato ${days(age)} giorni fa.`)
    if (sales.length >= 2) {
      const lo = Math.min(...sales)
      const hi = Math.max(...sales)
      if (hi / lo <= 1.2) reasons.push(`Vendite regolari: le medie di ieri, della settimana e del mese sono vicine (${eur(lo)}–${eur(hi)}).`)
      else reasons.push(`Le vendite vanno da ${eur(lo)} a ${eur(hi)}.`)
    }
  }
  if (m.low && p >= 5 && m.low < p * 0.5) reasons.push(`In vendita anche da ${eur(m.low)}: molto sotto, guarda bene le condizioni.`)
  else if (m.low && level === 'ok') reasons.push(`In vendita da ${eur(m.low)}.`)
  if (level === 'weak' && !advice) advice = 'prendi il prezzo come un’indicazione: prima di comprare o vendere guarda gli annunci veri.'
  return { level, reasons, advice, safe }
}
