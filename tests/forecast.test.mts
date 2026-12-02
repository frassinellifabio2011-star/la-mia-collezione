import assert from 'node:assert/strict'
import { forecast, ownMomentum } from '../src/lib/forecast.ts'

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
// un solo giorno con un prezzo sbagliato (×5) non deve cambiare niente
{ const f = forecast(series((i) => (i === 50 ? 35 : 7)), 7)!; assert.equal(f.advice, 'stabile'); assert.ok(f.max < 10, 'il picco non diventa il massimo dell\'anno'); ok('un picco isolato non inganna') }
// prezzo che balla molto senza direzione: niente tendenza inventata
{ const f = forecast(series((i) => 10 * (1 + 0.15 * Math.sin(i * 2.1) + 0.12 * Math.cos(i * 3.7))))!; assert.equal(f.significant, false); assert.notEqual(f.advice, 'vendi'); assert.notEqual(f.advice, 'aspetta'); ok('rumore senza direzione: nessuna tendenza') }
// salita costante del 20% al mese: tendenza vera, stimata bene
{ const f = forecast(series((i) => 10 * Math.exp((0.2 / 30) * i)))!; assert.ok(f.significant); assert.ok(Math.abs(f.trend30! - 22.1) < 2, `trend ${f.trend30}`); ok('salita costante misurata giusta') }
// slancio proprio per l'Oracolo
{ const m = ownMomentum(series((i) => 10 * Math.exp(-0.005 * i), 40))!; assert.ok(m.d < 0 && m.w > 0.3, JSON.stringify(m)); assert.equal(ownMomentum(series(() => 5, 40)), undefined); ok('slancio proprio solo se c\'è una tendenza') }
console.log('PREVISIONI OK')
