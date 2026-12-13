// Sigillati: storico unito, prezzo di negozio, desideri, grafico degli investimenti
import assert from 'node:assert/strict'
import { extremes, investSeries, mergeHistory, shopPrice, since, whenLabel, wishState } from '../src/lib/sealedCore.ts'

// ---------- storico: la parte americana si aggancia al primo prezzo Cardmarket ----------
const cm = { d: ['2026-12-10', '2026-12-11'], c: { '5': [100, 90] } }
const us = { d: ['2026-11-01', '2026-11-08', '2026-12-06', '2026-12-13'], c: { '77': [50, 60, 80, 75] } }
const h = mergeHistory(cm, 5, us, 77)
assert.deepEqual(
  h.map((x) => [x.d, x.p, !!x.us]),
  [
    ['2026-11-01', 62.5, true],
    ['2026-11-08', 75, true],
    ['2026-12-06', 100, true],
    ['2026-12-10', 100, false],
    ['2026-12-11', 90, false],
  ],
)
// senza storico americano: solo Cardmarket, più il prezzo di oggi
assert.deepEqual(mergeHistory(cm, 5, undefined, undefined, { d: '2026-12-12', p: 88 }).map((x) => x.p), [100, 90, 88])
// senza Cardmarket: aggancio al prezzo di oggi
assert.deepEqual(mergeHistory(undefined, 5, us, 77, { d: '2026-12-13', p: 150 }).map((x) => x.p), [100, 120, 160, 150])
// prodotto sconosciuto
assert.deepEqual(mergeHistory(cm, 9, us, 77), [])
console.log('OK storico sigillati')

const ex = extremes(h)!
assert.equal(ex.max.p, 100)
assert.equal(ex.min.d, '2026-11-01')
assert.equal(since(h, '2026-12-11').length, 2) // almeno due punti
assert.equal(whenLabel('2026-04-03', new Date('2026-12-13T10:00:00')), 'aprile')
assert.equal(whenLabel('2025-04-03', new Date('2026-12-13T10:00:00')), 'aprile 2025')
assert.equal(whenLabel('2026-12-13', new Date('2026-12-13T10:00:00')), 'oggi')

// ---------- prezzo di negozio ----------
assert.equal(shopPrice('Journey Together Elite Trainer Box'), 55)
assert.equal(shopPrice('Prismatic Evolutions Pokémon Center Elite Trainer Box'), 70)
assert.equal(shopPrice('Destined Rivals Booster Box'), 200)
assert.equal(shopPrice('151 Booster Bundle'), 35)
assert.equal(shopPrice('Mega Evolution Mini Tin'), 12)
assert.equal(shopPrice('Prismatic Evolutions 10 Elite Trainer Box Case'), undefined)
console.log('OK prezzo di negozio')

// ---------- desideri ----------
assert.deepEqual(wishState(142, { target: 150 }), { kind: 'under', by: 8 })
assert.deepEqual(wishState(46.9, { target: 45, shop: 55 }), { kind: 'shop' })
assert.deepEqual(wishState(41.5, { target: 35 }), { kind: 'missing', by: 6.5 })
assert.deepEqual(wishState(undefined, { target: 35 }), { kind: 'none' })
assert.deepEqual(wishState(60, {}), { kind: 'none' })
console.log('OK desideri sigillati')

// ---------- grafico degli investimenti ----------
const s = investSeries(
  [
    { at: '2026-12-01', n: 2, paid: 100, each: 60, pts: [{ d: '2026-12-01', p: 50 }, { d: '2026-12-05', p: 55 }] },
    { at: '2026-12-05', n: 1, paid: 20, each: 30, pts: [] },
  ],
  '2026-12-07',
)
assert.equal(s[0].d, '2026-12-01')
assert.deepEqual(s[0], { d: '2026-12-01', value: 100, spent: 100 })
assert.deepEqual(s.find((x) => x.d === '2026-12-05'), { d: '2026-12-05', value: 140, spent: 120 })
assert.deepEqual(s[s.length - 1], { d: '2026-12-07', value: 150, spent: 120 })
assert.deepEqual(investSeries([], '2026-12-07'), [])
console.log('OK grafico investimenti')
