// Chiedi alla collezione: le domande semplici, senza intelligenza artificiale
import assert from 'node:assert/strict'
import { aiContext, answer, type AskSnap } from '../src/lib/askCore.ts'

const snap: AskSnap = {
  at: 0,
  total: 431.5,
  cards: [
    { k: 'a', name: 'Gengar ex', num: '104', set: 'neb', n: 1, p: 24.9, p30: 22.2 },
    { k: 'b', name: 'Gengar VMAX', num: '157', set: 'fus', n: 1, p: 61 },
    { k: 'c', name: 'Gengar', num: '094', set: 's151', n: 2, p: 3.5 },
    { k: 'd', name: 'Charizard ex', num: '199', set: 's151', n: 1, p: 118.4, p30: 104 },
    { k: 'e', name: 'Pikachu', num: '025', set: 's151', n: 3, p: 0.5 },
  ],
  sets: [
    { k: 's151', name: 'Scarlatto e Violetto 151', have: 184, total: 207, missing: [{ name: 'Mew ex', num: '205', p: 210 }] },
    { k: 'neb', name: 'Nebbie Splendenti', have: 12, total: 91, missing: [] },
    { k: 'fus', name: 'Colpo Fusione', have: 3, total: 264, missing: [] },
  ],
  spent: { month: 40, year: 310 },
}

let a = answer('quali carte di Gengar ho e quanto valgono?', snap)
assert.equal(a.kind, 'cards')
assert.match(a.text, /4 carte di Gengar/)
assert.match(a.text, /92,90 €/)
assert.equal(a.items[0].name, 'Gengar VMAX', 'prima la più preziosa')

a = answer('Quanto vale il mio Charizard?', snap)
assert.match(a.text, /Charizard ex/)
assert.match(a.text, /118,40 €/)
assert.match(a.text, /\+14%/)

a = answer('cosa mi manca di 151?', snap)
assert.equal(a.kind, 'missing')
assert.match(a.text, /23 su 207/)
assert.equal(a.items[0].name, 'Mew ex')

a = answer('quanto vale la mia collezione', snap)
assert.equal(a.kind, 'total')
assert.match(a.text, /431,50 €/)

a = answer('quante carte ho?', snap)
assert.equal(a.kind, 'count')
assert.match(a.text, /8 carte/)

a = answer('le 3 più care', snap)
assert.equal(a.kind, 'top')
assert.equal(a.items.length, 3)
assert.equal(a.items[0].name, 'Charizard ex')

a = answer('quali sono salite?', snap)
assert.equal(a.kind, 'risers')
assert.equal(a.items[0].name, 'Charizard ex')

a = answer('quanto ho speso quest anno', snap)
assert.match(a.text, /310,00 €/)

a = answer('nebbie splendenti', snap)
assert.match(a.text, /12 carte diverse su 91/)

a = answer('Mewtwo', snap)
assert.equal(a.kind, 'unknown')
assert.match(a.text, /Non trovo/)

a = answer('che mazzo mi consigli per un torneo?', snap)
assert.equal(a.kind, 'unknown')
assert.equal(a.text, '', 'domanda libera: serve l’intelligenza artificiale')

const ctx = aiContext('che ne pensi del mio Gengar?', snap, 3)
assert.equal(ctx.carte.length, 3)
assert.ok(ctx.carte.some((c) => c.nome.startsWith('Gengar')))
console.log('OK chiedi alla collezione')

// il bot usa una copia in JavaScript: deve essere uguale (node scripts/bot-core.mjs)
const bot = await import('../servizi/bot/api/_core.mjs')
for (const q of ['quali carte di Gengar ho?', 'cosa mi manca di 151', 'le 3 più care', 'quanto vale la mia collezione']) assert.deepEqual(bot.answer(q, snap), answer(q, snap), `il bot risponde diverso a «${q}»: rilancia node scripts/bot-core.mjs`)
console.log('OK il bot ha lo stesso motore')
