// Per rivendere: comprate e vendute, salvate nei record sincronizzati "x:flip:". I calcoli: flipCore.ts
import { downloadBlob } from './backup'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { flipCsv, splitPurchase, type Flip, type FlipPrefs } from './flipCore'
import { today } from './investCore'

export * from './flipCore'

const KEY = (id: string) => `x:flip:${id}`
const newId = () => Math.random().toString(36).slice(2, 10)

/** Le tue righe più le doppie segnate vendute dalla pagina Vendi: contano da sole, senza scriverle due volte */
export async function loadFlips(): Promise<Flip[]> {
  const mine = (await listExtras<Flip>('x:flip:')).map((x) => x.v)
  const spare = (await listExtras<{ id: string; name: string; got: number; at: string }>('x:sale:')).map((x): Flip => ({ id: x.v.id, name: x.v.name, n: 1, got: x.v.got, sold: x.v.at, soldTs: x.at, spare: true }))
  return [...mine, ...spare]
}

export const getFlipPrefs = async () => (await getExtra<FlipPrefs>('x:pref:flip')) ?? {}
export const setFlipPrefs = async (p: FlipPrefs) => putExtra('x:pref:flip', { ...(await getFlipPrefs()), ...p })
export const setLeft = (eur: number) => setFlipPrefs({ start: { eur, ts: Date.now() } })

export async function addPurchases(names: string, paid: number, at: string) {
  const list = splitPurchase(names, paid)
  for (const x of list) {
    const id = newId()
    await putExtra<Flip>(KEY(id), { id, name: x.name, n: 1, paid: x.paid, bought: at, boughtTs: Date.now() })
  }
  return list.length
}
export async function addSale(name: string, n: number, got: number, at: string) {
  const id = newId()
  await putExtra<Flip>(KEY(id), { id, name, n, got, sold: at, soldTs: Date.now() })
}
export const sellFlip = (f: Flip, got: number) => putExtra<Flip>(KEY(f.id), { ...f, got, sold: today(), soldTs: Date.now() })
export const removeFlip = (f: Flip) => deleteExtra(KEY(f.id))
/** Vendita annullata: se l'avevi comprata torna tra quelle da rivendere, altrimenti sparisce */
export async function undoSale(f: Flip) {
  if (!f.bought) return removeFlip(f)
  await putExtra<Flip>(KEY(f.id), { id: f.id, name: f.name, n: f.n, paid: f.paid, bought: f.bought, boughtTs: f.boughtTs })
}

export async function downloadFlips() {
  downloadBlob(new Blob([flipCsv(await loadFlips())], { type: 'text/csv;charset=utf-8' }), `la-mia-collezione-rivendite-${today()}.csv`)
}
