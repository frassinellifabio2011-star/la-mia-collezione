// La scheda della carta, scaricata poco dopo l'apertura dell'app (la scheda vera è in CardSheetView)
import { Suspense, type ComponentProps } from 'react'
import { lazyPart, whenIdle } from '../lib/lazyPart'
import type { CardSheet as View } from './CardSheetView'

const load = () => import('./CardSheetView').then((m) => ({ default: m.CardSheet }))
const Lazy = lazyPart(load)
whenIdle(load)

export function CardSheet(props: ComponentProps<typeof View>) {
  return (
    <Suspense fallback={null}>
      <Lazy {...props} />
    </Suspense>
  )
}
