// Piccoli hook per i dati scaricati dal ramo «dati» (ristampe, Oracolo dei sigillati) e per il futuro della collezione
import { useEffect, useState } from 'react'
import { loadFutureItems } from './future'
import { forecast, type FutItem } from './futureCore'
import { loadReprints, loadSealedOracle, type Reprint, type SealedOracle } from './sealed'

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


export function useSealedOracle() {
  const [o, setO] = useState<SealedOracle | null>()
  useEffect(() => {
    let live = true
    loadSealedOracle()
      .then((x) => live && setO(x ?? null))
      .catch(() => live && setO(null))
    return () => {
      live = false
    }
  }, [])
  return o
}


export function useFutureItems() {
  const [items, setItems] = useState<FutItem[]>()
  useEffect(() => {
    let live = true
    loadFutureItems()
      .then((x) => live && setItems(x))
      .catch(() => live && setItems([]))
    return () => {
      live = false
    }
  }, [])
  return items
}

export function useForecast(months: number) {
  const items = useFutureItems()
  return items ? forecast(items, months) : undefined
}

