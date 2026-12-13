// Futuro della collezione: fasce di previsione sensate
import assert from 'node:assert/strict'
import { bandAt, forecast, moveOf, pastSeries, weekly, type FutItem } from '../src/lib/futureCore.ts'

const day = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)
// carta che sale piano e si muove poco
const steady: FutItem = { key: 'a', name: 'Ferma', value: 100, kind: 'card', pts: Array.from({ length: 30 }, (_, i) => ({ d: day(i * 7), p: 50 * (1 + 0.002 * i) })) }
// carta che va su e giù
const wild: FutItem = { key: 'b', name: 'Matta', value: 150, kind: 'card', pts: Array.from({ length: 30 }, (_, i) => ({ d: day(i * 7), p: i % 2 ? 60 : 40 })) }
const bluray: FutItem = { key: 'c', name: 'Film', value: 20, kind: 'other', pts: [] }

assert.equal(weekly(steady.pts).length, 30, 'un prezzo a settimana')
const ms = moveOf(steady)
const mw = moveOf(wild)
assert.ok(ms.fromData && mw.fromData)
assert.ok(mw.sigma > ms.sigma, 'chi va su e giù ha una fascia più larga')
assert.ok(ms.mu <= 0.01 && ms.mu > 0, 'tendenza prudente')
assert.equal(moveOf(bluray).sigma, 0, 'blu-ray fermi')
assert.equal(moveOf({ ...steady, reprint: true }).mu <= -0.005, true, 'ristampa: tendenza in giù')

const f6 = forecast([steady, wild, bluray], 6)
const f12 = forecast([steady, wild, bluray], 12)
assert.equal(f6.total, 270)
assert.equal(f6.bands.length, 7, 'un punto al mese più oggi')
assert.equal(f6.bands[0].lo90, f6.bands[0].hi90, 'oggi nessuna incertezza')
assert.ok(f6.end.lo90 < f6.end.lo50 && f6.end.lo50 < f6.end.mid && f6.end.mid < f6.end.hi50 && f6.end.hi50 < f6.end.hi90, 'fasce in ordine')
assert.ok(f12.end.hi90 - f12.end.lo90 > f6.end.hi90 - f6.end.lo90, 'più lontano = più incerto')
assert.equal(f6.weights[0].key, 'b', 'chi pesa di più: quella che vale di più')
assert.ok(f6.topShare > 0 && f6.topShare <= 100)
assert.ok(f6.known >= 90, 'quasi tutto il valore ha uno storico')
assert.equal(bandAt([], 6).mid, 0)
assert.equal(forecast([], 6).total, 0)
// valore passato: la carta che oggi vale 100 e prima costava la metà valeva 50
const half: FutItem = { key: 'h', name: 'Metà', value: 100, kind: 'card', pts: [{ d: '2026-01-01', p: 5 }, { d: '2026-03-01', p: 10 }] }
const past = pastSeries([half, bluray], 3, Date.UTC(2026, 3, 1))
assert.equal(past[past.length - 1].v, 120, 'oggi = valore di oggi')
assert.equal(past[0].v, 70, 'tre mesi fa: 50 + il blu-ray fermo a 20')
assert.equal(past[0].t, 0)
console.log('OK futuro della collezione')
