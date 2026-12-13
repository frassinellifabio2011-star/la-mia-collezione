import { useEffect, useState } from 'react'
import { loadReprints, type Reprint } from './sealed'

/** Possibile ristampa del set di un sigillato (null se nessuna) */
export function useReprint(exp?: number) {
  const [r, setR] = useState<Reprint | null>(null)
  useEffect(() => {
    if (exp == null) return
    let live = true
    loadReprints().then((all) => live && setR(all[String(exp)] ?? null))
    return () => {
      live = false
    }
  }, [exp])
  return exp == null ? null : r
}

