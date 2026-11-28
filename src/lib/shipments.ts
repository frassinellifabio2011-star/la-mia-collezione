// Spedizioni in arrivo e in partenza, con link al tracciamento dei corrieri.
import { addTombstones, db, type ShipDirection, type ShipmentRec } from '../db'

export interface Carrier {
  id: string
  name: string
  url?: (code: string) => string
}

export const CARRIERS: Carrier[] = [
  { id: 'poste', name: 'Poste Italiane', url: (c) => `https://www.poste.it/cerca/index.html#/risultati-spedizioni/${encodeURIComponent(c)}` },
  { id: 'inpost', name: 'InPost', url: (c) => `https://inpost.it/trova-il-tuo-pacco?number=${encodeURIComponent(c)}` },
  { id: 'brt', name: 'BRT', url: (c) => `https://vas.brt.it/vas/sped_det_show.hsm?referer=sped_numspe_par.htm&Nspediz=${encodeURIComponent(c)}` },
  { id: 'gls', name: 'GLS', url: (c) => `https://www.gls-italy.com/it/servizi-online/ricerca-spedizioni?match=${encodeURIComponent(c)}` },
  { id: 'sda', name: 'SDA', url: (c) => `https://www.sda.it/wps/portal/Servizi_online/dettaglio-spedizione?locale=it&tracing.letteraVettura=${encodeURIComponent(c)}` },
  { id: 'dhl', name: 'DHL', url: (c) => `https://www.dhl.com/it-it/home/tracking/tracking-express.html?submit=1&tracking-id=${encodeURIComponent(c)}` },
  { id: 'ups', name: 'UPS', url: (c) => `https://www.ups.com/track?loc=it_IT&tracknum=${encodeURIComponent(c)}` },
  { id: 'altro', name: 'Altro' },
]
export const carrierById = (id?: string) => CARRIERS.find((c) => c.id === id)

/** Tracciamento "universale": riconosce da solo il corriere dal codice */
export const universalTracking = (code: string) => `https://t.17track.net/it#nums=${encodeURIComponent(code)}`

export const PLATFORMS = ['Vinted', 'eBay', 'Cardmarket', 'Kyub', 'Subito', 'Negozio', 'Scambio', 'Altro']

/** Percorso degli stati: l'ultimo è "concluso" */
export const STEPS: Record<ShipDirection, string[]> = {
  in: ['Ordinato', 'Spedito', 'In consegna', 'Ricevuto'],
  out: ['Da spedire', 'Spedito', 'Consegnato'],
}
export const isDone = (s: ShipmentRec) => s.status >= STEPS[s.direction].length - 1
export const stepLabel = (s: ShipmentRec) => STEPS[s.direction][Math.min(s.status, STEPS[s.direction].length - 1)]

const uid = () => Math.random().toString(36).slice(2, 10)

export async function saveShipment(data: Omit<ShipmentRec, 'key' | 'createdAt' | 'updatedAt'> & { key?: string }) {
  const old = data.key ? await db.shipments.get(data.key) : undefined
  const now = Date.now()
  const rec: ShipmentRec = {
    ...data,
    key: data.key ?? `ship:${uid()}`,
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    statusAt: old && old.status === data.status ? old.statusAt : now,
  }
  await db.shipments.put(rec)
  return rec.key
}

export async function setStatus(s: ShipmentRec, status: number) {
  const now = Date.now()
  await db.shipments.update(s.key, { status, statusAt: now, updatedAt: now })
}

export async function deleteShipment(key: string) {
  await db.shipments.delete(key)
  await addTombstones([key])
}

/** Indovina il corriere dal formato del codice (solo un suggerimento) */
export function guessCarrier(code: string): string | undefined {
  const c = code.trim().toUpperCase()
  if (/^[A-Z]{2}\d{9}IT$/.test(c)) return 'poste' // raccomandate e pacchi internazionali di Poste
  if (/^1Z[0-9A-Z]{16}$/.test(c)) return 'ups'
  if (/^\d{24}$/.test(c)) return 'inpost'
  return undefined
}

export const daysSince = (t?: number) => (t ? Math.floor((Date.now() - t) / 86400000) : undefined)
