// Valuta un blocco
import assert from 'node:assert/strict'
import { blockValue, gridCells, splitPaid } from '../src/lib/blockCore.ts'

const items = [{ price: 100 }, { price: 20, have: true }, { price: 4 }, ...Array.from({ length: 40 }, () => ({ price: 0.5 })), {}]
const b = blockValue(items)
assert.equal(b.n, 44)
assert.equal(b.market, 144)
assert.equal(b.good, 3)
assert.equal(b.goodValue, 124)
assert.equal(b.bulk, 20)
assert.equal(b.missing, 2)
assert.equal(b.have, 1)
assert.equal(b.noPrice, 1)
assert.equal(b.max, 110) // 105,4 + 6 = 111,4 → 110
assert.equal(b.offer, 90) // 93,5 → 90
assert.equal(blockValue([{ price: 2 }, { price: 2 }]).max, 1)

const s = splitPaid(100, [60, 30, 10, undefined])
assert.deepEqual(s, [60, 30, 10, 0])
assert.equal(splitPaid(10, [1, 1, 1]).reduce((a, x) => a + x, 0), 10)
assert.deepEqual(splitPaid(9, [undefined, undefined, undefined]), [3, 3, 3])

const g = gridCells()
assert.equal(g.length, 9)
assert.ok(g.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9))
console.log('OK blocco')
