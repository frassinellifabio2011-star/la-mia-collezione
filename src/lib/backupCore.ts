// Backup su file: come rientrano i dati "x:" (rivendite, prezzi visti, obiettivi, strategie…). Senza database (tests/backup.test.mts)

export interface BackupExtra {
  key: string
  v: unknown
  at: number
}
type Tombs = Record<string, number>

/** Correzioni del grafico e «già fatto una volta»: seguono lo storico di questo dispositivo, non si tolgono mai */
const KEEP = /^x:(fix:|pref:(firstEdFix|seenSeed)$)/

/**
 * Cosa scrivere e cosa togliere ripristinando un file.
 * - File di prima del 30/12/2026: non li contiene (undefined), quelli che hai qui restano come sono.
 * - Sostituisci: tornano quelli del file con la data di adesso; gli altri spariscono, con la lapide per gli altri dispositivi.
 * - Unisci: si tengono tutti; se uno c'è in tutti e due vince il più recente.
 */
export function restoreExtras(local: BackupExtra[], file: unknown, mode: 'replace' | 'merge', tombs: Tombs, now: number) {
  const next: Tombs = { ...tombs }
  if (!Array.isArray(file)) return { put: [] as BackupExtra[], del: [] as string[], tombs: next }
  const mine = new Map(local.map((x) => [x.key, x]))
  const good = (file as BackupExtra[]).filter((x) => typeof x?.key === 'string' && x.key.startsWith('x:') && x.v !== undefined)
  const inFile = new Set(good.map((x) => x.key))
  const put: BackupExtra[] = []
  for (const x of good) {
    const cur = mine.get(x.key)
    const at = Number(x.at) || 0
    if (cur && (mode === 'merge' || KEEP.test(x.key)) && cur.at >= at) continue
    // tolto in passato o da sostituire: con la data vecchia la sincronizzazione lo annullerebbe
    put.push({ key: x.key, v: x.v, at: mode === 'replace' || next[x.key] != null ? now : at })
    delete next[x.key]
  }
  const del = mode === 'replace' ? local.filter((x) => !inFile.has(x.key) && !KEEP.test(x.key)).map((x) => x.key) : []
  for (const k of del) next[k] = now
  return { put, del, tombs: next }
}
