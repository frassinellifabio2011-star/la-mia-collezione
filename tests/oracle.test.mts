// Oracolo: il modello e le previsioni si comportano in modo sensato
import assert from 'node:assert/strict'
import { buildDay, buildModel, forecastCard, rarityClass, typicalCurve, type Sample } from '../src/lib/oracle.ts'

assert.equal(rarityClass('Rara illustrazione speciale'), 'sir')
assert.equal(rarityClass('Rara illustrazione'), 'ir')
assert.equal(rarityClass('Mega Iper Raro'), 'iper')
assert.equal(rarityClass('Rara doppia'), 'doppia')
assert.equal(rarityClass('Ultrarara'), 'ultra')
assert.equal(rarityClass('Comune'), 'base')
assert.equal(rarityClass('Promo'), undefined)
console.log('OK famiglie di rarità')

// 90 giorni di dati: le SIR scendono nei primi 3 mesi del set, poi salgono; il mercato è fermo
function day(): Sample[] {
  const out: Sample[] = []
  for (let age = 0; age < 730; age += 3) {
    const d = age < 90 ? -0.004 : 0.003
    for (let k = 0; k < 4; k++) out.push({ cls: 'sir', age, d: d + (k - 1.5) * 0.0004, span: 28 })
    for (let k = 0; k < 4; k++) out.push({ cls: 'doppia', age, d: (k - 1.5) * 0.0004, span: 28 })
  }
  return out
}
const days: Record<string, ReturnType<typeof buildDay>> = {}
for (let i = 0; i < 5; i++) days[`2026-0${1 + i}-01`] = buildDay(day())
const m = buildModel(days, 90, '2026-12-02')

const young = forecastCard(m, { price: 100, age: 20, cls: 'sir' })
assert.equal(young.verdict, 'aspetta', 'SIR appena uscita: aspetta')
assert.ok(young.waitDays! > 30 && young.waitDays! < 100, `minimo tra ${young.waitDays} giorni`)
const older = forecastCard(m, { price: 100, age: 200, cls: 'sir' })
assert.equal(older.verdict, 'compra', 'SIR di 7 mesi in salita: compra')
const flat = forecastCard(m, { price: 5, age: 200, cls: 'doppia' })
assert.equal(flat.verdict, 'stabile')
assert.equal(flat.sell, 'stabile')
console.log('OK previsioni: aspetta / compra / stabile')

const c = typicalCurve(m, 'sir')
const low = c.reduce((a, b) => (b.v < a.v ? b : a))
assert.ok(low.age >= 70 && low.age <= 110, `minimo tipico a ${low.age} giorni`)
console.log('ORACOLO OK')
