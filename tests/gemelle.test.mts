// Prove di scripts/gemelle-core.mjs: firma «per giocare», gruppi, prezzo più basso
import { cheapestEur, groupsOf, playSig } from '../scripts/gemelle-core.mjs'

let ok = 0
const check = (name: string, cond: boolean) => {
  if (!cond) throw new Error('FALLITA: ' + name)
  console.log('OK', ++ok, name)
}

const ball = { name: 'Ultra Ball', category: 'Trainer', trainerType: 'Item', effect: 'You can use this card only if you discard 2 other cards from your hand.\n\nSearch your deck…' }
check('stessa carta con spazi e apostrofi diversi = stessa firma', playSig(ball) === playSig({ ...ball, effect: ' You can use this card only if you discard 2 other cards from your hand. Search your deck… ' }))
check('effetto diverso = firma diversa', playSig(ball) !== playSig({ ...ball, effect: 'Search your deck for a Pokémon.' }))
const zard = { name: 'Charizard ex', category: 'Pokemon', hp: 330, stage: 'Stage2', types: ['Darkness'], attacks: [{ name: 'Burning Darkness', cost: ['Fire', 'Fire'], damage: '180+', effect: 'x' }] }
check('Pokémon con lo stesso attacco = stessa firma', playSig(zard) === playSig({ ...zard }))
check('Pokémon con un attacco diverso = firma diversa', playSig(zard) !== playSig({ ...zard, attacks: [{ name: 'Burning Darkness', cost: ['Fire'], damage: '180+', effect: 'x' }] }))
check('PS diversi = firma diversa', playSig(zard) !== playSig({ ...zard, hp: 320 }))

const g = groupsOf([
  ['a', 'b'],
  ['b', 'c'],
  ['x', 'y'],
])
check('le coppie collegate formano gruppi', g.length === 2 && g.some((x) => x.length === 3) && g.some((x) => x.length === 2))
check('nessuna coppia, nessun gruppo', groupsOf([]).length === 0)

check('prezzo: il più basso tra normale e olo', cheapestEur({ trend: 0.31, 'trend-holo': 0.09 }) === 0.09)
check('prezzo: ignora gli zeri', cheapestEur({ trend: 0, 'trend-holo': 1.234 }) === 1.23)
check('prezzo: niente listino = niente prezzo', cheapestEur(undefined) === null)
console.log('TUTTI I TEST SUPERATI')
