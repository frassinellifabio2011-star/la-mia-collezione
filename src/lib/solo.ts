import { useEffect, useState } from 'react'
import { getMeta } from '../db'
import { putExtra } from './extras'

/**
 * Modalità «solo collezione»: nasconde i prezzi in euro da Home, Collezione, set, carte,
 * raccoglitori e desideri. Oracolo, Vendi, Fiera, Scambi e Conviene li mostrano sempre.
 * Sta in localStorage (letto subito all'avvio) e in un record "x:" per la sincronizzazione con Drive.
 */
const KEY = 'solo-collezione'
const EXTRA = 'x:pref:solo'

export const isSolo = () => localStorage.getItem(KEY) === '1'

/** mette o toglie data-solo su <html>: il CSS nasconde gli elementi con classe .sp */
export function applySolo(on = isSolo()) {
  document.documentElement.toggleAttribute('data-solo', on)
}

function setLocal(on: boolean) {
  if (on) localStorage.setItem(KEY, '1')
  else localStorage.removeItem(KEY)
  applySolo(on)
  window.dispatchEvent(new Event('solochange'))
}

export function setSolo(on: boolean) {
  setLocal(on)
  putExtra(EXTRA, on).catch(() => {})
}

/** dopo una sincronizzazione (o all'avvio): se l'altro dispositivo l'ha cambiata, la segue */
export async function syncSolo() {
  const rec = await getMeta<{ v: boolean; at: number }>(EXTRA)
  if (rec && rec.v !== isSolo()) setLocal(!!rec.v)
}

export function useSolo() {
  const [on, setOn] = useState(isSolo)
  useEffect(() => {
    const fn = () => setOn(isSolo())
    window.addEventListener('solochange', fn)
    return () => window.removeEventListener('solochange', fn)
  }, [])
  return on
}
