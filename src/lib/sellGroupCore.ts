// Vendita in corso: un gruppo di una o più cose in vendita insieme. Conti puri, provati in tests/sellGroup.test.mts.
// Il minimo parte dall'80% del prezzo. Un'offerta si confronta sempre con i minimi: lo sconto lotto di Vinted è già dentro
// il prezzo che vede chi compra, quindi non si toglie una seconda volta.

export interface GroupItem {
  id: string
  name: string
  sub?: string // set e numero, o quello che hai scritto tu
  k?: string // carta della collezione (manca per gli articoli scritti a mano)
  copy?: string // tipo di copia (lib/copies.ts)
  v?: string
  l?: string
  c?: string
  extra?: string // gradazione, prima edizione, stampa speciale
  n: number
  price?: number // di un pezzo
  min?: number // di un pezzo
  own?: boolean // minimo scritto da te: non segue più il prezzo
}
export interface SellGroup {
  id: string
  name?: string // solo se l'hai cambiato tu
  at: number
  disc?: number // sconto lotto in % (di partenza 15)
  items: GroupItem[]
}

export const MIN_SHARE = 0.8
export const LOT_DISC = 15
export const REFUSE = 0.6 // sotto il 60% dei minimi non si tratta

const cents = (x: number) => Math.round(x * 100)
export const autoMin = (price: number) => Math.round(cents(price) * MIN_SHARE) / 100
/** Prezzo di partenza: quello della copia, arrotondato ai 10 centesimi */
export const startPrice = (p?: number) => (p && p > 0 ? Math.max(0.1, Math.round(p * 10) / 10) : undefined)

export function withPrice(x: GroupItem, price?: number): GroupItem {
  return { ...x, price, min: x.own ? x.min : price == null ? undefined : autoMin(price) }
}
/** Minimo scritto da te; campo vuoto = torna all'80% */
export const withMin = (x: GroupItem, min?: number): GroupItem => (min == null ? withPrice({ ...x, own: undefined }, x.price) : { ...x, min, own: true })

export function groupName(g: Pick<SellGroup, 'name' | 'items'>): string {
  if (g.name) return g.name
  const [a, b] = g.items
  if (!a) return 'Gruppo vuoto'
  return !b ? a.name : g.items.length === 2 ? `${a.name} e ${b.name}` : `${a.name} e altri ${g.items.length - 1}`
}
export const pieces = (items: GroupItem[]) => items.reduce((a, x) => a + x.n, 0)

export interface Totals {
  n: number
  full: number // prezzi pieni
  shown: number // quello che vede chi compra, con lo sconto lotto
  min: number
  noPrice: GroupItem[]
  noMin: GroupItem[]
}
export function totals(items: GroupItem[], disc = LOT_DISC): Totals {
  const sum = (f: (x: GroupItem) => number | undefined) => items.reduce((a, x) => a + cents(f(x) ?? 0) * x.n, 0)
  const n = pieces(items)
  const full = sum((x) => x.price)
  return {
    n,
    full: full / 100,
    shown: (n > 1 ? Math.round((full * (100 - disc)) / 100) : full) / 100,
    min: sum((x) => x.min) / 100,
    noPrice: items.filter((x) => x.price == null),
    noMin: items.filter((x) => x.min == null),
  }
}

export type Verdict = 'accetta' | 'rilancia' | 'rifiuta' | 'manca'
export interface Judgement {
  verdict: Verdict
  counter?: number
  short: number // quanto manca al minimo
  t: Totals
}
/** undefined = manca l'offerta o non hai scelto niente */
export function judge(items: GroupItem[], offer?: number, disc = LOT_DISC): Judgement | undefined {
  if (!items.length || !offer || offer <= 0) return undefined
  const t = totals(items, disc)
  const short = Math.max(0, cents(t.min) - cents(offer)) / 100
  if (t.noMin.length) return { verdict: 'manca', short, t }
  if (!short) return { verdict: 'accetta', short, t }
  if (offer < t.min * REFUSE) return { verdict: 'rifiuta', short, t }
  // a metà tra il minimo e il prezzo che vede chi compra, ai 50 centesimi: mai sotto il minimo né sopra il prezzo
  const mid = Math.round(t.min + t.shown) / 2
  return { verdict: 'rilancia', counter: Math.max(t.min, Math.min(mid, Math.max(t.min, t.shown))), short, t }
}

const eur = (x: number) => (cents(x) % 100 ? x.toFixed(2).replace('.', ',') : String(Math.round(x))) + ' €'
export function reply(j: Judgement, n: number): string {
  const what = n === 1 ? 'questo articolo' : `questi ${n} articoli`
  if (j.verdict === 'accetta') return `Ciao! Va bene l’offerta per ${what}: accetto.`
  if (j.verdict === 'rilancia') return `Ciao! Per ${what} posso arrivare a ${eur(j.counter!)}. Se ti va bene, accetto subito.`
  return `Ciao, grazie dell’offerta! A questa cifra non riesco${j.t.noPrice.length ? '' : `: per ${what} chiedo ${eur(Math.max(j.t.shown, j.t.min))}`}.`
}

