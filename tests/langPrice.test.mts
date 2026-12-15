// Prezzo italiano (stimato) e inglese
import assert from 'node:assert/strict'
import { isWestKey, itOff, langPrice } from '../src/lib/langPriceCore.ts'

assert.equal(langPrice(10, 'EN'), 10)
assert.equal(langPrice(10, 'IT'), 6.4)
assert.equal(langPrice(300, 'IT'), 240)
assert.equal(langPrice(0.02, 'IT'), 0.02)
assert.equal(langPrice(0, 'IT'), 0)
assert.equal(itOff(0.5), 0.34)
// nessun salto: una carta che costa di più in inglese non costa mai meno in italiano
let last = 0
for (let p = 0.02; p < 1000; p *= 1.01) {
  const it = langPrice(p, 'IT')
  assert.ok(it >= last, `scende a ${p}`)
  assert.ok(it <= p)
  last = it
}
assert.equal(isWestKey('pokemon:sv03-223'), true)
assert.equal(isWestKey('pokemon:jp-123-4'), false)
assert.equal(isWestKey('magic:abc'), false)

// valore delle copie: la lingua della copia decide il prezzo, senza lingua vale quella principale (italiano)
const { atLang, fullValue, kOf, ownedValue, pairOf, priceFor } = await import('../src/lib/value.ts')
const card = { key: 'pokemon:x-1', apiId: 'x-1', game: 'pokemon', prices: { normal: 10 }, variants: ['normal'] } as never
const own = (lots: unknown[], n = 1) => ({ qty: { normal: n }, total: n, lots }) as never
assert.equal(priceFor(card), 6.4)
assert.equal(priceFor(card, 'normal', 'EN'), 10)
assert.deepEqual(pairOf(card), { IT: 6.4, EN: 10 })
assert.equal(ownedValue(card, own([])), 6.4)
assert.equal(ownedValue(card, own([{ id: 'a', variant: 'normal', n: 1, lang: 'EN', cond: 'NM' }], 2)), 16.4)
assert.equal(ownedValue(card, own([{ id: 'a', variant: 'normal', n: 1, lang: 'EN', cond: 'EX' }])), 8.5)
assert.equal(fullValue(card, own([{ id: 'a', variant: 'normal', n: 1, lang: 'EN', cond: 'EX' }])), 10)
assert.equal(atLang('EN', () => ownedValue(card, own([]))), 10)
assert.equal(atLang('raw', () => ownedValue(card, own([{ id: 'a', variant: 'normal', n: 1, lang: 'IT' }]))), 10)
assert.ok(Math.abs(kOf(card) - 0.64) < 1e-9)
// solo inglese, giapponese, prezzo a mano, Magic
assert.deepEqual(pairOf({ ...(card as object), lang: 'en' } as never), { EN: 10 })
assert.equal(priceFor({ ...(card as object), lang: 'en' } as never), 10)
assert.equal(priceFor({ ...(card as object), apiId: 'jp-1-2' } as never), 10)
assert.equal(priceFor({ ...(card as object), manualPrice: 3 } as never), 3)
assert.equal(pairOf({ ...(card as object), game: 'magic' } as never), undefined)
console.log('langPrice ok')
