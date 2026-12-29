// Piano del mese: budget senza doppi conteggi e costo con la spedizione
import assert from 'node:assert/strict'
import { buyCost, maxPrice, planMoney, worthIt } from '../src/lib/planCore.ts'

// 9 € + 5% + 0,70 + 2,59
assert.equal(buyCost(9), 12.74)
assert.equal(buyCost(0), 3.29)

for (const b of [5, 12.74, 20, 28.23, 100]) {
  const p = maxPrice(b)
  assert.ok(buyCost(p) <= b, `${p} € sta in ${b} €`)
  assert.ok(buyCost(p + 0.02) > b, `${p} € è il massimo per ${b} €`)
}
assert.equal(maxPrice(2), 0, 'il budget non copre nemmeno la spedizione')

// prima dell'acquisto: niente speso, 12,74 da spendere
const todo = planMoney([], [{ eur: 9, done: false }], 0)
assert.deepEqual(todo, { income: 0, spend: 12.74, total: 12.74 })
// dopo: il pagato è già nel mese e non si conta due volte
const done = planMoney([], [{ eur: 9, done: true }], 12.74)
assert.deepEqual(done, { income: 0, spend: 0, total: 12.74 })
// uno fatto e uno no
assert.equal(planMoney([], [{ eur: 9, done: true }, { eur: 5, done: false }], 12.74).total, 21.28)
// le vendite fatte non sono più da incassare
assert.equal(planMoney([{ net: 10, done: true }, { net: 4.5, done: false }], [], 0).income, 4.5)
// 9 € diventano 12,74: a 11,70 si perde, a 13,10 si recupera
assert.equal(worthIt(9, 11.7), false)
assert.equal(worthIt(9, 13.04), false, 'in pari non basta')
assert.equal(worthIt(9, 13.1), true)
console.log('OK piano del mese')
