// «Consigli»: un elenco solo (vendi, aspetta, compra) da Oracolo, piano, desideri, obiettivi e prezzi. Conti puri, provati in tests/advice.test.mts.
// Un consiglio si dà solo se è un fatto (il tuo obiettivo, il tuo prezzo) o se la previsione, nelle prove passate, ha battuto il caso.

export type Group = 'vendi' | 'aspetta' | 'compra'
export type Level = 'forte' | 'discreto' | 'debole'
export interface Forecast2 {
  v: 'aspetta' | 'compra' | 'fermo'
  right?: [ok: number, n: number]
  chance?: number // quante volte sarebbe stato giusto a caso (0-1)
  target: number
  until: string // «marzo»
}
export interface Trusted {
  level: 'ok' | 'check' | 'weak'
  why?: string
}
interface Base {
  key: string
  type: 'card' | 'sealed'
  name: string
  sub: string
  price: number
  trust?: Trusted
  o?: Forecast2
}
/** Una cosa che hai e che potresti vendere: una doppia o un investimento */
export interface Mine extends Base {
  spare: number // copie in più, non ancora in vendita
  goal?: number // prezzo a cui volevi venderla
  tieni?: boolean // l'altra stima dell'Oracolo la vede salire
  rise?: number // % nell'ultimo mese
  hype?: string // «×3»
}
/** Una cosa che vuoi */
export interface Wanted extends Base {
  max?: number // il tuo prezzo
  below: boolean
}
/** Un acquisto consigliato dall'Oracolo, dentro il budget */
export interface Buy extends Base {
  p: number // 0-1
  target: number
  until: string
  why?: string
  approx?: boolean
}
export interface Advice {
  id: string
  group: Group
  key: string
  type: 'card' | 'sealed'
  from: 'mine' | 'wish' | 'deal'
  name: string
  sub: string
  price: number
  approx?: boolean
  why: string
  proof: string
  note?: string
  level: Level
  told?: boolean // «Oggi» lo dice già con una riga sua
}

export const MIN_SELL = 3 // sotto, una carta si vende in un lotto
export const MIN_RISE = 25
const eur = (n: number) => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '\u00a0€'
const pct = (x: number) => Math.round(x * 100)

/** Quanto vale la previsione: serve essere spesso giusta e chiaramente meglio del caso */
export function levelOf(o?: Forecast2): Level {
  if (!o?.right || o.right[1] < 50 || o.chance == null) return 'debole'
  const share = o.right[0] / o.right[1]
  if (share >= 0.7 && share - o.chance >= 0.1) return 'forte'
  return share >= 0.6 && share - o.chance >= 0.05 ? 'discreto' : 'debole'
}
const proofOf = (o: Forecast2) => `giusto ${pct(o.right![0] / o.right![1])} volte su 100 in passato, a caso ${pct(o.chance!)}`
const FACT = 'è un fatto, non una previsione'

export function adviseMine(x: Mine): Advice | undefined {
  const base = { key: x.key, type: x.type, from: 'mine' as const, name: x.name, sub: x.sub, price: x.price }
  const make = (group: Group, why: string, proof: string, level: Level, more: Partial<Advice> = {}): Advice => ({ id: `${group}:mine:${x.key}`, group, ...base, why, proof, level, ...more })
  const check = x.trust && x.trust.level !== 'ok' ? `Prima controlla il prezzo: ${x.trust.why ? x.trust.why[0].toLowerCase() + x.trust.why.slice(1) : 'è poco sicuro.'}` : undefined
  const weak = x.trust?.level === 'weak'
  const good = levelOf(x.o) !== 'debole'
  const have = x.spare > 1 ? `hai ${x.spare} doppie` : x.spare === 1 ? 'hai una doppia' : 'è un investimento'
  if (x.goal != null && x.price >= x.goal) {
    if (weak) return make('aspetta', `ha superato i ${eur(x.goal)} che volevi, ma il prezzo non è sicuro`, FACT, 'debole', { note: check, told: true })
    return make('vendi', `ha superato i ${eur(x.goal)} a cui volevi venderla`, FACT, 'forte', { note: check, told: true })
  }
  if (!(x.price >= MIN_SELL)) return undefined
  const rising = (x.rise ?? 0) >= MIN_RISE && x.spare > 0
  if (x.o?.v === 'compra' && good) return make('aspetta', `non venderla adesso: l’Oracolo la vede sopra ${eur(x.o.target)} entro ${x.o.until}`, proofOf(x.o), levelOf(x.o))
  if (x.o?.v === 'aspetta' && good) {
    if (weak) return make('aspetta', 'l’Oracolo la vede in calo, ma il prezzo di oggi non è sicuro', proofOf(x.o), 'debole', { note: check })
    return make('vendi', `${have} e l’Oracolo la vede sotto ${eur(x.o.target)} entro ${x.o.until}`, proofOf(x.o), levelOf(x.o), { note: check ?? (x.hype ? `Se ne parla molto (${x.hype}): può vendersi più in fretta.` : undefined) })
  }
  if (rising) {
    const up = `è salita del ${Math.round(x.rise!)}% in un mese`
    if (x.trust && x.trust.level !== 'ok') return make('aspetta', `${up}, ma il prezzo non è sicuro`, FACT, 'debole', { note: check })
    if (x.tieni || x.o?.v === 'compra') return make('aspetta', `${up}, ma potrebbe salire ancora: i segnali non sono d’accordo`, 'nessuna prova abbastanza forte', 'debole')
    return make('vendi', `${have} ed ${up}`, FACT, 'discreto', { note: x.hype ? `Se ne parla molto (${x.hype}): può vendersi più in fretta.` : undefined })
  }
  return undefined
}

