// Mancolista per Cardmarket: il testo da incollare in Wants → "Add decklist" (una carta per riga).
// Cardmarket riconosce le carte Pokémon dal nome inglese più abilità e attacchi ("2x Umbreon EX Moon Mirage Onyx"):
// gli allenatori e le energie bastano col nome. Le prende in qualsiasi versione ed espansione.
// Guida: https://help.cardmarket.com/en/how-to-add-a-pkmn-decklist-to-wants
import { getMeta, setMeta, type Game } from '../db'

export interface WantIn {
  game: Game
  apiId?: string // carta TCGdex (Pokémon) o Scryfall (Magic)
  name: string // nome che mostriamo (italiano)
  enName?: string // nome inglese, se lo sappiamo già (mazzi)
  n: number
}
export type { WantLine } from './cmWantsCore'

export { mergeLines, wantLine } from './cmWantsCore'
import { mergeLines, type WantLine } from './cmWantsCore'

type EnInfo = [string, string[]] // nome inglese, abilità e attacchi (vuoto per allenatori ed energie)
const CACHE = 'cmWantsEn'

async function enInfo(apiId: string, cache: Record<string, EnInfo>): Promise<EnInfo | undefined> {
  if (cache[apiId]) return cache[apiId]
  try {
    const r = await fetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(apiId)}`)
    if (!r.ok) return undefined
    const c = (await r.json()) as { name: string; category?: string; abilities?: { name: string }[]; attacks?: { name: string }[] }
    const moves = c.category === 'Pokemon' ? [...(c.abilities ?? []), ...(c.attacks ?? [])].map((a) => a.name) : []
    return (cache[apiId] = [c.name, moves])
  } catch {
    return undefined
  }
}

/** Il testo per Cardmarket; onProgress per le liste lunghe (un controllo per carta, solo la prima volta) */
export async function buildWants(items: WantIn[], onProgress?: (done: number, tot: number) => void): Promise<WantLine[]> {
  const cache = (await getMeta<Record<string, EnInfo>>(CACHE)) ?? {}
  const rows: { key: string; n: number; name: string; moves: string[]; sure: boolean }[] = []
  let done = 0
  const queue = items.filter((x) => x.game !== 'custom' && x.n > 0)
  const work = async () => {
    for (let x = queue.shift(); x; x = queue.shift()) {
      if (x.game === 'pokemon' && x.apiId) {
        const en = await enInfo(x.apiId, cache)
        rows.push(en ? { key: x.apiId, n: x.n, name: en[0], moves: en[1], sure: true } : { key: x.apiId, n: x.n, name: x.enName ?? x.name, moves: [], sure: !!x.enName })
      } else rows.push({ key: x.apiId ?? x.name, n: x.n, name: x.enName ?? x.name, moves: [], sure: x.game === 'magic' || !!x.enName })
      onProgress?.(++done, items.length)
    }
  }
  await Promise.all([work(), work(), work(), work()])
  await setMeta(CACHE, cache)
  return mergeLines(rows).sort((a, b) => Number(a.sure) - Number(b.sure) || a.text.localeCompare(b.text))
}

export const CM_WANTS_URL: Record<'pokemon' | 'magic', string> = {
  pokemon: 'https://www.cardmarket.com/it/Pokemon/Wants',
  magic: 'https://www.cardmarket.com/it/Magic/Wants',
}
