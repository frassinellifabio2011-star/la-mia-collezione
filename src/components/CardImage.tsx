import { useEffect, useState } from 'react'
import { useImageUrl } from './Photo'

/** Basta questo per disegnare una carta (anche un risultato di ricerca online) */
export interface CardLike {
  key: string
  name: string
  num: string
  img?: string
  imgLarge?: string
  imgAlt?: string
  hasPhoto?: boolean
  photoKey?: string
}

export function CardImage({ card, large = false, className = '' }: { card: CardLike; large?: boolean; className?: string }) {
  // foto caricata dall'utente (set personalizzati): stessa chiave della carta
  const photo = useImageUrl(card.photoKey ?? (card.hasPhoto ? card.key : undefined))
  const sources = [large ? card.imgLarge : undefined, card.img, card.imgAlt].filter(Boolean) as string[]
  const [attempt, setAttempt] = useState(0)
  useEffect(() => setAttempt(0), [card.key])

  const src = photo ?? sources[attempt]
  if (!src) {
    return (
      <div className={`card-img placeholder ${className}`}>
        <span className="ph-num">{card.num}</span>
        <span className="ph-name">{card.name}</span>
      </div>
    )
  }
  return (
    <img
      className={`card-img ${className}`}
      src={src}
      alt={card.name}
      crossOrigin={photo ? undefined : 'anonymous'}
      loading="lazy"
      decoding="async"
      onError={() => setAttempt((a) => a + 1)}
    />
  )
}
