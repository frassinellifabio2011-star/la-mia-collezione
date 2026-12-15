// «Prova una strategia»: frase, acquisti, risultato e «se la usassi da oggi»
import assert from 'node:assert/strict'
import { backtest, buyIn, ready, rivals, stratParts, turns, whatOf, type Hist, type Strategy } from '../src/lib/strategyCore.ts'

const s: Strategy = { id: '', at: 0, what: 'ir', min: 5, wait: 8, hold: 52, fee: 5, stake: 100 }
const say = (x: Strategy) => stratParts(x).map((p) => p.t).join(' ')
assert.equal(say(s), 'Compro le Illustration Rare che costano almeno 5 € 2 mesi dopo l’uscita del set e le vendo dopo un anno')
assert.equal(say({ ...s, drop: 40, wait: undefined, max: 30 }), 'Compro le Illustration Rare che costano da 5 € a 30 € appena scendono del 40% e le vendo dopo un anno')
assert.equal(whatOf('Special Illustration Rare'), 'sir')
assert.equal(whatOf('Shiny Rare'), 'shiny')
assert.equal(whatOf('Common'), undefined)

const wk = (n: number, from = '2024-06-02') => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 7 * 86400000).toISOString().slice(0, 10))
const line = (f: (i: number) => number | null, n = 100) => Array.from({ length: n }, (_, i) => f(i))
const h: Hist = {
  d: wk(100),
  r: { 1: 'Illustration Rare', 2: 'Illustration Rare', 3: 'Illustration Rare', 4: 'Ultra Rare' },
  c: { 1: line((i) => (i < 30 ? 10 : 20)), 2: line((i) => (i < 30 ? 10 : 5)), 3: line(() => 2), 4: line((i) => (i < 5 ? 20 : 10)) },
}
const rel = '2024-06-01'
const b = buyIn(s, 'a', h, rel)
assert.deepEqual(b.map((x) => [x.num, x.g]), [['1', 1], ['2', -0.5]], 'la carta da 2 resta fuori')
const o = backtest(s, { a: h }, { a: rel })
assert.equal(o.g, 0.25)
assert.equal(Math.round(o.back * 100) / 100, 118.75)
assert.equal(o.win, 1)
assert.equal(o.up, 1)
// in euro la soglia cambia: 10 $ a 0,4 = 4 €
assert.equal(backtest(s, { a: h }, { a: rel }, 0.4).cards.length, 0)
// dopo un calo: compra la prima settimana sotto il 40%, una volta sola
const d = buyIn({ ...s, what: 'ultra', drop: 40, wait: undefined }, 'a', h, rel)
assert.equal(d.length, 1)
assert.equal(d[0].from, 10)
assert.equal(buyIn({ ...s, what: 'top' }, 'a', h, rel).length, 3)

// set recente: non si sa com'è finita; set uscito molto prima dello storico, o con la data sbagliata: fuori
const young: Hist = { ...h, d: wk(40) }
assert.ok(!ready(s, young, rel))
assert.equal(backtest(s, { a: young }, { a: rel }).early, 1)
assert.equal(backtest(s, { a: h, b: h }, { a: '2020-01-01', b: '2026-05-01' }).sets.length, 0)

// da oggi
const now: Hist = { ...h, d: wk(8, '2026-11-01'), c: { 1: line(() => 10, 8), 4: line((i) => (i < 4 ? 20 : 9), 8) } }
const t = turns(s, { n: now }, { n: '2026-11-06' }, '2026-12-25')
assert.deepEqual([t[0].date, t[0].now, t[0].cards.length], ['2027-01-01', false, 1])
assert.ok(turns(s, { n: now }, { n: '2026-11-06' }, '2027-01-05')[0].now)
assert.equal(turns(s, { n: now }, { n: '2026-11-06' }, '2027-01-20').length, 0, 'passato da troppo')
const dr = turns({ ...s, what: 'ultra', drop: 40, wait: undefined }, { n: now }, { n: '2026-11-06' }, '2026-12-25')
assert.ok(dr[0].now && dr[0].cards[0].num === '4')
assert.equal(rivals(s).length, 3)
console.log('OK strategie')
