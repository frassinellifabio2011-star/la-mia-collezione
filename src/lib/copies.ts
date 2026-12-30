// Le copie vere di una carta, una riga per tipo (versione, lingua, condizione, gradazione): ognuna col suo prezzo.
// Conti puri, provati in tests/sellGroup.test.mts. Li usano Vendi e i gruppi in vendita.
import type { CardRec, OwnedRec, Variant } from '../db'
import { isFirstEdPrint, lotNoPrice, lotValue, priceFor, printPrice } from './value.ts'

export interface Copy {
  id: string // sempre uguale per lo stesso tipo di copia
  v: Variant
  l?: string // lingua e condizione mancano se non le hai segnate
  c?: string
  grade?: string // «PSA 10»
  fe?: boolean // prima edizione
  pr?: string // stampa speciale (id)
  prLabel?: string
  n: number
  price?: number // di una copia
  noPrice?: boolean // prima edizione senza prezzo: non si propone di venderla
}

export function copiesOf(card: CardRec, o: OwnedRec): Copy[] {
  const out = new Map<string, Copy>()
  const add = (x: Omit<Copy, 'id'>) => {
    if (x.n <= 0) return
    const id = [x.v, x.l, x.c, x.grade, x.fe ? '1ed' : '', x.pr].map((y) => y ?? '').join('|')
    const old = out.get(id)
    if (old) old.n += x.n
    else out.set(id, { id, ...x })
  }
  for (const [key, q] of Object.entries(o.qty)) {
    const v = key as Variant
    let rest = q ?? 0
    for (const lot of o.lots ?? []) {
      if (lot.variant !== v) continue
      const n = Math.min(lot.n, rest)
      rest -= n
      add({ v, l: lot.lang, c: lot.cond, grade: lot.grade && `${lot.grade.by} ${lot.grade.score}`, fe: lot.firstEd || undefined, n, ...(lotNoPrice(card, lot) ? { noPrice: true } : { price: lotValue(card, lot) ?? priceFor(card, v, lot.lang) }) })
    }
    add({ v, n: rest, price: priceFor(card, v) })
  }
  for (const [id, n] of Object.entries(o.prints ?? {})) {
    const p = card.prints?.find((x) => x.id === id)
    const price = printPrice(card, p)
    add({ v: p?.base ?? 'normal', pr: id, prLabel: p?.label, n: n ?? 0, price, ...(price == null && isFirstEdPrint(card, p) ? { noPrice: true } : {}) })
  }
  return [...out.values()].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
}

/** Le copie da vendere quando ne hai di troppo: tieni le migliori (e le prime edizioni senza prezzo), vendi quelle che valgono meno */
export function sparesOf(copies: Copy[], spare: number): Copy[] {
  const out: Copy[] = []
  for (const c of copies.filter((x) => !x.noPrice).sort((a, b) => (a.price ?? 0) - (b.price ?? 0))) {
    const n = Math.min(c.n, spare)
    if (n > 0) out.push({ ...c, n })
    spare -= n
  }
  return out
}