export function adviseWish(x: Wanted): Advice | undefined {
  const base = { key: x.key, type: x.type, from: 'wish' as const, name: x.name, sub: x.sub, price: x.price }
  const make = (group: Group, why: string, proof: string, level: Level, more: Partial<Advice> = {}): Advice => ({ id: `${group}:wish:${x.key}`, group, ...base, why, proof, level, ...more })
  const good = levelOf(x.o) !== 'debole'
  const falls = x.o?.v === 'aspetta' && good
  if (x.below) {
    const why = x.max != null ? `è sotto i ${eur(x.max)} che volevi spendere` : 'costa meno che in negozio'
    if (x.trust?.level === 'weak') return make('aspetta', `${why}, ma il prezzo non è sicuro`, FACT, 'debole', { note: 'Prima guarda gli annunci veri.', told: true })
    return make('compra', why, FACT, 'forte', { note: falls ? `L’Oracolo la vede scendere ancora, sotto ${eur(x.o!.target)} entro ${x.o!.until}: se non hai fretta, aspetta.` : undefined, told: true })
  }
  if (!(x.price > 0)) return undefined
  if (falls) return make('aspetta', `non comprarla adesso: l’Oracolo la vede sotto ${eur(x.o!.target)} entro ${x.o!.until}`, proofOf(x.o!), levelOf(x.o))
  // oltre il prezzo che hai scelto tu non la consigliamo, anche se sale
  if (x.o?.v === 'compra' && good && x.max == null) return make('compra', `è nei tuoi desideri e l’Oracolo la vede sopra ${eur(x.o.target)} entro ${x.o.until}`, proofOf(x.o), levelOf(x.o))
  return undefined
}

export function adviseBuy(x: Buy): Advice | undefined {
  if (x.p < 0.6) return undefined
  return {
    id: `compra:deal:${x.key}`,
    group: 'compra',
    key: x.key,
    type: x.type,
    from: 'deal',
    name: x.name,
    sub: x.sub,
    price: x.price,
    approx: x.approx,
    why: `l’Oracolo la vede a circa ${eur(x.target)} entro ${x.until}${x.why ? `: ${x.why[0].toLowerCase()}${x.why.slice(1)}` : ''}`,
    proof: `probabilità ${pct(x.p)} su 100`,
    level: x.p >= 0.75 ? 'forte' : 'discreto',
  }
}

const RANK: Record<Level, number> = { forte: 0, discreto: 1, debole: 2 }
/** Un consiglio solo per cosa: quello che hai vince su quello che vuoi, i desideri sugli acquisti */
export function combine(mine: Mine[], wishes: Wanted[], buys: Buy[]): Advice[] {
  const out = new Map<string, Advice>()
  for (const a of [...mine.map(adviseMine), ...wishes.map(adviseWish), ...buys.map(adviseBuy)]) if (a && !out.has(a.key)) out.set(a.key, a)
  return [...out.values()].sort((a, b) => RANK[a.level] - RANK[b.level] || b.price - a.price)
}

/** Consigli già visti: id → giorno (AAAA-MM-GG). Uno sparito da più di 60 giorni torna nuovo */
export type SeenMap = Record<string, string>
const dayOf = (now: number) => new Date(now).toLocaleDateString('sv-SE')
const DAY = 86400000
export const freshOf = (list: Advice[], seen: SeenMap | undefined) => list.filter((a) => !seen?.[a.id])
/** undefined = niente da scrivere (così non si sincronizza a vuoto a ogni apertura) */
export function markSeen(list: Advice[], seen: SeenMap | undefined, now: number): SeenMap | undefined {
  const day = dayOf(now)
  const refresh = dayOf(now - 14 * DAY)
  if (!list.some((a) => !seen?.[a.id] || seen[a.id] < refresh)) return undefined
  const old = dayOf(now - 60 * DAY)
  return { ...Object.fromEntries(Object.entries(seen ?? {}).filter(([, d]) => d >= old)), ...Object.fromEntries(list.map((a) => [a.id, day])) }
}

/** «1 da vendere, 2 da aspettare» */
export function countWords(list: Pick<Advice, 'group'>[]) {
  const n = (g: Group) => list.filter((a) => a.group === g).length
  return ([['vendi', 'da vendere'], ['compra', 'da comprare'], ['aspetta', 'da aspettare']] as [Group, string][])
    .filter(([g]) => n(g))
    .map(([g, w]) => `${n(g)} ${w}`)
    .join(', ')
}
