import { PageSkeleton } from '../components/Skeleton'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Check, ChevronLeft, ImagePlus, Loader2, ScanText, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { addTombstones, db, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { Photo } from '../components/Photo'
import { setUrl } from '../components/common'
import { changeQty, updateCardByUser } from '../lib/catalog'
import { recognizeCustomCard } from '../lib/recognize'
import { showToast } from '../lib/toast'
import { savePhoto } from '../lib/uniques'

interface Shot {
  id: string
  photo: string // chiave della foto nel database
  card?: string // carta a cui è assegnata
  status: 'reading' | 'found' | 'guess' | 'manual'
  by?: 'numero' | 'nome'
}

/** Foto delle carte di un set personalizzato: tante insieme, abbinate leggendo il numero */
export function BulkPhotosPage() {
  const setKey = decodeURIComponent(useParams().key ?? '')
  const navigate = useNavigate()
  const set = useLiveQuery(() => db.sets.get(setKey), [setKey])
  const cards = useLiveQuery(() => db.cards.where('setKey').equals(setKey).sortBy('idx'), [setKey])
  const [shots, setShots] = useState<Shot[]>([])
  const [markOwned, setMarkOwned] = useState(true)
  const [saving, setSaving] = useState(false)
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const saved = useRef(false)
  const queue = useRef<Promise<void>>(Promise.resolve())

  // foto caricate ma non salvate: se esci le cancelliamo
  const shotsRef = useRef<Shot[]>([])
  shotsRef.current = shots
  useEffect(
    () => () => {
      if (!saved.current) db.images.bulkDelete(shotsRef.current.map((s) => s.photo))
    },
    [],
  )

  const byKey = useMemo(() => new Map((cards ?? []).map((c) => [c.key, c])), [cards])
  const taken = new Set(shots.map((s) => s.card).filter(Boolean))
  // prossima carta senza foto (per chi fotografa in ordine)
  const nextFree = () => (cards ?? []).find((c) => !c.photoKey && !c.hasPhoto && !taken.has(c.key))?.key

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || !cards) return
    const ownedKeys = new Set((await db.owned.where('setKey').equals(setKey).toArray()).filter((o) => o.total > 0).map((o) => o.cardKey))
    for (const f of [...files]) {
      const id = Math.random().toString(36).slice(2)
      const photo = await savePhoto(f)
      setShots((s) => [...s, { id, photo, status: 'reading' }])
      // la lettura dei numeri va in fila, una foto alla volta
      queue.current = queue.current.then(async () => {
        const taken = new Set(shotsRef.current.map((s) => s.card).filter(Boolean))
        let hit: Awaited<ReturnType<typeof recognizeCustomCard>>
        try {
          hit = await recognizeCustomCard(
            f,
            cards.map((c) => ({ key: c.key, num: c.num, name: c.name, owned: ownedKeys.has(c.key), taken: taken.has(c.key) || !!(c.photoKey || c.hasPhoto) })),
          )
        } catch {
          /* lettore non disponibile (offline la prima volta): si assegna a mano */
        }
        setShots((list) =>
          list.map((x) => {
            if (x.id !== id) return x
            const usedElsewhere = hit && list.some((o) => o.id !== id && o.card === hit.key)
            return hit && !usedElsewhere ? { ...x, card: hit.key, by: hit.by, status: hit.sure ? 'found' : 'guess' } : { ...x, status: 'manual' }
          }),
        )
      })
    }
  }

  const save = async () => {
    setSaving(true)
    saved.current = true
    let n = 0
    for (const s of shots) {
      const card = s.card ? byKey.get(s.card) : undefined
      if (!card) {
        await db.images.delete(s.photo)
        continue
      }
      const old = card.photoKey ?? (card.hasPhoto ? card.key : undefined)
      await updateCardByUser(card.key, { photoKey: s.photo, hasPhoto: false })
      if (old && old !== s.photo) {
        await db.images.delete(old)
        await addTombstones([old])
      }
      if (markOwned) {
        const o = await db.owned.get(card.key)
        if (!o?.total) await changeQty(card, 'normal', 1)
      }
      n++
    }
    showToast(`${n} foto salvate`)
    navigate(setUrl(setKey), { replace: true })
  }

  if (!set || !cards) return <PageSkeleton kind="grid" />
  const withPhoto = cards.filter((c) => c.photoKey || c.hasPhoto).length
  const reading = shots.filter((s) => s.status === 'reading').length
  const ready = shots.filter((s) => s.card).length

  return (
    <div className="page-pad narrow-page bulk">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">{set.name}</div>
          <h1>Foto delle carte</h1>
        </div>
      </header>

      <section className="card-box">
        <p className="muted" style={{ marginTop: 0 }}>
          Fotografa le tue carte (anche tante insieme): leggo il <b>numero</b> stampato su ognuna (o il <b>nome</b>, se il numero non c'è) e la metto al posto giusto. Le foto restano
          sul tuo dispositivo. Ora {withPhoto}/{cards.length} carte hanno una foto.
        </p>
        <div className="row gap wrap">
          <button className="btn" onClick={() => camRef.current?.click()}>
            <Camera />
            Scatta
          </button>
          <button className="btn ghost" onClick={() => galRef.current?.click()}>
            <ImagePlus />
            Dalla galleria (più foto)
          </button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => addFiles(e.target.files)} />
        <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <p className="muted small" style={{ marginBottom: 0 }}>
          Consiglio: carta dritta, buona luce, numero ben visibile. Se un numero non si legge, scegli tu la carta dall'elenco.
        </p>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Hai il set su Kyub?{' '}
          <button className="link-btn" onClick={() => navigate('/importa/kyub')}>
            Importa dagli screenshot di Kyub
          </button>
        </p>
      </section>

      {shots.length > 0 && (
        <>
          <div className="bulk-summary">
            <span>
              {reading > 0 ? (
                <>
                  <Loader2 className="spin" /> Leggo i numeri… ({shots.length - reading}/{shots.length})
                </>
              ) : (
                <>
                  <ScanText /> {ready}/{shots.length} foto abbinate
                </>
              )}
            </span>
          </div>
          <div className="bulk-list">
            {shots.map((s) => {
              const card = s.card ? byKey.get(s.card) : undefined
              return (
                <div key={s.id} className={`bulk-row st-${s.status}`}>
                  <Photo imageKey={s.photo} className="bulk-photo" />
                  <div className="bulk-main">
                    <span className={`bulk-status ${s.status}`}>
                      {s.status === 'reading' ? (
                        <>
                          <Loader2 className="spin" /> leggo il numero…
                        </>
                      ) : s.status === 'found' ? (
                        <>
                          <Check /> {s.by === 'nome' ? 'nome letto' : 'numero letto'}
                        </>
                      ) : s.status === 'guess' ? (
                        s.by === 'nome' ? 'nome letto: più carte con questo nome, controlla' : 'forse è questa: controlla'
                      ) : (
                        'scegli la carta'
                      )}
                    </span>
                    <select
                      value={s.card ?? ''}
                      disabled={s.status === 'reading'}
                      onChange={(e) =>
                        setShots((l) => l.map((x) => (x.id === s.id ? { ...x, card: e.target.value || undefined, status: e.target.value ? 'found' : 'manual' } : x)))
                      }
                    >
                      <option value="">— nessuna —</option>
                      {cards.map((c: CardRec) => (
                        <option key={c.key} value={c.key} disabled={taken.has(c.key) && s.card !== c.key}>
                          {c.num} · {c.name}
                          {c.photoKey || c.hasPhoto ? ' (ha già una foto)' : ''}
                        </option>
                      ))}
                    </select>
                    {s.status !== 'reading' && s.status !== 'found' && !s.card && (
                      <button
                        className="link-btn"
                        onClick={() => {
                          const k = nextFree()
                          if (k) setShots((l) => l.map((x) => (x.id === s.id ? { ...x, card: k, status: 'found' } : x)))
                        }}
                      >
                        Assegna alla prossima carta senza foto
                      </button>
                    )}
                  </div>
                  {card && (
                    <div className="bulk-target">
                      <CardImage card={card} />
                    </div>
                  )}
                  <button
                    className="wish-remove"
                    onClick={() => {
                      db.images.delete(s.photo)
                      setShots((l) => l.filter((x) => x.id !== s.id))
                    }}
                    aria-label="Togli foto"
                  >
                    <X />
                  </button>
                </div>
              )
            })}
          </div>
          <label className="check" style={{ margin: '12px 0' }}>
            <input type="checkbox" checked={markOwned} onChange={(e) => setMarkOwned(e.target.checked)} />
            Segna come possedute le carte fotografate
          </label>
          <div className="row gap">
            <button className="btn" onClick={save} disabled={saving || reading > 0 || ready === 0}>
              {saving ? <Loader2 className="spin" /> : <Check />}
              Salva {ready} foto
            </button>
            <button className="btn ghost" onClick={() => navigate(-1)}>
              Annulla
            </button>
          </div>
        </>
      )}
    </div>
  )
}
