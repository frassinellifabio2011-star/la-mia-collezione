// «Venduta»: togliere le copie vendute, rimetterle se annulli, dividere l'incasso. Conti puri, provati in tests/sold.test.mts.
import type { CopyLot, InvInfo, OwnedRec, Variant } from '../db'
import type { GroupItem, SellGroup } from './sellGroupCore.ts'

/** Cosa è uscito dalla collezione: basta per rimetterlo com'era, anche se nel frattempo la carta è cambiata */
export interface Taken {
  k: string
  v: Variant
  pr?: string // stampa speciale
  n: number
  lots?: CopyLot[] // i dettagli delle copie uscite
  paid?: number // la parte del prezzo pagato
  inv?: InvInfo // era un investimento e non ne restano copie
}
/** Una vendita fatta: record sincronizzato "x:sold:<id>" */
export interface Sold {
  id: string
  at: string // AAAA-MM-GG
  ts: number
  got: number
  where: string
  title: string
  items: GroupItem[]
  group: SellGroup // il gruppo com'era, per riaprirlo
  taken: Taken[]
  sales: string[] // record "x:sale:" creati
  flips: string[] // record "x:flip:" creati
  resold: { id: string; name: string }[] // carte comprate per rivendere, chiuse con questa vendita
  ship?: string
}

const r2 = (x: number) => Math.round(x * 100) / 100
const total = (o: Pick<OwnedRec, 'qty' | 'prints'>) => [...Object.values(o.qty), ...Object.values(o.prints ?? {})].reduce((a: number, b) => a + (b ?? 0), 0)

/** Divide un incasso in proporzione ai pesi, al centesimo: la somma torna sempre */
export function share(got: number, weights: number[]): number[] {
  const cents = Math.round(got * 100)
  const known = weights.filter((w) => w > 0)
  // di una cosa senza prezzo non so il peso: conta come la media delle altre
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1
  const ws = weights.map((w) => (w > 0 ? w : mean))
  const sum = ws.reduce((a, b) => a + b, 0)
  let seen = 0
  let given = 0
  return ws.map((w) => {
    seen += w
    const upTo = Math.round((cents * seen) / sum)
    const x = upTo - given
    given = upTo
    return x / 100
  })
}

/** Il tipo di copia di un gruppo con dettagli: le stesse regole di copiesOf (lib/copies.ts) */
const lotId = (l: CopyLot) => [l.variant, l.lang, l.cond, l.grade && `${l.grade.by} ${l.grade.score}`, l.firstEd ? '1ed' : '', ''].map((y) => y ?? '').join('|')

/** Toglie n copie di quel tipo. undefined = non ce ne sono abbastanza */
export function takeCopies(o: OwnedRec, copy: string, n: number): { owned: OwnedRec; taken: Taken } | undefined {
  const parts = copy.split('|')
  const v = parts[0] as Variant
  const pr = parts[5] || undefined
  const before = total(o)
  let qty = o.qty
  let prints = o.prints
  let lots = o.lots
  const out: CopyLot[] = []
  if (pr) {
    const have = o.prints?.[pr] ?? 0
    if (have < n) return undefined
    prints = { ...o.prints, [pr]: have - n }
    if (!prints[pr]) delete prints[pr]
    if (!Object.keys(prints).length) prints = undefined
  } else {
    const have = o.qty[v] ?? 0
    const mine = (o.lots ?? []).filter((l) => l.variant === v)
    const loose = Math.max(0, have - mine.reduce((a, l) => a + l.n, 0))
    const plain = copy === `${v}|||||` // copie senza dettagli
    let left = n
    if (plain) left -= Math.min(left, loose)
    lots = (o.lots ?? []).flatMap((l) => {
      if (!left || lotId(l) !== copy) return [l]
      const k = Math.min(l.n, left)
      left -= k
      out.push({ ...l, n: k })
      return k < l.n ? [{ ...l, n: l.n - k }] : []
    })
    if (left || have < n) return undefined
    qty = { ...o.qty, [v]: have - n }
    if (!qty[v]) delete qty[v]
  }
  const paid = o.paid != null && before > 0 ? r2((o.paid * n) / before) : undefined
  const left = before - n
  return {
    owned: { ...o, qty, prints, lots, total: left, paid: paid == null ? o.paid : r2(Math.max(0, o.paid! - paid)), inv: left > 0 ? o.inv : undefined },
    taken: { k: o.cardKey, v, pr, n, lots: out.length ? out : undefined, paid, inv: left > 0 ? undefined : o.inv },
  }
}

/** Rimette le copie, senza toccare quello che è cambiato nel frattempo */
export function giveBack(o: OwnedRec, t: Taken): OwnedRec {
  const qty = t.pr ? o.qty : { ...o.qty, [t.v]: (o.qty[t.v] ?? 0) + t.n }
  const prints = t.pr ? { ...o.prints, [t.pr]: (o.prints?.[t.pr] ?? 0) + t.n } : o.prints
  const lots = [...(o.lots ?? [])]
  for (const l of t.lots ?? []) {
    const i = lots.findIndex((x) => x.id === l.id && lotId(x) === lotId(l))
    if (i >= 0) lots[i] = { ...lots[i], n: lots[i].n + l.n }
    // stesso gruppo ma con altri dettagli: le copie tornate ne fanno uno loro
    else lots.push(lots.some((x) => x.id === l.id) ? { ...l, id: `${l.id}-r` } : l)
  }
  return { ...o, qty, prints, lots: lots.length ? lots : o.lots, total: total({ qty, prints }), paid: t.paid == null ? o.paid : r2((o.paid ?? 0) + t.paid), inv: o.inv ?? t.inv }
}

/** Il gruppo dopo una vendita: restano le cose non vendute; undefined = venduto tutto */
export const leftOver = (g: SellGroup, sold: string[]): SellGroup | undefined => {
  const items = g.items.filter((x) => !sold.includes(x.id))
  return items.length ? { ...g, items } : undefined
}
/** Annullando, gli articoli tornano nel gruppo (o il gruppo si riapre) */
export const regroup = (now: SellGroup | undefined, s: Pick<Sold, 'group' | 'items'>): SellGroup => {
  const base = now ?? { ...s.group, items: [] }
  const here = new Set(base.items.map((x) => x.id))
  return { ...base, items: [...base.items, ...s.items.filter((x) => !here.has(x.id))] }
}

const words = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
/** «Eevee Skyridge 54» è l'articolo Eevee, Skyridge 54/144? Serve che ci siano tutte le parole */
export const sameThing = (flip: string, x: GroupItem) => {
  const hay = new Set(words(`${x.name} ${x.sub ?? ''} ${x.extra ?? ''}`))
  const ws = words(flip)
  return ws.length > 0 && ws.every((w) => hay.has(w))
}

/** «entro lunedì 4 gennaio, ore 10:10» */
export function byLabel(t: number, now = Date.now()): string {
  const d = new Date(t)
  const day = (x: number) => new Date(x).setHours(12, 0, 0, 0)
  const diff = Math.round((day(t) - day(now)) / 86400000)
  const when = diff === 0 ? 'oggi' : diff === 1 ? 'domani' : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
  return `${when}, ore ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`
}
