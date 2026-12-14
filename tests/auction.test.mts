// Quanto offrire all'asta
import assert from 'node:assert/strict'
import { auction } from '../src/lib/auctionCore.ts'

assert.equal(auction({ market: 0, fees: 5, mode: 'tieni' }), undefined)
const a = auction({ market: 118.4, fees: 6.5, mode: 'tieni', oracle: -0.068, oracleChance: 0.64, setPct: 0.99 })!
assert.deepEqual(a.lines.map((l) => l.v), [118.4, -6.5, -4.03, 5.92])
assert.equal(a.max, 113)
assert.equal(a.good, 99)
const b = auction({ market: 100, fees: 5, mode: 'rivendi', setPct: 0.99 })!
assert.equal(b.max, 80) // 100 - 5 - 5 - 10, il set non conta per chi rivende
const c = auction({ market: 9.5, fees: 1.2, mode: 'tieni', oracle: 0.01 })!
assert.equal(c.lines.length, 2) // previsione troppo piccola: non conta
assert.equal(c.max, 8.3)
console.log('OK asta')
