// Annunci italiani controllati a mano su Cardmarket il 27 e 28 dicembre 2026 (l'offerta più bassa per condizione).
// Entrano una volta sola tra i «prezzi visti»: valgono 60 giorni e insegnano le stime di Expedition, Aquapolis e Skyridge.
import type { Seen } from './seenCore.ts'

// carta, versione, stima inglese Near Mint di quel giorno, giorno, prezzi per condizione
const ROWS: [string, string, number, number, Record<string, number>][] = [
  ['ecard3-54', 'normal', 40.01, 28, { LP: 3.4, GD: 4, EX: 4 }],
  ['ecard3-84', 'normal', 185.89, 28, { LP: 40, GD: 40, EX: 87, NM: 85 }],
  ['ecard3-75', 'normal', 69.21, 28, { LP: 16, GD: 15, EX: 28, NM: 27 }],
  ['ecard3-100', 'normal', 113.56, 28, { LP: 10, GD: 15, EX: 35, NM: 45 }],
  ['ecard3-33', 'normal', 63.06, 28, { LP: 10, GD: 18, EX: 21, NM: 40 }],
  ['ecard3-51', 'normal', 79.68, 28, { LP: 30, GD: 23, EX: 39, NM: 35 }],
  ['ecard3-13', 'normal', 36.23, 28, { GD: 5.5, EX: 6, NM: 40 }],
  ['ecard3-21', 'normal', 44.33, 28, { PO: 2, PL: 6, LP: 7, GD: 7.5, EX: 9.5 }],
  ['ecard3-94', 'normal', 24.91, 28, { EX: 11.9 }],
  ['ecard2-75', 'normal', 39.86, 27, { PL: 6, LP: 4, GD: 9, EX: 11.9, NM: 15 }],
  ['ecard2-41', 'normal', 174.33, 27, { PO: 26, PL: 40, LP: 40, GD: 39, EX: 50 }],
  ['ecard2-H09', 'holo', 261.6, 27, { PO: 75, PL: 99, LP: 130 }],
  ['ecard2-11', 'reverse', 102.67, 28, { PL: 30, LP: 49.9, GD: 60 }],
  ['ecard2-98', 'normal', 5.23, 28, { EX: 7 }],
  ['ecard1-124', 'normal', 18.75, 27, { EX: 3, NM: 13.5 }],
  ['ecard1-118', 'normal', 26.56, 28, { EX: 8.99, NM: 11 }],
  ['ecard1-67', 'normal', 22.58, 28, { PO: 2, PL: 5, LP: 5, GD: 6, EX: 9.9 }],
  ['ecard1-67', 'reverse', 71.97, 28, { PO: 6, LP: 10, GD: 15, EX: 25 }],
]
export const SEED: Seen[] = ROWS.flatMap(([id, v, e, day, o]) => Object.entries(o).map(([c, p]): Seen => ({ k: `pokemon:${id}`, v, l: 'IT', c, p, s: 'annuncio', t: Date.UTC(2026, 11, day, 12), e })))
