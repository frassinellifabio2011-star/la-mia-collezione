// Prezzi visti da te: quanto valgono, cosa insegnano, quali controllare
import assert from 'node:assert/strict'
import { enPrice, fromIt, getLearned, groupOf, langPrice, NOTHING, setLearned } from '../src/lib/langPriceCore.ts'
import { daysLeft, learn, pickChecks, seenNm, setSeen, type Seen } from '../src/lib/seenCore.ts'
import { SEED } from '../src/lib/seenSeed.ts'

const now = Date.now()
const DAY = 86400000
const s = (x: Partial<Seen>): Seen => ({ k: 'pokemon:dp4-5', v: 'holo', l: 'EN', c: 'NM', p: 15, s: 'annuncio', t: now, e: 11.7, ...x })

assert.deepEqual(['ecard3-13', 'ecard3-H12', 'ecard1-6', 'ecard1-39', 'ecard3-146', 'dp4-5', 'bw9-37', 'sv03-1'].map((x) => groupOf(x)), ['ecard', 'ecardHolo', 'ecardHolo', 'ecard', 'ecardHolo', 'old', 'mid', undefined])
assert.equal(groupOf('ecard1-6', true), 'ecardRev')

// l'italiano visto dà l'inglese, e viceversa
assert.ok(Math.abs(langPrice(fromIt(27), 'IT') - 27) < 0.02)
setSeen([s({})])
assert.equal(seenNm('pokemon:dp4-5', 'holo', 'EN')!.p, 15)
assert.equal(seenNm('pokemon:dp4-5', 'holo', 'IT')!.p, langPrice(15, 'IT'))
assert.equal(seenNm('pokemon:dp4-5', 'holo', 'IT')!.exact, false)
assert.equal(seenNm('pokemon:dp4-5', 'reverse', 'EN'), undefined)
assert.equal(daysLeft(s({}), now), 60)
setSeen([s({ t: now - 61 * DAY })])
assert.equal(seenNm('pokemon:dp4-5', 'holo', 'EN'), undefined)

// ne servono 3, su carte diverse; una carta conta una volta sola
const three = ['dp4-5', 'dp4-6', 'dp4-7'].map((id, i) => s({ k: `pokemon:${id}`, p: [12, 24, 50][i], e: 10 }))
assert.equal(learn(three.slice(0, 2)).learned.en.old, undefined)
assert.equal(learn([three[0], { ...three[0], c: 'EX' }, three[1]]).learned.en.old, undefined)
assert.equal(learn(three).learned.en.old, 2) // 2,4 di mezzo, ma non oltre il doppio
assert.equal(learn(three.map((x) => ({ ...x, c: 'GD' }))).rows.length, 0)
assert.equal(learn(three.map((x) => ({ ...x, t: now - 400 * DAY }))).rows.length, 0)
// sconto italiano: solo con le due lingue della stessa carta
const pairs = three.flatMap((x) => [{ ...x, p: 10 }, { ...x, l: 'IT' as const, p: 7 }])
assert.ok(Math.abs(learn(pairs).learned.it[1]! - 0.3) < 1e-9)

// i 62 annunci veri del 27–28 dicembre: le stime e-series scendono di circa un terzo, le reverse restano (due carte sole)
assert.equal(SEED.length, 62)
const seed = learn(SEED, Date.UTC(2026, 11, 29)).learned
assert.ok(seed.en.ecard! > 0.55 && seed.en.ecard! < 0.72, `${seed.en.ecard}`)
assert.deepEqual([seed.en.ecardRev, seed.en.ecardHolo, seed.en.old], [undefined, undefined, undefined])
assert.equal(getLearned(), NOTHING)
const before = enPrice(12.9, 61.55, 'ecard2-75')
setLearned(seed)
assert.ok(enPrice(12.9, 61.55, 'ecard2-75') < before * 0.72)
assert.equal(enPrice(12.9, 61.55, 'ecard2-75', false, true), before) // reverse
assert.equal(enPrice(1.68, 24.7, 'dp4-5'), enPrice(1.68, 24.7, 'dp4-5', false, false, NOTHING)) // il Pachirisu non si muove

// valore delle copie
const { lotValue, pairOf, priceFor, ownedValue } = await import('../src/lib/value.ts')
setLearned(NOTHING)
const card = { key: 'pokemon:dp4-5', apiId: 'dp4-5', game: 'pokemon', variants: ['reverse', 'holo'], prices: { holo: 1.68, reverse: 5.23 }, us: { holo: 24.7, reverse: 18.5 } } as never
setSeen([s({}), s({ l: 'IT', c: 'EX', p: 6 })])
assert.deepEqual(pairOf(card), { IT: langPrice(15, 'IT'), EN: 15 })
assert.equal(priceFor(card, 'normal', 'EN'), 15)
assert.equal(lotValue(card, { id: 'a', variant: 'holo', n: 1, lang: 'IT', cond: 'EX' }), 6)
assert.equal(lotValue(card, { id: 'a', variant: 'holo', n: 1, lang: 'EN', cond: 'EX' }), 12.75)
assert.equal(ownedValue(card, { qty: { holo: 1 }, total: 1, lots: [{ id: 'a', variant: 'holo', n: 1, lang: 'IT', cond: 'EX' }] } as never), 6)
assert.equal(priceFor({ ...(card as object), manualPrice: 3 } as never), 3)
setSeen([])

// da controllare: prima dove l'errore pesa di più; quelle sicure mai
const it = (k: string, value: number, level: 'ok' | 'check' | 'weak', us = false) => ({ k: `pokemon:${k}`, value, level, us })
assert.deepEqual(pickChecks([it('sv1-1', 500, 'ok'), it('dp4-5', 40, 'check', true), it('sv1-2', 100, 'check'), it('sv1-3', 100, 'weak'), it('sv1-4', 0.2, 'weak')]).map((x) => x.k.slice(8)), ['sv1-3', 'dp4-5', 'sv1-2'])
console.log('OK prezzi visti')
