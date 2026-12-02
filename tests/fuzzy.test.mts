// Ricerca intelligente: errori di battitura, numeri, ordine dei risultati
import assert from 'node:assert/strict'
import { editDistance, parseQuery, scoreText } from '../src/lib/fuzzy.ts'

const s = (q: string, text: string, num?: string, tot?: number) => scoreText(parseQuery(q), text, num, tot)

assert.equal(editDistance('charizard', 'charizad'), 1)
assert.equal(editDistance('chrizard', 'charizard'), 1)
assert.equal(editDistance('pikahcu', 'pikachu'), 1) // lettere scambiate
console.log('OK distanza tra parole')

assert.ok(s('charizard', 'Charizard-ex') > 0)
assert.ok(s('charizad', 'Charizard-ex') > 0, 'una lettera in meno')
assert.ok(s('chrizard ex', 'Charizard-ex') > 0, 'una lettera in meno e due parole')
assert.ok(s('pikahcu', 'Pikachu') > 0, 'lettere scambiate')
assert.ok(s('umbreon vmax', 'Umbreon VMAX') > 0)
assert.equal(s('charizard', 'Blastoise-ex'), 0)
assert.equal(s('mew', 'Mewtwo') > 0, true, 'inizio della parola')
assert.equal(s('ekans', 'Arbok'), 0)
console.log('OK errori di battitura')

assert.ok(s('charizard 199', 'Charizard-ex', '199', 165) > 0)
assert.equal(s('charizard 199', 'Charizard-ex', '006', 165), 0, 'numero diverso')
assert.ok(s('charizard 199/165', 'Charizard-ex', '199', 165) > 0)
assert.equal(s('charizard 199/198', 'Charizard-ex', '199', 165), 0, 'totale diverso')
assert.ok(s('charizard 6', 'Charizard-ex', '006', 165) > 0, 'zeri davanti')
assert.ok(s('tg05', 'Pikachu', 'TG05') > 0, 'numeri con lettere')
console.log('OK numeri delle carte')

assert.ok(s('charizard', 'Charizard') > s('charizard', 'Charizard-ex'), 'il nome identico viene prima')
assert.ok(s('charizard', 'Charizard-ex') > s('charizad', 'Charizard-ex'), 'senza errori viene prima')
assert.ok(s('char', 'Charizard') > s('char', 'Richard'), "l'inizio della parola conta di più")
console.log('RICERCA OK')
