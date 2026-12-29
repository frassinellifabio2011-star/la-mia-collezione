// Per rivendere: soldi da spendere, divisione degli incassi e file per le note
import assert from 'node:assert/strict'
import { flipCsv, flipView, readEuro, splitIncome, splitPurchase, type Flip } from '../src/lib/flipCore.ts'

assert.deepEqual(splitPurchase('Eevee Skyridge 54, Eevee Aquapolis 75', 8.77), [{ name: 'Eevee Skyridge 54', paid: 4.39 }, { name: 'Eevee Aquapolis 75', paid: 4.38 }])
assert.deepEqual(splitPurchase('Uno,\n due ,, tre', 10).map((x) => x.paid), [3.34, 3.33, 3.33])
for (const x of [11, 7, 0.01, 2.25, 33.33]) {
  const s = splitIncome(x)
  assert.equal(Math.round((s.cards + s.savings + s.me) * 100), Math.round(x * 100), `${x} € divisi tornano`)
}
assert.equal(readEuro('8,77 €'), 8.77)
assert.equal(readEuro('8.5'), 8.5)
for (const x of ['', 'otto', '-3', '1,2,3']) assert.equal(readEuro(x), undefined, x)

const eevee: Flip = { id: 'a', name: 'Eevee', n: 1, paid: 4.39, bought: '2026-12-28', boughtTs: 100 }
const list: Flip[] = [
  eevee, // comprato prima di scrivere quanto c'è: non si toglie di nuovo
  { id: 'b', name: 'Squirtle', n: 1, paid: 8, bought: '2027-01-04', boughtTs: 300, got: 13, sold: '2027-01-10', soldTs: 400 },
  { id: 'c', name: 'Disney; "Cel"', n: 6, got: 7, sold: '2027-01-02', soldTs: 250 },
  { id: 'd', name: 'Vecchia', n: 1, got: 100, sold: '2026-12-20', soldTs: 50 },
]
const v = flipView(list, { start: { eur: 28.23, ts: 200 } }, '2027-01')
assert.deepEqual(v.stock.map((f) => f.id), ['a'])
assert.equal(v.count, 7, '6 Disney + 1 Squirtle')
assert.equal(v.income, 20)
assert.equal(v.left, 30.23, '28,23 − 8 + 6,50 + 3,50')
assert.equal(v.gain, 5, 'solo Squirtle: delle Disney non si sa il costo')
assert.deepEqual(v.sold.map((f) => f.id), ['b', 'c'])
assert.equal(flipView(list, {}, '2027-01').left, undefined, 'finché non lo scrivi non si inventa')

const csv = flipCsv(list).split('\r\n')
assert.equal(csv.length, 5)
assert.ok(csv.includes('c;"Disney; ""Cel""";6;;;2027-01-02;7,00;mia'))
assert.ok(csv.includes('a;Eevee;1;2026-12-28;4,39;;;comprata'))
console.log('OK per rivendere')
