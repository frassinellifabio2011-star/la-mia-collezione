import { Flashlight, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../lib/toast'

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e']

/** Il lettore nativo c'è su Chrome Android; sul PC carichiamo quello di riserva solo se serve */
async function createDetector(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } })
    .BarcodeDetector
  if (Native) {
    const supported = (await Native.getSupportedFormats?.()) ?? FORMATS
    if (FORMATS.some((f) => supported.includes(f))) return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) })
  }
  const [{ BarcodeDetector, setZXingModuleOverrides }, wasm] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path) })
  return new BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector
}

/** Fotocamera a schermo intero che legge il codice a barre (EAN) */
export function BarcodeScanner({ onDetect, onClose }: { onDetect: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string>()
  const [torch, setTorch] = useState<MediaStreamTrack | null>(null)
  const [torchOn, setTorchOn] = useState(false)
  const [manual, setManual] = useState('')

  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    let raf = 0
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (stop) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const track = stream.getVideoTracks()[0]
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean }
        if (caps.torch) setTorch(track)
        const detector = await createDetector()
        let last = 0
        const loop = async (t: number) => {
          if (stop) return
          if (t - last > 180 && v.readyState >= 2) {
            last = t
            try {
              const codes = await detector.detect(v)
              const code = codes.find((c) => /^\d{8,14}$/.test(c.rawValue))?.rawValue
              if (code && !stop) {
                stop = true
                haptic(40)
                onDetect(code)
                return
              }
            } catch {
              /* fotogramma non leggibile: riproviamo */
            }
          }
          raf = requestAnimationFrame(loop)
        }
        raf = requestAnimationFrame(loop)
      } catch (e) {
        const name = (e as Error).name
        setError(
          name === 'NotAllowedError'
            ? 'Serve il permesso per usare la fotocamera: abilitalo nelle impostazioni del browser.'
            : name === 'NotFoundError'
              ? 'Nessuna fotocamera trovata su questo dispositivo.'
              : 'Non riesco ad avviare il lettore di codici a barre.',
        )
      }
    })()
    return () => {
      stop = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onDetect])

  const toggleTorch = async () => {
    if (!torch) return
    await torch.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] })
    setTorchOn((v) => !v)
  }

  return createPortal(
    <div className="scanner" role="dialog" aria-label="Scansione codice a barre">
      <video ref={video} playsInline muted />
      <div className="scanner-frame">
        <span className="scanner-line" />
      </div>
      <div className="scanner-top">
        <button className="scanner-btn" onClick={onClose} aria-label="Chiudi">
          <X />
        </button>
        {torch && (
          <button className={`scanner-btn ${torchOn ? 'on' : ''}`} onClick={toggleTorch} aria-label="Torcia">
            <Flashlight />
          </button>
        )}
      </div>
      <div className="scanner-bottom">
        {error ? <p className="scanner-error">{error}</p> : <p>Inquadra il codice a barre sul retro della custodia</p>}
        <form
          className="scanner-manual"
          onSubmit={(e) => {
            e.preventDefault()
            if (/^\d{8,14}$/.test(manual.trim())) onDetect(manual.trim())
          }}
        >
          <input
            inputMode="numeric"
            placeholder="…oppure scrivi il codice"
            value={manual}
            onChange={(e) => setManual(e.target.value.replace(/\D/g, ''))}
          />
          <button className="btn small" disabled={manual.length < 8}>
            OK
          </button>
        </form>
      </div>
    </div>,
    document.body,
  )
}
