// Oracolo 2, motivi: riconosce le situazioni della carta e dice "su", "giù" o niente solo in base al passato
import assert from 'node:assert/strict'
import { sigEffect, signals, type SigTable } from '../src/lib/oracle2Signals.ts'

const flat = (v: number, n: number) => Array.from({ length: n }, () => v)
// scesa del 25% nell'ultimo mese, set giovane in discesa, la più cara del set
const a = signals({ p: [...flat(10, 20), 10, 9.5, 9, 8, 7.5], ageW: 30, setM13: -0.12, sinceNewW: 10, rankIn: 0 })
assert.ok(a.giu1m && a.giu1m < -0.2, 'scesa nell’ultimo mese')
assert.ok(a.setGiu && a.giovane != null && a.regina != null)
assert.equal(a.sottoMax, undefined, 'se sta scendendo forte non diciamo anche "sotto il massimo"')
// ferma da 3 mesi, set vecchio
const b = signals({ p: flat(20, 60), ageW: 300, setM13: 0, sinceNewW: 10, rankIn: 0.5 })
assert.ok(b.fermo != null && b.vecchio != null)
assert.equal(b.su1m ?? b.giu1m ?? b.regina, undefined)
// al massimo dell'anno dopo una salita lenta
const c = signals({ p: [...Array.from({ length: 53 }, (_, i) => 10 + i * 0.1)], ageW: 120, setM13: 0.02, sinceNewW: 10, rankIn: 0.3 })
assert.ok(c.alMax != null && c.pianoSu != null)
console.log('OK riconosce le situazioni')

const t: SigTable = {
  base: { all: [10000, 5700, 1900], ultra: [2000, 1000, 500] },
  s: {
    nuovo: { all: [2500, 575, 1625] },
    su1m: { all: [16000, 9800, 3700] },
    alMax: { all: [5000, 3300, 650], ultra: [100, 90, 2] },
    raro: { all: [50, 50, 0] },
  },
}
assert.equal(sigEffect(t, 'nuovo', 'base')?.dir, 'giu')
assert.equal(sigEffect(t, 'su1m', 'base'), undefined, 'non cambia niente: non si dice')
assert.equal(sigEffect(t, 'alMax', 'ultra')?.n, 5000, 'pochi casi per la rarità: si usano tutte le carte')
assert.equal(sigEffect(t, 'alMax', 'ultra')?.dir, 'su')
assert.equal(sigEffect(t, 'raro', 'base'), undefined, 'troppo pochi casi')
console.log('OK su, giù o niente')
