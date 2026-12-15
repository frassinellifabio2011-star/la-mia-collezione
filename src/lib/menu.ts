// Menu di Valore e Mercato: conta cosa apri (solo su questo telefono) e ricorda le voci fissate (sincronizzate)
import { useLiveQuery } from 'dexie-react-hooks'
import { getExtra, putExtra } from './extras'
import { addUse, type MenuPref, type Use } from './menuCore'

const KEY = 'menu-uso'
const month = () => new Date().toLocaleDateString('sv-SE').slice(0, 7)
export const thisMonthKey = month

export function loadUses(): Record<string, Use> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** La stessa pagina /liste ha tre voci: conta anche la scheda */
export function countOpen(pathname: string, search: string) {
  const tab = pathname === '/liste' ? new URLSearchParams(search).get('tab') : null
  const id = pathname + (tab && tab !== 'mancanti' ? `?tab=${tab}` : '')
  const uses = loadUses()
  uses[id] = addUse(uses[id], month())
  try {
    localStorage.setItem(KEY, JSON.stringify(uses))
  } catch {
    // spazio pieno: pazienza
  }
}

export type MenuPage = 'valore' | 'mercato'
const prefKey = (p: MenuPage) => `x:pref:menu-${p}`
const DEFAULT: MenuPref = { pins: [], auto: true }
export const useMenuPref = (p: MenuPage) => useLiveQuery(async () => (await getExtra<MenuPref>(prefKey(p))) ?? DEFAULT, [p])
export const saveMenuPref = (p: MenuPage, v: MenuPref) => putExtra(prefKey(p), v)
