// I miei mazzi: lettura delle liste, regole, esportazione per TCG Live, categoria del torneo
import assert from 'node:assert/strict'
import { deckCount, deckRules, division, exportLive, isBasicEnergy, parseList, season, type MyDeck } from '../src/lib/deckText.ts'

const list = `Pokémon: 3
2 Dreepy TWM 128
1 Dragapult ex TWM 130

Trainer: 4
4 Ultra Ball MEG 131

Energy: 5
3 Basic {P} Energy SVE 5
2 Fire Energy MEE 10

Total Cards: 12`
const p = parseList(list)
assert.equal(p.length, 5)
assert.deepEqual(p[0], { k: 'p', c: 2, n: 'Dreepy', code: 'TWM', num: '128' })
assert.equal(p[2].k, 't')
assert.equal(p[3].k, 'e')
assert.equal(p[3].n, 'Basic {P} Energy')
// righe di Limitless senza intestazioni e con "x"
const q = parseList('4x Ultra Ball\n* 2 Iono PAL 185')
assert.equal(q[0].c, 4)
assert.equal(q[1].n, 'Iono')
assert.equal(q[1].code, 'PAL')

assert.ok(isBasicEnergy({ k: 'e', n: 'Psychic Energy' }))
assert.ok(isBasicEnergy({ k: 'e', n: 'Basic {R} Energy' }))
assert.ok(!isBasicEnergy({ k: 'e', n: 'Mist Energy' }))

const card = (k: 'p' | 't' | 'e', c: number, n: string, s = '', extra = {}) => ({ k, c, n, s, id: null, ids: [], eur: 0, img: null, ...extra })
const deck: MyDeck = {
  id: 'x',
  name: 'Prova',
  format: 'standard',
  at: 0,
  cards: [card('p', 4, 'Dreepy', 'TWM 128', { base: true, std: true }), card('t', 5, 'Ultra Ball', 'MEG 131', { std: true }), card('e', 51, 'Psychic Energy', 'MEE 13', { b: 1 }), card('t', 1, 'Old Card', 'XY 1', { std: false })],
}
assert.equal(deckCount(deck), 61)
const r = deckRules(deck)
assert.equal(r[0].ok, false)
assert.match(r[0].text, /1 di troppo/)
assert.match(r[1].text, /Ultra Ball/) // 5 copie: troppe
assert.ok(r.some((x) => x.ok && /Pokémon Base/.test(x.text)))
assert.ok(r.some((x) => !x.ok && /Old Card/.test(x.text)))

const out = exportLive(deck)
assert.ok(out.startsWith('Pokémon: 4\n4 Dreepy TWM 128'))
assert.ok(out.includes('Trainer: 6'))
assert.ok(out.endsWith('Total Cards: 61'))

// la lista esportata si rilegge uguale
assert.equal(parseList(out).reduce((a, l) => a + l.c, 0), 61)

const dec = new Date(2026, 11, 9)
assert.equal(season(dec), 2027)
assert.equal(division('01/02/2015', dec), 'Junior')
assert.equal(division('01/02/2014', dec), 'Senior')
assert.equal(division('01/02/2011', dec), 'Senior')
assert.equal(division('01/02/2010', dec), 'Masters')
assert.equal(division('', dec), undefined)
console.log('OK mazzi')
