// Oracolo: il modello e le previsioni si comportano in modo sensato
import assert from 'node:assert/strict'
import { buildDay, buildModel, fitRidge, forecastCard, nameKey, predictLearned, rarityClass, score, trustOf, typicalCurve, type Sample } from '../src/lib/oracle.ts'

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
// effetto del set: le carte del set "caldo" salgono più delle altre della stessa età
{
  const ss: Sample[] = []
  for (let age = 100; age < 400; age += 5)
    for (let k = 0; k < 6; k++) ss.push({ cls: 'ir', age, d: (k % 2 ? 0.004 : -0.001) + (k - 2.5) * 0.0001, span: 28, set: k % 2 ? 'caldo' : 'freddo' })
  const dd: Record<string, ReturnType<typeof buildDay>> = {}
  for (let i = 0; i < 10; i++) dd[`2026-02-${10 + i}`] = buildDay(ss)
  const mm = buildModel(dd, 90, '2026-12-02')
  assert.ok(mm.setFx!.caldo[1] > 0 && mm.setFx!.freddo[1] < 0, JSON.stringify(mm.setFx))
  const hot = forecastCard(mm, { price: 10, age: 200, cls: 'ir', set: 'caldo' })
  const cold = forecastCard(mm, { price: 10, age: 200, cls: 'ir', set: 'freddo' })
  assert.ok(hot.pct90 > cold.pct90, 'il set caldo è previsto più in salita')
  console.log('OK effetto del set')
}

// verifica: chi prevede bene ha bravura positiva, chi sbaglia negativa; la fiducia segue
{
  const good = score(Array.from({ length: 300 }, (_, i) => { const real = Math.sin(i) * 0.1; return { pred: real * 0.8, real } }))
  const bad = score(Array.from({ length: 300 }, (_, i) => { const real = Math.sin(i) * 0.1; return { pred: -real, real } }))
  assert.ok(good.skill > 0.5 && good.hit > 0.9, JSON.stringify(good))
  assert.ok(bad.skill < 0 && bad.hit < 0.1, JSON.stringify(bad))
  assert.ok(trustOf({ ...m, accuracy: good }) > 1 && trustOf({ ...m, accuracy: bad }) < 0.5)
  assert.equal(trustOf(m), 1, 'senza verifica: fiducia normale')
  console.log('OK verifica delle previsioni e fiducia')
}
// personaggio dal nome della carta
assert.equal(nameKey('Mega Charizard X-ex'), 'charizard')
assert.equal(nameKey('Charizard-ex'), 'charizard')
assert.equal(nameKey('Umbreon VMAX'), 'umbreon')
assert.equal(nameKey('Pikachu di Ash'), 'pikachu')
console.log('OK personaggi')

// ritorno alla media: schizzata sopra la media → prevista in calo; crollata → in risalita
{
  const up = forecastCard(m, { price: 10, age: 200, cls: 'doppia', dev: 0.3 })
  const down = forecastCard(m, { price: 10, age: 200, cls: 'doppia', dev: -0.3 })
  const flat = forecastCard(m, { price: 10, age: 200, cls: 'doppia' })
  assert.ok(up.pct90 < flat.pct90 && down.pct90 > flat.pct90, `${up.pct90} ${flat.pct90} ${down.pct90}`)
  // poche vendite: fascia più larga
  const thin = forecastCard(m, { price: 10, age: 200, cls: 'doppia', spread: 0.6 })
  const w = (f: typeof flat) => f.curve[8].hi / f.curve[8].lo
  assert.ok(w(thin) > w(flat), 'fascia più larga per le carte poco vendute')
  console.log('OK ritorno alla media e carte poco vendute')
}

// il modello che impara ritrova una regola nascosta: y = −0,3·scarto + 0,05·Natale
{
  const X: number[][] = []
  const y: number[] = []
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  for (let i = 0; i < 3000; i++) {
    const dev = rnd() - 0.5
    const xmas = rnd() < 0.2 ? 1 : 0
    const noise = (rnd() - 0.5) * 0.05
    X.push([dev, xmas, rnd()])
    y.push(-0.3 * dev + 0.05 * xmas + noise)
  }
  const L = fitRidge(X, y, 1)
  const p = (dev: number, xmas: number) => predictLearned(L, [dev, xmas, 0.5])
  assert.ok(Math.abs(p(0.2, 0) - p(0, 0) - -0.06) < 0.01, 'scarto')
  assert.ok(Math.abs(p(0, 1) - p(0, 0) - 0.05) < 0.01, 'Natale')
  console.log('OK il modello che impara ritrova la regola')
  // con un modello attivo la previsione a 28 giorni si sposta verso la sua
  const withL = forecastCard({ ...m, learned: { features: [], mean: [], sd: [], beta: [], intercept: 0, n: 5000, skill: 0.2, rulesSkill: 0.05, weight: 0.8 } }, { price: 10, age: 200, cls: 'doppia', learned28: Math.log(1.2) })
  const at28 = withL.curve.find((c) => c.t === 28)!.e
  assert.ok(at28 > 11, `previsione a 28 giorni ${at28}`)
  console.log('OK la previsione segue il modello quando se lo merita')
}
console.log('ORACOLO OK')
