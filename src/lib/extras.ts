// Dati "extra" sincronizzati tra i dispositivi (temi, lista per la fiera, etichette NFC…).
// Ognuno è un record in meta con chiave "x:…": { v: valore, at: ultima modifica }.
// La sincronizzazione li unisce record per record (vince il più recente); le cancellazioni lasciano una lapide.
import { addTombstones, db, getMeta, setMeta } from '../db'

export interface Extra<T = unknown> {
  key: string // "x:theme:abc", "x:fairList", "x:nfc:binder:xyz"
  v: T
  at: number
}

export async function getExtra<T>(key: string): Promise<T | undefined> {
  return (await getMeta<{ v: T; at: number }>(key))?.v
}
export async function putExtra<T>(key: string, v: T) {
  await setMeta(key, { v, at: Date.now() })
}
export async function deleteExtra(key: string) {
  await db.meta.delete(key)
  await addTombstones([key])
}
/** Tutti i record di un gruppo (es. "x:theme:") */
export async function listExtras<T>(prefix: string): Promise<Extra<T>[]> {
  const rows = await db.meta.where('key').startsWith(prefix).toArray()
  return rows.map((r) => ({ key: r.key, ...(r.value as { v: T; at: number }) }))
}

/** All'avvio: temi ed etichette NFC salvati nel vecchio formato (non sincronizzato) diventano record "x:" */
export async function migrateExtras() {
  const themes = await getMeta<{ id: string }[]>('themes')
  if (themes?.length) {
    for (const t of themes) await putExtra(`x:theme:${t.id}`, t)
    await db.meta.delete('themes')
  }
  const tags = await getMeta<{ id: string }[]>('nfcTags')
  if (tags?.length) {
    for (const t of tags) await putExtra(`x:nfc:${t.id}`, t)
    await db.meta.delete('nfcTags')
  }
  // la lista per la fiera stava solo nel browser
  const fair = localStorage.getItem('fair-list')
  if (fair && !(await getMeta('x:fairList'))) {
    try {
      const l = JSON.parse(fair)
      await setMeta('x:fairList', { v: l, at: l.at ?? Date.now() })
    } catch {
      /* lista rovinata: si ignora */
    }
  }
}
