// Catalogo dei set Tomodachi Press (file public/catalog/tomodachi.json).
// Il file si aggiorna da solo ogni settimana (vedi .github/workflows/catalog.yml):
// l'app lo rilegge e segnala i set nuovi.
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getMeta, setMeta, type SetRec } from '../db'
import { createCustomSet, parseChecklist } from './catalog'
import type { ChecklistEntry } from './checklistFile'

export interface CatalogSet {
  id: string
  series: string
  name: string
  from?: number // numerazione della prima carta
  to?: number // numerazione dell'ultima carta
  prefix?: string // es. "PR" per le promo
  source: string
  aliases?: string[]
  auto?: boolean // aggiunto dall'aggiornamento automatico
  addedAt?: string
}
export interface Catalog {
  publisher: string
  updatedAt: string
  sets: CatalogSet[]
}

const META = 'catalog:tomodachi'
const SEEN = 'catalogSeen:tomodachi'
let fetched = false

/** Scarica il catalogo aggiornato (al massimo una volta per sessione); offline usa l'ultima copia */
export async function refreshCatalog(force = false) {
  if (fetched && !force) return
  fetched = true
  try {
    const res = await fetch(`./catalog/tomodachi.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const c = (await res.json()) as Catalog
    if (Array.isArray(c.sets)) {
      await setMeta(META, c)
      // alla primissima apertura i set "di partenza" non contano come novità
      if ((await getMeta(SEEN)) == null) await setMeta(SEEN, c.sets.map((s) => s.id))
    }
  } catch {
    /* offline: resta la copia salvata */
  }
}

export const countOf = (s: CatalogSet) => (s.from != null && s.to != null ? s.to - s.from + 1 : undefined)
export const rangeLabel = (s: CatalogSet) =>
  s.from != null && s.to != null ? `${s.prefix ?? '#'}${s.from} – ${s.prefix ?? '#'}${s.to}` : undefined

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Quanto un set creato a mano somiglia a una voce del catalogo (0 = per niente) */
function similarity(cs: CatalogSet, s: SetRec) {
  const name = norm(s.name)
  const full = norm(cs.name)
  if (name === full) return 100
  let best = 0
  for (const k of [full, ...(cs.aliases ?? []).map(norm)]) {
    if (k.length <= 3) continue
    if (name.includes(k)) best = Math.max(best, 50 + k.length) // il tuo nome contiene il nome/alias
    else if (k.includes(name)) best = Math.max(best, 20 + Math.round((name.length / k.length) * 20)) // nome tuo più corto
  }
  return best
}

/**
 * Abbina i set dell'utente al catalogo: prima quelli già collegati, poi i set creati
 * a mano alla voce più somigliante. Ogni set va con una sola voce.
 */
export function matchCatalog(catalog: CatalogSet[], sets: SetRec[]) {
  const out = new Map<string, SetRec>()
  for (const cs of catalog) {
    const s = sets.find((x) => x.catalogId === cs.id)
    if (s) out.set(cs.id, s)
  }
  const pairs: { cs: CatalogSet; s: SetRec; score: number }[] = []
  for (const s of sets.filter((x) => !x.catalogId))
    for (const cs of catalog.filter((c) => !out.has(c.id))) {
      const score = similarity(cs, s)
      if (score > 0) pairs.push({ cs, s, score })
    }
  const used = new Set<string>()
  for (const p of pairs.sort((a, b) => b.score - a.score)) {
    if (out.has(p.cs.id) || used.has(p.s.key)) continue
    out.set(p.cs.id, p.s)
    used.add(p.s.key)
  }
  return out
}

export function useCatalog() {
  return useLiveQuery(async () => {
    const catalog = await getMeta<Catalog>(META)
    const seen = new Set((await getMeta<string[]>(SEEN)) ?? [])
    const customs = await db.sets.where('game').equals('custom').toArray()
    const matches = matchCatalog(catalog?.sets ?? [], customs)
    const items = (catalog?.sets ?? []).map((cs) => ({ cs, existing: matches.get(cs.id), isNew: !seen.has(cs.id) }))
    return { catalog, items, newCount: items.filter((i) => i.isNew && !i.existing).length }
  })
}

export async function markCatalogSeen() {
  const c = await getMeta<Catalog>(META)
  if (c) await setMeta(SEEN, c.sets.map((s) => s.id))
}

/** Crea il set dal catalogo: con la numerazione nota la checklist è già pronta */
export async function addFromCatalog(cs: CatalogSet, opts: { count?: number; checklist?: string; file?: { entries: ChecklistEntry[]; hasOwned: boolean } } = {}) {
  let entries: { num: string; name: string }[]
  if (opts.file) entries = opts.file.entries.map((e) => ({ num: e.num, name: e.name }))
  else if (opts.checklist?.trim()) entries = parseChecklist(opts.checklist, 0)
  else if (cs.from != null && cs.to != null) {
    entries = Array.from({ length: cs.to - cs.from + 1 }, (_, i) => {
      const n = `${cs.prefix ?? ''}${cs.from! + i}`
      return { num: n, name: `Carta ${n}` }
    })
  } else entries = parseChecklist('', opts.count ?? 0)
  if (!entries.length) throw new Error('Indica quante carte ha il set')
  const key = await createCustomSet({ name: cs.name, publisher: 'Tomodachi Press', entries })
  await db.sets.update(key, { catalogId: cs.id, serieName: cs.series })
  // dal file: anche rarità e carte che hai
  if (opts.file) await (await import('./checklistFile')).applyChecklist(key, opts.file.entries, { owned: opts.file.hasOwned })
  return key
}

/** Collega un set creato a mano alla voce del catalogo (così non risulta "da aggiungere") */
export async function linkToCatalog(setKey: string, cs: CatalogSet) {
  await db.sets.update(setKey, { catalogId: cs.id, serieName: cs.series, userAt: Date.now() })
}
