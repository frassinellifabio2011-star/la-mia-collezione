import type { ShipDirection } from '../db'

/** Percorso degli stati di un pacco: l'ultimo è "concluso" */
export const STEPS: Record<ShipDirection, string[]> = {
  in: ['Ordinato', 'Spedito', 'In consegna', 'Ricevuto'],
  out: ['Da spedire', 'Spedito', 'Consegnato'],
}
