// Acquisti scritti al bot di Telegram
import assert from 'node:assert/strict'
import { isBuy, parseBuy } from '../src/lib/buyMsg.ts'

assert.deepEqual(parseBuy('comprato Charizard 199 a 25€ in fiera'), { q: 'Charizard 199', p: 25, n: 1, w: 'fiera' })
assert.deepEqual(parseBuy('Ho comprato 2 Pikachu 151 a 12,50 su Cardmarket'), { q: 'Pikachu 151', p: 12.5, n: 2, w: 'cardmarket' })
assert.deepEqual(parseBuy('presa Umbreon 161/131 30 euro vinted'), { q: 'Umbreon 161/131', p: 30, n: 1, w: 'online' })
assert.deepEqual(parseBuy('Comprata una Eevee 3x per €9'), { q: 'Eevee', p: 9, n: 3 })
assert.deepEqual(parseBuy('comprato Charizard 199'), { q: 'Charizard 199', n: 1 }) // il numero nudo non è un prezzo
assert.deepEqual(parseBuy('comprato'), { q: '', n: 1 })
assert.equal(parseBuy('quanto vale il mio Charizard?'), undefined)
assert.equal(isBuy('prese 3 carte a 5€'), true)
assert.equal(isBuy('presentami le più care'), false)
// foto con didascalia
assert.deepEqual(parseBuy('25€ fiera', true), { q: '', p: 25, n: 1, w: 'fiera' })
assert.deepEqual(parseBuy('2x 8,50 negozio', true), { q: '', p: 8.5, n: 2, w: 'negozio' })
assert.equal(parseBuy('guarda che bella', true), undefined)
console.log('OK acquisti dal bot')
