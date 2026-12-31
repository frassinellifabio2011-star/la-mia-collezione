// «Consigli»: quando dire vendi, aspetta o compra, e quando non dire niente
import assert from 'node:assert/strict'
import { adviseMine, adviseWish, combine, countWords, freshOf, levelOf, markSeen, type Forecast2 } from '../src/lib/adviceCore.ts'

const f = (v: Forecast2['v'], ok = 80, chance = 0.5): Forecast2 => ({ v, right: [ok, 100], chance, target: 8, until: 'marzo' })
const m = (x: object) => adviseMine({ key: 'k', type: 'card', name: 'Prova', sub: '', price: 10, spare: 1, trust: { level: 'ok' }, ...x })
const w = (x: object) => adviseWish({ key: 'k', type: 'card', name: 'Prova', sub: '', price: 10, below: false, trust: { level: 'ok' }, ...x })

// la previsione conta solo se batte il caso
assert.equal(levelOf(f('aspetta', 80, 0.5)), 'forte')
assert.equal(levelOf(f('aspetta', 64, 0.55)), 'discreto')
assert.equal(levelOf(f('aspetta', 80, 0.76)), 'debole')
assert.equal(levelOf({ ...f('aspetta'), right: [10, 12] }), 'debole')
assert.equal(levelOf({ ...f('aspetta'), right: undefined }), 'debole')

// quello che hai
assert.equal(m({}), undefined)
assert.equal(m({ o: f('fermo') }), undefined)
assert.equal(m({ o: f('aspetta') })?.group, 'vendi')
assert.equal(m({ o: f('aspetta', 80, 0.76) }), undefined)
assert.equal(m({ o: f('aspetta'), trust: { level: 'weak', why: 'Prezzo fermo.' } })?.group, 'aspetta')
assert.equal(m({ o: f('aspetta'), price: 2 }), undefined)
assert.equal(m({ o: f('compra') })?.group, 'aspetta')
assert.equal(m({ rise: 40 })?.group, 'vendi')
assert.equal(m({ rise: 40, spare: 0 }), undefined)
assert.equal(m({ rise: 40, tieni: true })?.level, 'debole')
assert.equal(m({ rise: 40, trust: { level: 'check', why: 'Salto.' } })?.group, 'aspetta')
assert.equal(m({ hype: '×3' }), undefined) // l'hype da solo non è una prova
const g = m({ goal: 9, spare: 0, o: f('compra') })!
assert.ok(g.group === 'vendi' && g.told) // il tuo obiettivo vince
assert.equal(m({ goal: 11, spare: 0 }), undefined)

// quello che vuoi
assert.equal(w({ below: true, max: 12 })?.group, 'compra')
assert.match(w({ below: true, max: 12, o: f('aspetta') })!.note!, /se non hai fretta, aspetta/)
assert.equal(w({ o: f('aspetta') })?.group, 'aspetta')
assert.equal(w({ o: f('compra') })?.group, 'compra')
assert.equal(w({ o: f('compra'), max: 5 }), undefined) // costa più di quanto vuoi spendere
assert.equal(w({}), undefined)

// una riga sola per carta, prima i più sicuri; niente = elenco vuoto
const b = { type: 'card' as const, name: 'x', sub: '', price: 5, target: 7, until: 'marzo' }
const list = combine([{ key: 'a', type: 'card', name: 'A', sub: '', price: 10, spare: 1, rise: 30 }], [{ key: 'a', type: 'card', name: 'A', sub: '', price: 10, below: true, max: 12 }], [{ ...b, key: 'c', p: 0.8 }, { ...b, key: 'd', p: 0.5 }])
assert.deepEqual(list.map((x) => x.id), ['compra:deal:c', 'vendi:mine:a'])
assert.deepEqual(combine([], [], []), [])
assert.equal(countWords(list), '1 da vendere, 1 da comprare')

// nuovi e già visti
const now = new Date('2026-12-31T10:00').getTime()
assert.equal(freshOf(list, undefined).length, 2)
const seen = markSeen(list, { vecchio: '2026-01-01', 'vendi:mine:a': '2026-12-30' }, now)!
assert.deepEqual(Object.keys(seen).sort(), ['compra:deal:c', 'vendi:mine:a'])
assert.equal(freshOf(list, seen).length, 0)
assert.equal(markSeen(list, seen, now + 86400000), undefined)
console.log('consigli: ok')
