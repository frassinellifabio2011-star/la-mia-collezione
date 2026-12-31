// Quanto pagare al massimo: «Mi conviene?» e «Quanto offrire»
import assert from 'node:assert/strict'
import { costsOf, keep, lotWorth, maxFor, readPct, resale, totalFor, VINTED_SHIP } from '../src/lib/buyCore.ts'

const vinted = costsOf('vinted', VINTED_SHIP)
const fiera = costsOf('fiera', 2.59) // in fiera la spedizione non conta mai
assert.deepEqual(fiera, { pct: 0, fixed: 0 })
assert.equal(totalFor(12, vinted), 15.89)

// l'esempio dei disegni: la più bassa è 20 €, su Vinted ne chiedono 12
const a = resale(20, 12, vinted)
assert.deepEqual(a, { id: 'meno', budget: 13, max: 9.24, total: 15.89, gain: 3.81 })
assert.equal(resale(20, 9.24, vinted).id, 'si')
assert.equal(resale(20, 9.25, vinted).id, 'meno')
assert.equal(resale(20, 20, vinted).id, 'no') // costa più della più bassa
assert.equal(resale(20, undefined, vinted).id, 'scrivi')
assert.equal(resale(4, 1, vinted).max, 0) // i costi mangiano tutto
assert.equal(resale(4, 1, vinted).id, 'no')
assert.equal(resale(20, 13, fiera).id, 'si')
assert.equal(resale(20, 13, fiera, 50).id, 'meno')

// il massimo, costi compresi, non supera mai la cifra
for (let low = 1; low < 200; low += 0.37) {
  const r = resale(low, undefined, vinted)
  if (r.max > 0) assert.ok(totalFor(r.max, vinted) <= r.budget + 0.0051, String(low))
}
assert.equal(maxFor(8, costsOf('altro', 0)), 8)

// per la collezione
assert.equal(keep(20, 12, fiera).id, 'great')
assert.equal(keep(20, 12, vinted).id, 'great') // 15,89 su 20
assert.equal(keep(20, 18, fiera).id, 'good')
assert.equal(keep(20, 22, fiera).id, 'fair')
assert.equal(keep(20, 24, fiera).id, 'bad')
assert.equal(keep(20, 1, fiera).max, 17)

// lotti: solo lì le carte sotto 1 € contano la metà
assert.equal(lotWorth([{ value: 0.5, qty: 1 }]), 0.5)
assert.equal(lotWorth([{ value: 0.5, qty: 4 }]), 1)
assert.equal(lotWorth([{ value: 40, qty: 1 }, { value: 0.5, qty: 1 }]), 40.25)

assert.equal(readPct(undefined), 65)
assert.equal(readPct(70), 70)
assert.equal(readPct(5), 65)
console.log('OK quanto pagare')
