// Prezzo italiano (stimato) e inglese
import assert from 'node:assert/strict'
import { enPrice, eraOf, isWestKey, itOff, langPrice } from '../src/lib/langPriceCore.ts'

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
const { atLang, fitVariant, fromUs, rawPrice, restate, fullValue, kOf, ownedValue, pairOf, priceFor } = await import('../src/lib/value.ts')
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
// giapponese, prezzo a mano, Magic
assert.equal(priceFor({ ...(card as object), apiId: 'jp-1-2' } as never), 10)
assert.equal(priceFor({ ...(card as object), manualPrice: 3 } as never), 3)
assert.equal(pairOf({ ...(card as object), game: 'magic' } as never), undefined)
// manca nel catalogo italiano ma il set è uscito anche in italiano: due prezzi
assert.ok(pairOf({ ...(card as object), apiId: 'dp4-5', lang: 'en' } as never)!.IT < 10)
// caso vero: Pachirisu holo di Great Encounters, listino 1,68 (copie rovinate), USA 26,52 $, su Cardmarket ~15 € NM inglese
const pachi = { key: 'pokemon:dp4-5', apiId: 'dp4-5', game: 'pokemon', lang: 'en', variants: ['reverse', 'holo'], prices: { holo: 1.68, reverse: 5.23 }, us: { holo: 24.7, reverse: 18.5 } } as never
const pp = pairOf(pachi, 'holo')!
assert.ok(pp.EN > 13 && pp.EN < 18, `${pp.EN}`)
assert.ok(pp.IT < pp.EN)
assert.equal(pairOf(pachi)!.EN, pp.EN)
assert.ok(pairOf(pachi, 'reverse')!.EN < pp.EN)
assert.equal(fromUs(pachi), true)
// Porygon-Z: il catalogo dice anche «normale», ma negli USA c'è solo il prezzo holo
const pory = { ...(pachi as object), apiId: 'dp4-6', variants: ['normal', 'reverse', 'holo'], prices: { normal: 1.66, holo: 1.66, reverse: 5.94 }, usd: 11.62, us: { holo: 10.8, reverse: 16.9 } } as never
assert.ok(pairOf(pory, 'normal')!.EN > 6)
assert.equal(restate(pachi, 1.68), priceFor(pachi, 'reverse') && Math.round(1.68 * (priceFor(pachi, fitVariant(pachi, 'normal'))! / rawPrice(pachi, fitVariant(pachi, 'normal'))!) * 100) / 100)
// carte nuove: resta il listino
assert.equal(enPrice(10, 30, 'sv03-223'), 10)
assert.deepEqual(['dp4-5', 'base1-4', 'ecard2-1', 'ex16-1', 'col1-1', 'bw9-37', '2016xy-1', 'sm115-1', 'swsh1-1', '2021swsh-1', 'me01-1', 'svp-1'].map(eraOf), ['old', 'old', 'old', 'old', 'old', 'mid', 'mid', 'mid', 'new', 'new', 'new', 'new'])
console.log('langPrice ok')
