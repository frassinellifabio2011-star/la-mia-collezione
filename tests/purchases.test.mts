// Pagella dei tuoi acquisti
import assert from 'node:assert/strict'
import { overPct, pctLabel, report, type Purchase } from '../src/lib/purchasesCore.ts'

assert.equal(report([]), undefined)
const list: Purchase[] = [
  { id: 'a', k: 'c1', n: 1, p: 110, w: 'fiera', d: '2026-12-01', m: 100 },
  { id: 'b', k: 'c2', n: 2, p: 18, w: 'cardmarket', d: '2026-11-20', m: 10 },
  { id: 'c', k: 'c3', n: 1, p: 30, w: 'fiera', d: '2026-12-10', m: 20 },
  { id: 'd', k: 'c4', n: 1, p: 5, w: 'scambio', d: '2026-12-12' }, // senza mercato: fuori
]
const r = report(list)!
assert.equal(r.n, 3)
assert.equal(r.paid, 158)
assert.equal(r.market, 140)
assert.equal(pctLabel(r.pct), '+13%')
assert.equal(r.since, '2026-11-20')
assert.deepEqual(r.byWhere.map((x) => [x.w, x.n, pctLabel(x.pct)]), [['fiera', 2, '+17%'], ['cardmarket', 1, '−10%']])
assert.deepEqual(r.best.map((x) => x.k), ['c2'])
assert.deepEqual(r.worst.map((x) => x.k), ['c3', 'c1'])
assert.equal(pctLabel(overPct(100, 100)), '0%')
console.log('OK pagella acquisti')
