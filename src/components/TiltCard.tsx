import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Carta che si inclina seguendo dito/mouse (e l'inclinazione del telefono),
 * con un riflesso olografico. Imposta solo variabili CSS: niente re-render.
 */
export function TiltCard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const pointerActive = useRef(false)

  const apply = (px: number, py: number, strength = 1) => {
    const el = ref.current
    if (!el) return
    px = Math.min(1, Math.max(0, px))
    py = Math.min(1, Math.max(0, py))
    el.style.setProperty('--ry', `${(px - 0.5) * 22}deg`)
    el.style.setProperty('--rx', `${(0.5 - py) * 22}deg`)
    el.style.setProperty('--mx', `${px * 100}%`)
    el.style.setProperty('--my', `${py * 100}%`)
    el.style.setProperty('--o', String(strength))
  }

  const reset = () => {
    pointerActive.current = false
    const el = ref.current
    if (!el) return
    el.classList.remove('active')
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
    el.style.setProperty('--o', '0')
  }

  // sul telefono: la carta segue l'inclinazione del dispositivo
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let base: { b: number; g: number } | null = null
    const onOrient = (e: DeviceOrientationEvent) => {
      if (pointerActive.current || e.beta == null || e.gamma == null) return
      base ??= { b: e.beta, g: e.gamma }
      const g = e.gamma - base.g
      const b = e.beta - base.b
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => apply(0.5 + g / 50, 0.5 + b / 50, Math.min(1, (Math.abs(g) + Math.abs(b)) / 20)))
    }
    window.addEventListener('deviceorientation', onOrient)
    return () => {
      window.removeEventListener('deviceorientation', onOrient)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div
      ref={ref}
      className="tilt"
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect()
        pointerActive.current = true
        ref.current!.classList.add('active')
        apply((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
      }}
      onPointerLeave={reset}
      onPointerUp={(e) => e.pointerType !== 'mouse' && reset()}
      onPointerCancel={reset}
    >
      <div className="tilt-inner">
        {children}
        <div className="tilt-shine" />
      </div>
    </div>
  )
}
