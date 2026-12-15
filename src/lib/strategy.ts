// «Prova una strategia» sul telefono: record sincronizzati "x:strat:<id>", storico dei set e nomi delle carte.
import { langPrice } from './langPriceCore'
import { mainLang } from './value'
import { load } from './cardmarket'
import { usdRate } from './catalog'
import { readMyDoc, saveMyDoc } from './cloud'
import { deleteExtra, listExtras, putExtra } from './extras'
import { numKey } from './oracle2'
import { loadSets2, rawSet2 } from './oracle2Data'
import { cardNames, eurNow } from './rules'
import type { Hist, Strategy } from './strategyCore'

const PREFIX = 'x:strat:'
export const listStrategies = async (): Promise<Strategy[]> =>
  (await listExtras<Strategy>(PREFIX))
    .map((x) => x.v)
    .filter((s) => s?.id)
    .sort((a, b) => b.at - a.at)
export async function saveStrategy(s: Strategy): Promise<Strategy> {
  const v = { ...s, id: s.id || Date.now().toString(36), at: Date.now() }
  const before = (await listStrategies()).find((x) => x.id === v.id)
  await putExtra(PREFIX + v.id, v)
  if (v.watch || before?.watch) void push().catch(() => undefined)
  return v
}
export async function removeStrategy(id: string) {
  await deleteExtra(PREFIX + id)
  void push().catch(() => undefined)
}
export const watchedStrategies = async () => (await listStrategies()).filter((s) => s.watch)
/** Le strategie da controllare la notte, nel documento di questo telefono */
async function push() {
  if (await readMyDoc()) await saveMyDoc({ strats: JSON.stringify(await watchedStrategies()) })
}

export interface StratData {
  rel: Record<string, string>
  names: Record<string, string> // set → nome
  hists: Record<string, Hist | undefined>
  rate: number
  card: (set: string, num: string) => { id: string; name: string } | undefined
}
let mem: { at: number; d: StratData } | undefined
/** Tutto quello che serve alla prova. La prima volta scarica una trentina di file piccoli, poi restano sul telefono */
export async function strategyData(): Promise<StratData | undefined> {
  if (mem && Date.now() - mem.at < 3600000) return mem.d
  const out = await load<{ u: Record<string, string>; s: Record<string, string> }>('../abbina/uscite.json', (j) => j as never)
  if (!out?.u) return undefined
  const ids = Object.keys(out.u)
  await loadSets2(ids).catch(() => undefined)
  const byNum = new Map<string, { id: string; name: string }>()
  for (const [name, list] of Object.entries((await cardNames()) ?? {}))
    for (const id of list) {
      const i = id.lastIndexOf('-')
      if (out.u[id.slice(0, i)]) byNum.set(`${id.slice(0, i)}|${numKey(id.slice(i + 1))}`, { id, name })
    }
  const hists = Object.fromEntries(ids.map((id) => [id, rawSet2(id) as Hist | undefined]))
  if (!Object.values(hists).some(Boolean)) return undefined
  const d: StratData = { rel: out.u, names: out.s ?? {}, hists, rate: await usdRate(), card: (set, num) => byNum.get(`${set}|${numKey(num)}`) }
  mem = { at: Date.now(), d }
  return d
}

/** Prezzo europeo di oggi, altrimenti quello americano convertito */
export const priceNow = async (id: string | undefined, eur: number) => (id && (await eurNow(id, undefined, eur).catch(() => undefined))) || langPrice(eur, mainLang())
