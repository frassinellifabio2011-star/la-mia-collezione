// Vendi le doppie: prezzi consigliati, netto, lotto
import assert from 'node:assert/strict'
import { DEFAULT_FEES, netOf, planSale, suggestPrice } from '../src/lib/sell.ts'

assert.equal(suggestPrice('cardmarket', 8, 7.5), 7.45, 'appena sotto l’offerta più bassa')
assert.equal(suggestPrice('cardmarket', 8, 1), 7.95, 'offerta più bassa non credibile: si parte dalla tendenza')
assert.equal(suggestPrice('cardmarket', 300, 280), 277.2, 'sopra i 50 €: l’1% sotto')
assert.equal(suggestPrice('cardmarket', 0.2, 0.15), 0.14)
assert.equal(suggestPrice('vinted', 8), 7.6, 'Vinted: un po’ sotto, ai 10 centesimi')
assert.equal(suggestPrice('ebay', 8.37), 8.3)
console.log('OK prezzi consigliati')

assert.equal(netOf(10, DEFAULT_FEES.cardmarket), 9.2) // 10 − 5% − 0,30
assert.equal(netOf(10, DEFAULT_FEES.ebay), 8.55) // 10 − 8% − 0,35 − 0,30
console.log('OK guadagno netto')

const plan = planSale(
  [
    { key: 'a', extra: 2, trend: 8, low: 7.5 },
    { key: 'b', extra: 1, trend: 12, oracleSell: 'tieni', pct90: 0.15 },
    { key: 'c', extra: 3, trend: 0.5 },
    { key: 'd', extra: 1, trend: 2 },
  ],
  'cardmarket',
  DEFAULT_FEES.cardmarket,
)
assert.deepEqual(plan.rows.map((r) => r.verdict), ['vendi', 'tieni', 'lotto', 'lotto'])
assert.equal(plan.lot.copies, 4)
assert.equal(plan.lot.price, 2.91) // (0,49×3 + 1,95) × 0,85
assert.equal(plan.toSell, 6)
assert.equal(plan.kept, 1)
assert.equal(plan.net, 16.02) // 2 × 6,78 + lotto 2,46
console.log('VENDITE OK')
