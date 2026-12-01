import assert from 'node:assert/strict'
import { forecast } from '../src/lib/forecast.ts'

const day = (ago: number) => new Date(Date.now() - ago * 86400000).toLocaleDateString('sv-SE')
const series = (f: (i: number) => number, days = 60) => Array.from({ length: days }, (_, i) => ({ d: day(days - 1 - i), p: f(i) }))
let n = 0
const ok = (m: string) => console.log('OK', ++n, m)

// pochi giorni: niente previsione inventata
assert.equal(forecast(series(() => 5, 5))!.advice, 'pochi-dati'); ok('con meno di due settimane non si azzarda')
// sale forte e arriva al massimo: vendi
assert.equal(forecast(series((i) => 5 + i * 0.2))!.advice, 'vendi'); ok('in salita e al massimo: vendi')
// scende: aspetta
{ const f = forecast(series((i) => 20 - i * 0.2))!; assert.equal(f.advice, 'aspetta'); assert.ok(f.in30! < f.now) ; ok('in discesa: aspetta, e la stima è più bassa') }
// era cara, ora è al minimo e ferma: compra
assert.equal(forecast(series((i) => (i < 30 ? 20 - i * 0.5 : 5)))!.advice, 'compra'); ok('al minimo e ferma: compra')
// piatta: stabile
assert.equal(forecast(series(() => 7))!.advice, 'stabile'); ok('prezzo fermo: stabile')
console.log('PREVISIONI OK')
