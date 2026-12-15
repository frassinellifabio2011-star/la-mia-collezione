// Date dei dati automatici: quelli della notte (ramo dati) e quelli salvati su Firebase (prezzi, affari)
import { useEffect, useState } from 'react'
import { readPublic } from './cloud'
import { checkSources, type Check } from './statoCore'

const URL_STATO = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/stato.json'
const KEY = 'stato-dati'
const HOURS = 3

async function load(): Promise<Record<string, unknown>> {
  let old: { got: number; at: Record<string, unknown> } | undefined
  try {
    old = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined
  } catch {
    old = undefined
  }
  if (old && Date.now() - old.got < HOURS * 3600000) return old.at
  const [night, live] = await Promise.all([
    fetch(URL_STATO).then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : undefined)).catch(() => undefined),
    readPublic('prices', ['_stato']).then((m) => m.get('_stato')).catch(() => undefined),
  ])
  // senza rete non si può dire che i dati sono fermi: niente avviso
  if (!night && !live) return {}
  const at = { ...night, ...live }
  localStorage.setItem(KEY, JSON.stringify({ got: Date.now(), at }))
  return at
}

/** undefined finché non si sa */
export function useDataChecks(): Check[] | undefined {
  const [list, setList] = useState<Check[]>()
  useEffect(() => {
    let on = true
    void load().then((at) => on && setList(checkSources(at)))
    return () => {
      on = false
    }
  }, [])
  return list
}
