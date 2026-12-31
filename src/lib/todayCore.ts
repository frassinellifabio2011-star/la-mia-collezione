// «Oggi»: le cose da fare in un elenco solo, prima quelle che scadono. Conti puri, provati in tests/today.test.mts
import type { ShipmentRec } from '../db'
import { STEPS } from './shipSteps.ts'
import { byLabel } from './soldCore.ts'

/** In ordine: a parità di scadenza viene prima quello che sta più in alto */
const ORDER = ['ship', 'sync', 'tg', 'stuck', 'goal', 'sealed', 'wish', 'plan', 'advice', 'data', 'backup', 'set', 'in'] as const
export type TodoKind = (typeof ORDER)[number]
export interface Todo {
  id: string
  kind: TodoKind
  t: string
  b: string
  to: string
  due?: number // da fare entro
  late?: boolean // scaduta
  soon?: boolean // scade entro domani a quest'ora
  at?: number // da quando aspetta
  ship?: ShipmentRec // si può segnare spedita da qui
}

export const sortTodos = (xs: Todo[]) =>
  [...xs].sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.at ?? 0) - (b.at ?? 0) || 0)

const DAY = 86400000
export const STUCK_DAYS = 5
const days = (from: number, now: number) => Math.round((new Date(now).setHours(12, 0, 0, 0) - new Date(from).setHours(12, 0, 0, 0)) / DAY)

/** Pacchi: quelli da spedire uno per uno, quelli fermi, e in fondo quanti ne aspetti. sold = vendita fatta con «Venduta» */
export function shipTodos(ships: ShipmentRec[], sold: Map<string, string>, now: number): Todo[] {
  const out: Todo[] = []
  let coming = 0
  for (const s of ships) {
    if (s.status >= STEPS[s.direction].length - 1) continue
    const at = s.statusAt ?? s.updatedAt
    const page = `/spedizioni/${encodeURIComponent(s.key)}`
    const n = days(at, now)
    if (s.direction === 'out') {
      if (s.status !== 0) continue
      const late = s.by != null && s.by < now
      const wait = n <= 0 ? 'da spedire, da oggi' : n === 1 ? 'da spedire, da ieri' : `da spedire, da ${n} giorni`
      out.push({ id: s.key, kind: 'ship', t: `Spedisci ${s.title}`, b: s.by ? `${late ? 'scaduta: era ' : ''}entro ${byLabel(s.by, now)}` : wait, to: sold.has(s.key) ? `/vendi/venduta/${sold.get(s.key)}` : page, due: s.by, late, soon: s.by != null && !late && s.by - now < DAY, at, ship: s })
    } else if (n >= STUCK_DAYS) out.push({ id: s.key, kind: 'stuck', t: `${s.title}: fermo da ${n} giorni`, b: `ordine${s.platform ? ` su ${s.platform}` : ''}, controlla il tracciamento`, to: page, at })
    else coming++
  }
  if (coming) out.push({ id: 'in', kind: 'in', t: coming === 1 ? '1 pacco in arrivo' : `${coming} pacchi in arrivo`, b: 'niente da fare: aspetta la consegna', to: '/spedizioni?tab=in' })
  return out
}
