import { useLiveQuery } from 'dexie-react-hooks'
import { ImageOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../db'

/** URL temporaneo per un'immagine salvata nel database */
export function useImageUrl(key?: string) {
  const blob = useLiveQuery(() => (key ? db.images.get(key).then((i) => i?.blob) : undefined), [key])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export function Photo({ imageKey, alt = '', className = '' }: { imageKey?: string; alt?: string; className?: string }) {
  const url = useImageUrl(imageKey)
  if (!imageKey) {
    return (
      <div className={`photo placeholder ${className}`}>
        <ImageOff />
      </div>
    )
  }
  if (!url) return <div className={`photo loading ${className}`} />
  return <img className={`photo ${className}`} src={url} alt={alt} decoding="async" />
}
