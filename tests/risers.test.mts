// Carte in salita: niente falsi allarmi da un picco di un giorno
import assert from 'node:assert/strict'
import { riseOf } from '../src/lib/forecast.ts'

const day = (ago: number) => new Date(Date.now() - ago * 86400000).toLocaleDateString('sv-SE')
const series = (f: (ago: number) => number, days = 45) => Array.from({ length: days }, (_, i) => ({ d: day(days - i), p: f(days - i) }))

// salita vera del 40% in un mese
{ const r = riseOf(series((ago) => 10 * Math.exp(0.012 * (45 - ago))), 17); assert.ok(r && r.pct > 25, JSON.stringify(r)); console.log('OK salita vera riconosciuta') }
// un solo giorno di 35 giorni fa molto basso: non deve sembrare una salita
{ const r = riseOf(series((ago) => (ago === 35 ? 3 : 10)), 10); assert.ok(!r || r.pct < 5, JSON.stringify(r)); console.log('OK un prezzo strano di un mese fa non inganna') }
// picco di oggi isolato dopo un mese piatto
{ const r = riseOf(series(() => 10), 16); assert.ok(!r || r.pct < 25, JSON.stringify(r)); console.log('OK un picco di oggi non basta') }
// senza storico: media 7 giorni contro media 30 giorni
{ const r = riseOf([], 20, { avg7: 18, avg30: 12 })!; assert.equal(Math.round(r.pct), 50); console.log('OK senza storico usa le medie Cardmarket') }
console.log('SALITE OK')
