// Riquadro dove si possono usare i componenti Astryx senza toccare il resto dell'app.
// - Niente reset.css di Astryx: gli stili fatti a mano dell'app restano com'erano.
// - Gli stili di Astryx sono legati al riquadro ([data-astryx-theme]) e arrivano
//   solo con le schermate che usano questo file.
// - Il <Theme> di Astryx, se è il primo della pagina, scrive data-theme e
//   data-astryx-theme su <html> e porterebbe il suo stile ovunque. Gli diciamo
//   che è "annidato" con il contesto condiviso che Astryx stessa usa tra copie
//   della libreria (Symbol.for globale, versione 1), così resta chiuso qui dentro.
import '@astryxdesign/theme-neutral/fonts.css'
import '@astryxdesign/core/astryx.css'
import '@astryxdesign/theme-neutral/theme.css'
import { createContext, useEffect, useState, type Context, type ReactNode } from 'react'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'

type Mode = 'light' | 'dark' | 'system'

const KEY = Symbol.for('@astryxdesign/core/context/ThemeNestingContext/v1')
function nestingContext(): Context<boolean> {
  const realm = globalThis as unknown as Record<symbol, unknown>
  let map = realm[KEY] as WeakMap<typeof createContext, Context<boolean>> | undefined
  if (!(map instanceof WeakMap)) {
    map = new WeakMap()
    realm[KEY] = map
  }
  let ctx = map.get(createContext)
  if (!ctx) {
    ctx = createContext(false)
    ctx.displayName = 'ThemeNestingContext'
    map.set(createContext, ctx)
  }
  return ctx
}
const Nesting = nestingContext()

const readMode = (): Mode => {
  const t = document.documentElement.getAttribute('data-theme')
  return t === 'light' || t === 'dark' ? t : 'system'
}

/** Segue il tema chiaro/scuro scelto nell'app. */
function useAppMode(): Mode {
  const [mode, setMode] = useState<Mode>(readMode)
  useEffect(() => {
    const obs = new MutationObserver(() => setMode(readMode()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  return mode
}

export default function AstryxZone({ children }: { children: ReactNode }) {
  const mode = useAppMode()
  return (
    <Nesting.Provider value={true}>
      <Theme theme={neutralTheme} mode={mode}>
        {children}
      </Theme>
    </Nesting.Provider>
  )
}
