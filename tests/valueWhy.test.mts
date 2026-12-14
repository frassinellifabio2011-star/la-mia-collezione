// Perché è cambiato il valore
import assert from 'node:assert/strict'
import { explain, priceAt, qtyChanges } from '../src/lib/valueWhyCore.ts'

const cards = [
  { k: 'u', name: 'Umbreon', value: 32.2, qty: 1, ratio: 23.1 / 32.2, pThen: 23.1, pNow: 32.2 },
  { k: 'g', name: 'Gengar', value: 21.4, qty: 1, ratio: 18 / 21.4 },
  { k: 'p', name: 'Pikachu', value: 4.8, qty: 2, ratio: 3.1 / 2.4 },
  { k: 'c', name: 'Charizard', value: 25, qty: 1, ratio: 1 },
  { k: 'x', name: 'Comune', value: 0.5, qty: 1, ratio: 0.4 / 0.5 },
]
const events = [{ k: 'c', name: 'Charizard', delta: 1, value: 25, d: '2026-12-10' }]
const w = explain(38.4, cards, events)
assert.equal(w.added, 25)
assert.equal(w.removed, 0)
assert.equal(w.market, 9.1 + 3.4 - 1.4 + 0.1)
assert.deepEqual(w.movers.map((m) => m.k), ['u', 'g', 'p', 'x']) // Charizard è nuova: niente mercato
assert.equal(w.movers[0].amount, 9.1)
assert.equal(w.other, 2.2)
assert.ok(w.topShare! > 0.99)
assert.equal(w.restCount, 1)
// carta già posseduta con una copia in più: il mercato conta solo quella che avevi
const w2 = explain(5, [{ k: 'a', name: 'A', value: 20, qty: 2, ratio: 0.5 }], [{ k: 'a', name: 'A', delta: 1, value: 10, d: '2026-12-10' }])
assert.equal(w2.market, 5)
// carta venduta
assert.equal(explain(-10, [], [{ k: 'b', name: 'B', delta: -1, value: 10, d: '2026-12-11' }]).removed, -10)

assert.equal(priceAt([{ d: '2026-12-01', p: 1 }, { d: '2026-12-08', p: 2 }], '2026-12-07'), 1)
assert.equal(priceAt([{ d: '2026-12-09', p: 3 }], '2026-12-07'), 3)
assert.equal(priceAt([], '2026-12-07'), undefined)
assert.deepEqual(qtyChanges({ a: 1, b: 2 }, { a: 3, c: 1 }), [{ k: 'a', delta: 2 }, { k: 'b', delta: -2 }, { k: 'c', delta: 1 }])
console.log('OK perché è cambiato')