// ---------- annuncio ----------
const LANG: Record<string, string> = { IT: 'italiano', EN: 'inglese', JP: 'giapponese', DE: 'tedesco', FR: 'francese', ES: 'spagnolo', PT: 'portoghese', KO: 'coreano', ZH: 'cinese' }
const COND: Record<string, string> = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' }
const VAR: Record<string, string> = { reverse: 'Reverse', holo: 'Holo', foil: 'Foil' }

export const describe = (x: GroupItem) => [x.sub, VAR[x.v ?? ''], x.extra, LANG[x.l ?? ''] ?? x.l, COND[x.c ?? '']].filter(Boolean).join(', ')
const times = (x: GroupItem) => (x.n > 1 ? ` ×${x.n}` : '')
/** Lingua o condizione che l'annuncio dovrebbe dire e che non hai segnato */
export const unclear = (items: GroupItem[]) => items.filter((x) => x.k && ((!x.l && x.k.startsWith('pokemon:') && !x.k.startsWith('pokemon:jp-')) || (!x.c && !x.extra)))

const TITLE_MAX = 80
export function adTitle(items: GroupItem[]): string {
  if (!items.length) return ''
  if (items.length === 1) return `${items[0].name}${times(items[0])}${describe(items[0]) ? ` – ${describe(items[0])}` : ''}`
  const game = items.every((x) => x.k?.startsWith('pokemon:')) ? ' carte Pokémon' : items.every((x) => x.k?.startsWith('magic:')) ? ' carte Magic' : ''
  const names = items.map((x) => x.name)
  for (let i = names.length; i > 0; i--) {
    const t = `Lotto di ${pieces(items)}${game || ' articoli'}: ${names.slice(0, i).join(', ')}${i < names.length ? ' e altro' : ''}`
    if (t.length <= TITLE_MAX || i === 1) return t
  }
  return ''
}
export function adText(items: GroupItem[]): string {
  const cards = items.some((x) => x.k)
  const lines = items.map((x) => `• ${x.name}${times(x)}${describe(x) ? `, ${describe(x)}` : ''}`)
  return [items.length === 1 ? 'Vendo:' : 'Vendo insieme:', ...lines, '', `Le condizioni si vedono bene nelle foto.${cards ? ' Spedisco le carte protette in bustina rigida.' : ''}`].join('\n')
}
/** Foto da fare: prima l'insieme, poi da vicino le copie rovinate e le più care */
export function photoList(items: GroupItem[]): string[] {
  const near = (x: GroupItem) => (['EX', 'GD', 'LP', 'PL', 'PO'].includes(x.c ?? '') ? `${x.name} da vicino: bordi, angoli e graffi` : `${x.name} da vicino: angoli e superficie`)
  if (items.length === 1) return [`${items[0].name}, davanti`, `${items[0].name}, dietro`, near(items[0])]
  const worn = (x: GroupItem) => (['GD', 'LP', 'PL', 'PO'].includes(x.c ?? '') ? 1 : 0)
  const pick = items.filter((x) => x.k && (worn(x) || (x.price ?? 0) >= 5)).sort((a, b) => worn(b) - worn(a) || (b.price ?? 0) - (a.price ?? 0))
  return ['Tutto insieme, davanti', 'Tutto insieme, dietro', ...pick.slice(0, 4).map(near)]
}

// ---------- la stessa copia in due gruppi ----------
export interface Clash {
  item: string // id dell'articolo
  kind: 'doppia' | 'sparita' // promessa due volte, o non più nella collezione
  other?: string // nome dell'altro gruppo
}
/** have = quante copie di quel tipo hai adesso */
export function clashes(g: SellGroup, all: SellGroup[], have: (k: string, copy: string) => number): Clash[] {
  return g.items.flatMap((x): Clash[] => {
    if (!x.k) return []
    const n = have(x.k, x.copy ?? '')
    if (n < x.n) return [{ item: x.id, kind: 'sparita' }]
    const same = (y: GroupItem) => y.k === x.k && y.copy === x.copy
    const used = all.flatMap((o) => o.items).filter(same).reduce((a, y) => a + y.n, 0)
    const other = all.find((o) => o.id !== g.id && o.items.some(same))
    return used > n && other ? [{ item: x.id, kind: 'doppia', other: groupName(other) }] : []
  })
}

/** Pacchi in partenza: quanti da spedire, e i soldi di quelli non ancora consegnati */
export function sellSteps(ships: { direction: string; status: number; amount?: number; done: boolean }[]) {
  const out = ships.filter((s) => s.direction === 'out' && !s.done)
  return { toShip: out.filter((s) => s.status === 0).length, money: out.reduce((a, s) => a + cents(s.amount ?? 0), 0) / 100 }
}
