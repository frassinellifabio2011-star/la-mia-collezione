import { useEffect, useState } from 'react'

/** Aspetto dell'app: automatico (segue il telefono), chiaro o "Spazio" (scuro) */
export type ThemeChoice = 'auto' | 'light' | 'dark'
const KEY = 'theme'

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'auto'
}

function isDark(choice: ThemeChoice) {
  return choice === 'dark' || (choice === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

/** applica la scelta alla pagina e al colore della barra del telefono */
export function applyTheme(choice = getTheme()) {
  const root = document.documentElement
  if (choice === 'auto') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark(choice) ? '#050608' : '#efefec')
}

export function setTheme(choice: ThemeChoice) {
  if (choice === 'auto') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, choice)
  applyTheme(choice)
  window.dispatchEvent(new Event('themechange'))
}

export function useTheme() {
  const [t, setT] = useState(getTheme)
  useEffect(() => {
    const fn = () => setT(getTheme())
    window.addEventListener('themechange', fn)
    return () => window.removeEventListener('themechange', fn)
  }, [])
  return t
}

// col tema automatico, il colore della barra segue il telefono anche mentre l'app è aperta
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme())
