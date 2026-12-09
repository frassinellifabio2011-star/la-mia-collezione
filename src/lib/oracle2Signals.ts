// Oracolo 2, i "motivi": situazioni riconoscibili di una carta (è salita tanto, il set scende, è la più cara
// del set…) e, per ognuna, quante volte in passato carte nella stessa situazione sono poi salite o scese.
// Le stesse regole le usa GitHub (per contare sul passato) e l'app (per la carta di oggi): niente import.

export interface SigIn {
  p: (number | null)[] // prezzi settimanali fino a oggi compreso (almeno 14 settimane per i motivi più semplici)
  ageW: number // età del set in settimane
  setM13: number // andamento del set negli ultimi 3 mesi (mediana, logaritmo)
  sinceNewW: number // settimane dall'uscita del set più recente
  rankIn: number // quota di carte del set più care di questa (0 = la più cara)
}

/** id del motivo → valore da scrivere nel testo (una variazione, un'età…) */
export type SigHits = Record<string, number>

const at = (p: (number | null)[], back: number) => {
  for (let d = 0; d <= 2; d++) {
    const v = p[p.length - 1 - back - d]
    if (v && v > 0) return v
  }
  return null
}

export function signals(x: SigIn): SigHits {
  const out: SigHits = {}
  const now = at(x.p, 0)
  if (!now) return out
  const win = (n: number) => x.p.slice(-n).filter((v): v is number => !!v && v > 0)
  const w13 = win(14)
  const p4 = at(x.p, 4)
  const p13 = at(x.p, 13)
  const p26 = x.p.length > 28 ? at(x.p, 26) : null
  if (p4) {
    const m = now / p4 - 1
    if (m >= 0.15) out.su1m = m
    else if (m <= -0.15) out.giu1m = m
  }
  if (p13) {
    const m = now / p13 - 1
    if (m >= 0.3) out.su3m = m
    else if (m <= -0.25) out.giu3m = m
  }
  if (w13.length >= 8) {
    const mx = Math.max(...w13)
    const mn = Math.min(...w13)
    if (now / mx <= 0.8 && !out.giu1m && !out.giu3m) out.sottoMax = now / mx - 1
    if (mx / mn < 1.1) out.fermo = mx / mn - 1
    else if (mx / mn > 1.6) out.instabile = mx / mn - 1
  }
  const w52 = win(53)
  if (w52.length >= 40) {
    const mx = Math.max(...w52)
    const mn = Math.min(...w52)
    if (mx / mn > 1.25 && now >= mx * 0.97) out.alMax = mx / mn - 1
    if (mx / mn > 1.25 && now <= mn * 1.03) out.alMin = mx / mn - 1
  }
  if (p26 && p13 && now / p26 >= 1.1 && now >= p13 && w13.length >= 8 && Math.max(...w13) / Math.min(...w13) < 1.3) out.pianoSu = now / p26 - 1
  if (x.setM13 >= 0.08) out.setSu = Math.expm1(x.setM13)
  else if (x.setM13 <= -0.08) out.setGiu = Math.expm1(x.setM13)
  if (x.ageW < 13) out.nuovo = x.ageW
  else if (x.ageW < 52) out.giovane = x.ageW
  else if (x.ageW < 104) out.eta1 = x.ageW
  else if (x.ageW < 260) out.eta2 = x.ageW
  else out.vecchio = x.ageW
  if (x.sinceNewW < 4) out.nuovoSet = x.sinceNewW
  if (x.rankIn <= 0.03) out.regina = x.rankIn
  if (now < 3) out.economica = now
  else if (now >= 100) out.costosa = now
  // niente motivi di stagione: con poco più di un anno di storico ogni stagione si è vista una volta sola
  return out
}

/** Statistiche dal passato: [casi, salite di almeno il 5%, scese di almeno il 5%] dopo 13 settimane */
export type SigStat = [n: number, up: number, down: number]
export interface SigTable {
  base: Record<string, SigStat> // per famiglia di rarità (e "all")
  s: Record<string, Record<string, SigStat>> // motivo → famiglia → statistica
}

export const SIG_UP = 1.05
export const SIG_DOWN = 0.95

/** Direzione e forza di un motivo per una famiglia, confrontato con quello che succede di solito */
export function sigEffect(t: SigTable, id: string, cls: string) {
  const pick = (r: Record<string, SigStat> | undefined) => (r?.[cls] && r[cls][0] >= 300 ? r[cls] : r?.all)
  const s = pick(t.s[id])
  const b = pick(t.base)
  if (!s || !b || s[0] < 300) return undefined
  const up = s[1] / s[0]
  const down = s[2] / s[0]
  const bUp = b[1] / b[0]
  const bDown = b[2] / b[0]
  const lift = up - bUp - (down - bDown) // > 0 spinge su, < 0 spinge giù
  if (Math.abs(lift) < 0.06) return undefined // conta poco: meglio non dirlo
  return { dir: lift > 0 ? ('su' as const) : ('giu' as const), up, down, bUp, bDown, n: s[0], lift }
}
