// I dati che arrivano da soli ogni notte sono freschi? Conti puri (tests/stato.test.mts),
// usati dall'app (Home e Profilo) e dal controllo automatico (scripts/guardia.mjs).
// Conta la data scritta DENTRO i dati: un lavoro può «riuscire» e portare comunque dati vecchi.

export interface Source {
  id: string
  label: string
  max: number // dopo quanti giorni è un problema
  why: string // cosa rischi se sono vecchi
}
// I limiti tengono conto dei ritardi normali: GitHub può partire anche 18 ore dopo, Cardmarket a volte salta due giorni
export const SOURCES: Source[] = [
  { id: 'prezzi', label: 'Prezzi delle tue carte', max: 3, why: 'gli avvisi sui desideri e sulle carte in salita sono fermi' },
  { id: 'cardmarket', label: 'Listino Cardmarket', max: 5, why: 'prezzi e sigillati possono essere cambiati' },
  { id: 'oracolo', label: 'Oracolo', max: 4, why: 'i consigli «compra» e «aspetta» si basano su prezzi vecchi' },
  { id: 'storico', label: 'Storico settimanale', max: 12, why: 'i grafici e le previsioni a 3 mesi non avanzano' },
  { id: 'sigillati', label: 'Oracolo dei sigillati', max: 4, why: 'i consigli sui sigillati si basano su prezzi vecchi' },
  { id: 'giapponesi', label: 'Carte giapponesi', max: 4, why: 'i prezzi delle carte giapponesi sono vecchi' },
  { id: 'hype', label: 'Radar dell’hype', max: 5, why: 'potresti non vedere una moda che parte' },
  { id: 'affari', label: 'Affari su eBay', max: 2, why: 'non sto cercando i tuoi desideri su eBay' },
]

export interface Check extends Source {
  at: number
  days: number // giorni interi passati
  late: boolean
}

/** at = id → data (millisecondi o AAAA-MM-GG). Chi non ha una data non si controlla: può essere una funzione mai accesa */
export function checkSources(at: Record<string, unknown>, now = Date.now()): Check[] {
  const out: Check[] = []
  for (const s of SOURCES) {
    const v = at[s.id]
    const t = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v.length === 10 ? `${v}T12:00:00Z` : v) : NaN
    if (!Number.isFinite(t)) continue
    const age = (now - t) / 86400000
    out.push({ ...s, at: t, days: Math.max(0, Math.floor(age)), late: age > s.max })
  }
  return out
}

/** Una frase sola per l'avviso */
export function lateText(list: Check[]): string | undefined {
  const late = list.filter((c) => c.late)
  if (!late.length) return undefined
  if (late.length === 1) return `${late[0].label}: fermi da ${late[0].days} giorni. Attento: ${late[0].why}.`
  return `${late.map((c) => `${c.label} (${c.days} giorni)`).join(', ')}. Prima di comprare o vendere controlla i prezzi.`
}
