import { Award, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { CardRec, CopyLot, OwnedRec, Variant } from '../db'
import { deleteLot, newLotId, saveLot, setCardLocation } from '../lib/catalog'
import { LOCATIONS_LIST_ID } from '../lib/locations'
import { condFactor, CONDS, euro, lotNoPrice, lotValue, GRADERS, LANGS, VARIANT_LABEL, variantsOf } from '../lib/value'

/** Descrizione breve di un gruppo di copie: "2× IT · NM · 1ª ed." */
export function lotLabel(l: CopyLot, showVariant: boolean) {
  return [
    `${l.n}×`,
    showVariant ? VARIANT_LABEL[l.variant] : '',
    l.lang,
    l.cond,
    l.firstEd ? '1ª ed.' : '',
    l.grade ? `${l.grade.by} ${l.grade.score}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "Le tue copie": lingua, condizioni, gradazione e posizione */
export function CopiesBox({ card, owned }: { card: CardRec; owned?: OwnedRec }) {
  const [editing, setEditing] = useState<CopyLot | null>(null)
  const variants = variantsOf(card, owned)
  const lots = owned?.lots ?? []
  const total = owned?.total ?? 0

  const startNew = () =>
    setEditing({
      id: newLotId(),
      variant: variants.find((v) => (owned?.qty[v] ?? 0) > 0) ?? 'normal',
      n: 1,
      lang: 'IT',
      cond: 'NM',
    })

  return (
    <div className="copies-box">
      <div className="copies-head">
        <span className="eyebrow">Le tue copie</span>
        {!editing && (
          <button className="link-btn" onClick={startNew}>
            <Plus size={14} /> Dettagli copia
          </button>
        )}
      </div>

      {lots.length > 0 && !editing && (
        <div className="lots">
          {lots.map((l) => {
            const unknown = lotNoPrice(card, l)
            const each = unknown ? undefined : lotValue(card, l)
            const off = l.value == null && each != null ? Math.round((1 - condFactor(l.cond)) * 100) : 0
            return (
            <div key={l.id} className={`lot ${l.grade ? 'graded' : ''}`}>
              {l.grade && <Award className="lot-icon" />}
              <span className="lot-main">
                <span>{lotLabel(l, variants.length > 1)}</span>
                {unknown && <span className="muted small">Prezzo della 1ª edizione non disponibile: tocca la matita e scrivilo in «Valore per copia»</span>}
                {(l.location || each != null) && (
                  <span className="muted small">
                    {l.location ? l.location : ''}
                    {each != null && (
                      <span className="sp">
                        {l.location ? ' · ' : ''}
                        {euro(each)} cad.{off > 0 && <span className="lot-off"> · −{off}% per le condizioni</span>}
                      </span>
                    )}
                  </span>
                )}
              </span>
              <button className="wish-remove" onClick={() => setEditing(l)} aria-label="Modifica">
                <Pencil />
              </button>
            </div>
            )
          })}
        </div>
      )}
      {lots.length === 0 && !editing && total > 0 && (
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Aggiungi lingua, condizioni o gradazione (PSA, CGC, BGS) delle tue copie.
        </p>
      )}

      {editing && (
        <LotEditor
          card={card}
          lot={editing}
          variants={variants}
          onCancel={() => setEditing(null)}
          onDelete={lots.some((l) => l.id === editing.id) ? () => deleteLot(card, editing.id).then(() => setEditing(null)) : undefined}
          onSave={(l) => saveLot(card, l).then(() => setEditing(null))}
        />
      )}

      <label className="field location-field">
        <span>
          <MapPin size={13} /> Dove si trova
        </span>
        <input
          list={LOCATIONS_LIST_ID}
          placeholder="es. Raccoglitore rosso, pag. 12"
          defaultValue={owned?.location ?? ''}
          key={`loc-${card.key}-${owned?.location ?? ''}`}
          onBlur={(e) => {
            if ((e.target.value.trim() || undefined) !== owned?.location) setCardLocation(card, e.target.value)
          }}
        />
      </label>
    </div>
  )
}

function LotEditor({
  card,
  lot,
  variants,
  onSave,
  onCancel,
  onDelete,
}: {
  card: CardRec
  lot: CopyLot
  variants: Variant[]
  onSave: (l: CopyLot) => void
  onCancel: () => void
  onDelete?: () => void
}) {
  const [l, setL] = useState<CopyLot>(lot)
  const [graded, setGraded] = useState(!!lot.grade)
  const up = (c: Partial<CopyLot>) => setL((x) => ({ ...x, ...c }))

  return (
    <div className="lot-editor">
      {variants.length > 1 && (
        <div className="row gap wrap">
          {variants.map((v) => (
            <button key={v} type="button" className={`chip ${l.variant === v ? 'active' : ''}`} onClick={() => up({ variant: v })}>
              {VARIANT_LABEL[v]}
            </button>
          ))}
        </div>
      )}
      <div className="lot-row">
        <span className="lot-label">Copie</span>
        <div className="stepper">
          <button type="button" onClick={() => up({ n: Math.max(1, l.n - 1) })} aria-label="Meno">
            −
          </button>
          <span className="qty num">{l.n}</span>
          <button type="button" className="add" onClick={() => up({ n: l.n + 1 })} aria-label="Più">
            +
          </button>
        </div>
      </div>
      <div className="lot-row wrap">
        <span className="lot-label">Lingua</span>
        <div className="row gap wrap">
          {LANGS.map((x) => (
            <button key={x} type="button" className={`chip small-chip ${l.lang === x ? 'active' : ''}`} onClick={() => up({ lang: l.lang === x ? undefined : x })}>
              {x}
            </button>
          ))}
        </div>
      </div>
      {!graded && (
        <div className="lot-row wrap">
          <span className="lot-label">Condizioni</span>
          <div className="row gap wrap">
            {CONDS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                className={`chip small-chip ${l.cond === c.id ? 'active' : ''}`}
                onClick={() => up({ cond: l.cond === c.id ? undefined : c.id })}
              >
                {c.id}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="row gap wrap">
        <button type="button" className={`chip ${l.firstEd ? 'active' : ''}`} onClick={() => up({ firstEd: !l.firstEd })}>
          Prima edizione
        </button>
        <button
          type="button"
          className={`chip ${graded ? 'active' : ''}`}
          onClick={() => {
            setGraded(!graded)
            up(graded ? { grade: undefined } : { grade: { by: 'PSA', score: '10' }, cond: undefined })
          }}
        >
          <Award size={14} /> Gradata
        </button>
      </div>
      {graded && l.grade && (
        <>
          <div className="row gap wrap">
            {GRADERS.map((g) => (
              <button key={g} type="button" className={`chip small-chip ${l.grade!.by === g ? 'active' : ''}`} onClick={() => up({ grade: { ...l.grade!, by: g } })}>
                {g}
              </button>
            ))}
          </div>
          <div className="two-col">
            <label className="field narrow">
              <span>Voto</span>
              <input inputMode="decimal" value={l.grade.score} onChange={(e) => up({ grade: { ...l.grade!, score: e.target.value } })} />
            </label>
            <label className="field">
              <span>Numero certificato</span>
              <input value={l.grade.cert ?? ''} onChange={(e) => up({ grade: { ...l.grade!, cert: e.target.value || undefined } })} />
            </label>
          </div>
        </>
      )}
      <div className="two-col">
        <label className="field">
          <span>Valore per copia (€)</span>
          <input
            inputMode="decimal"
            placeholder={graded ? 'es. 120' : lotNoPrice(card, { ...l, value: undefined }) ? 'vuoto = non conta' : 'vuoto = prezzo di mercato'}
            value={l.value ?? ''}
            onChange={(e) => up({ value: e.target.value === '' ? undefined : Number(e.target.value.replace(',', '.')) || 0 })}
          />
        </label>
        <label className="field">
          <span>Posizione</span>
          <input list={LOCATIONS_LIST_ID} value={l.location ?? ''} onChange={(e) => up({ location: e.target.value || undefined })} placeholder="se diversa" />
        </label>
      </div>
      <div className="row gap wrap">
        <button className="btn small" onClick={() => onSave({ ...l, grade: graded ? l.grade : undefined })}>
          Salva
        </button>
        <button className="btn ghost small" onClick={onCancel}>
          Annulla
        </button>
        {onDelete && (
          <button className="btn danger small" onClick={onDelete}>
            <Trash2 />
            Togli dettagli
          </button>
        )}
      </div>
    </div>
  )
}
