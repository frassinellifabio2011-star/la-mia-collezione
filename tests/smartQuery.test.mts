// Ricerca "come parli": filtri capiti dal testo e suggerimenti
import assert from 'node:assert/strict'
import { applySuggestion, parseSmart, passes, suggest, withoutPart } from '../src/lib/smartQuery.ts'

let n = 0
const ok = (m: string) => console.log('OK', ++n, m)
const kinds = (t: string) => parseSmart(t).parts.map((p) => p.label)

{
  const q = parseSmart('chari rev sotto 5')
  assert.equal(q.name, 'chari')
  assert.deepEqual(kinds('chari rev sotto 5'), ['reverse', 'sotto 5 €'])
  assert.equal(withoutPart(q, q.parts[0]), 'chari sotto 5')
  ok('nome, reverse e prezzo massimo')
}
{
  assert.deepEqual(kinds('pikachu meno di 2,50 euro'), ['sotto 2,5 €'])
  assert.equal(parseSmart('pikachu meno di 2,50 euro').name, 'pikachu')
  assert.deepEqual(kinds('charizard più di 20'), ['sopra 20 €'])
  assert.deepEqual(kinds('mew <3'), ['sotto 3 €'])
  assert.deepEqual(kinds('mew >10€'), ['sopra 10 €'])
  assert.deepEqual(kinds('sotto i 5 € eevee'), ['sotto 5 €'])
  assert.equal(parseSmart('sotto i 5 € eevee').name, 'eevee')
  ok('prezzi scritti in modi diversi')
}
{
  assert.deepEqual(kinds('gengar mi mancano'), ['mi mancano'])
  assert.deepEqual(kinds('doppie sotto 1'), ['doppie', 'sotto 1 €'])
  assert.deepEqual(kinds('mie reverse holo'), ['le mie', 'reverse'])
  assert.equal(parseSmart('mie reverse holo').name, '')
  ok('le mie, mi mancano, doppie, reverse holo')
}
{
  const q = parseSmart('pikachu illustratore Saito Naoki')
  assert.equal(q.name, 'pikachu')
  assert.deepEqual(q.parts[0].f, { kind: 'artist', name: 'Saito Naoki' })
  // parole normali non diventano filtri; numeri delle carte restano nel nome
  assert.equal(parseSmart('charizard 199/165').name, 'charizard 199/165')
  assert.equal(parseSmart('sotto').parts.length, 0)
  ok('illustratore e parole normali')
}
{
  const names = [
    { name: 'Charizard', n: 42, mine: 9 },
    { name: 'Charmander', n: 38, mine: 0 },
    { name: 'Charcadet', n: 6, mine: 1 },
    { name: 'Mew ex', n: 5, mine: 1 },
    { name: 'Mew', n: 20, mine: 2 },
  ]
  const s = suggest('chari', names)
  assert.equal(s[0].text, 'Charizard')
  assert.equal(s[0].head, 5)
  assert.equal(suggest('char', names)[0].text, 'Charizard') // prima quelli che hai
  assert.equal(applySuggestion('chari', s[0]), 'Charizard ')
  assert.equal(applySuggestion('rev chari', s[0]), 'rev Charizard ')
  const m = suggest('mew e', names)
  assert.equal(m[0].text, 'Mew ex')
  assert.equal(applySuggestion('mew e', m[0]), 'Mew ex ')
  assert.deepEqual(suggest('chari rev', names), []) // "rev" è un filtro
  const a = suggest('pikachu illustratore sai', [], ['Saito Naoki', 'Mitsuhiro Arita'])
  assert.equal(a[0].text, 'Saito Naoki')
  assert.equal(applySuggestion('pikachu illustratore sai', a[0]), 'pikachu illustratore Saito Naoki')
  ok('suggerimenti di nomi e illustratori')
}
{
  const P = (t: string) => parseSmart(t).parts
  const card = { prices: { normal: 4, reverse: 6 } }
  assert.equal(passes(P('sotto 5'), card), true)
  assert.equal(passes(P('rev sotto 5'), card), false) // la reverse costa 6
  assert.equal(passes(P('holo'), card), false) // non esiste olografica
  assert.equal(passes(P('mi mancano'), card, { total: 1, qty: { normal: 1 } }), false)
  assert.equal(passes(P('mie rev'), card, { total: 1, qty: { normal: 1 } }), false) // ce l'hai, ma non in reverse
  assert.equal(passes(P('doppie'), card, { total: 2, qty: { normal: 2 } }), true)
  assert.equal(passes(P('sopra 1'), {}), false) // senza prezzo non si può dire
  ok('i filtri sulle carte')
}
console.log('TUTTI I TEST SUPERATI')
