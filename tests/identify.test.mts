// Riconoscimento da foto: dal testo letto solo set e numeri che esistono davvero
import assert from 'node:assert/strict'
import { codeVariants, fractions, hintedSets, hypotheses, nameMatch, numVariants, type SetInfo } from '../src/lib/identifyCore.ts'

const SETS: SetInfo[] = [
  { key: 'pokemon:sv01', game: 'pokemon', official: 198, total: 258, code: 'SVI' },
  { key: 'pokemon:sv02', game: 'pokemon', official: 193, total: 279, code: 'PAL' },
  { key: 'pokemon:sv03.5', game: 'pokemon', official: 165, total: 207, code: 'MEW' },
  { key: 'pokemon:base1', game: 'pokemon', official: 102, total: 102 },
  { key: 'pokemon:base4', game: 'pokemon', official: 130, total: 130 },
  { key: 'pokemon:xy1', game: 'pokemon', official: 146, total: 146 },
  { key: 'pokemon:swsh12', game: 'pokemon', official: 195, total: 245, code: 'SIT' },
  { key: 'magic:fdn', game: 'magic', total: 291, code: 'FDN' },
]
const top = (texts: { text: string; bottom?: boolean }[]) => hypotheses(texts, SETS)[0]

assert.deepEqual(numVariants('1O2'), ['102'])
assert.ok(numVariants('TGO5').includes('TG5'))
assert.ok(numVariants('S5').includes('55'))
assert.ok(codeVariants('5VI EN').includes('SVI'))
assert.ok(codeVariants('SVIEN').includes('SVI'))
assert.ok(fractions('025 / 198').some((f) => f.n === '25' && f.t === 198))
assert.ok(fractions('O25|I98').some((f) => f.n === '25' && f.t === 198), 'lettere al posto delle cifre')
console.log('OK lettura di numeri e sigle')

// carta moderna: numero, totale e sigla d'accordo
let h = top([{ text: 'G SVI EN 025/198', bottom: true }])
assert.equal(h.setKey, 'pokemon:sv01')
assert.equal(h.num, '25')
assert.ok(h.why.includes('sigla SVI'))
// segreta: il numero supera il totale stampato ma sta nel set
h = top([{ text: 'SVI EN 245/198', bottom: true }])
assert.equal(h.setKey, 'pokemon:sv01')
assert.equal(h.num, '245')
console.log('OK carte recenti e segrete')

// numeri impossibili: scartati
assert.equal(hypotheses([{ text: '300/198', bottom: true }], SETS).length, 0, 'oltre le carte del set')
assert.equal(hypotheses([{ text: '12/199', bottom: true }], SETS).length, 0, 'nessun set con 199 carte')
assert.equal(hypotheses([{ text: 'HP 120 PIKACHU 60', bottom: false }], SETS).length, 0, 'i punti vita non sono un numero')
assert.equal(hypotheses([{ text: 'HP 120', bottom: true }], SETS).length, 0, 'numero senza sigla né totale')
console.log('OK niente numeri a caso')

// carta vecchia senza sigla: il totale indica il set
h = top([{ text: '4/1O2', bottom: true }])
assert.equal(h.setKey, 'pokemon:base1')
assert.equal(h.num, '4')
// sigla e totale in disaccordo: vince il set che ha entrambi, l'altro resta possibile
const list = hypotheses([{ text: 'PAL 025/198', bottom: true }], SETS)
assert.equal(list[0].setKey, 'pokemon:sv01')
console.log('OK set vecchi e letture confuse')

// Magic: numero di collezione con gli zeri e sigla
h = top([{ text: '0123 R FDN EN', bottom: true }])
assert.equal(h.setKey, 'magic:fdn')
assert.equal(h.num, '123')
assert.equal(hypotheses([{ text: '0999 R FDN EN', bottom: true }], SETS).length, 0, 'oltre le carte del set')
console.log('OK Magic')

// galleria allenatori: serve la sigla
h = top([{ text: 'SIT EN TG05/TG30', bottom: true }])
assert.equal(h.setKey, 'pokemon:swsh12')
assert.equal(h.num, 'TG5')
console.log('OK numeri speciali')

// set suggeriti per il confronto a vista anche senza numero valido
assert.deepEqual(hintedSets([{ text: 'MEW ... /165' }], SETS).sort(), ['pokemon:sv03.5'])
console.log('OK set suggeriti')

// nome letto in alto
assert.equal(nameMatch('Charizard-ex', 'CHARIZARD ex 330'), 1)
assert.equal(nameMatch('Charizard-ex', 'CHARlZARD ex'), 1, 'una lettera sbagliata')
assert.equal(nameMatch('Pikachu', 'Raichu'), 0)
console.log('OK nome')
