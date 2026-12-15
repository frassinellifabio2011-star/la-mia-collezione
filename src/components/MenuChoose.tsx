// «Scegli»: quali voci tenere in alto nel menu di Valore e Mercato
import { Pin } from 'lucide-react'
import { saveMenuPref, thisMonthKey, type MenuPage } from '../lib/menu'
import { MAX_PINS, useAt, type MenuPref, type Use } from '../lib/menuCore'
import { showToast } from '../lib/toast'
import { Sheet } from './Sheet'
import type { MenuItem } from './SmartMenu'

const times = (n: number) => (n === 0 ? 'non aperta questo mese' : n === 1 ? 'aperta 1 volta questo mese' : `aperta ${n} volte questo mese`)

export function MenuChoose({ page, items, pref, uses, onClose }: { page: MenuPage; items: MenuItem[]; pref: MenuPref; uses: Record<string, Use>; onClose: () => void }) {
  const n = (id: string) => useAt(uses[id], thisMonthKey()).n
  const pinned = items.filter((i) => pref.pins.includes(i.to))
  const others = items.filter((i) => !pref.pins.includes(i.to)).sort((a, b) => n(b.to) - n(a.to))
  const toggle = (id: string) => {
    const on = pref.pins.includes(id)
    if (!on && pinned.length >= MAX_PINS) return showToast(`Puoi fissarne al massimo ${MAX_PINS}: togline una prima`, { tone: 'error' })
    void saveMenuPref(page, { ...pref, pins: on ? pref.pins.filter((p) => p !== id) : [...pref.pins, id] })
  }
  const row = (it: MenuItem) => {
    const on = pref.pins.includes(it.to)
    return (
      <div key={it.to} className="lp-row">
        <it.Icon />
        <span className="lp-t">
          <b>{it.label}</b>
          <small>{times(n(it.to))}</small>
        </span>
        <button className={`sm-pin ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Fissa ${it.label} in alto`} onClick={() => toggle(it.to)}>
          <Pin />
        </button>
      </div>
    )
  }
  return (
    <Sheet label="Scegli le tue voci" onClose={onClose}>
      {(close) => (
        <div className="sm-sheet">
          <h2>Le tue</h2>
          <p className="muted small">Tocca la puntina per fissare una voce in alto, fino a {MAX_PINS}.</p>
          <div className="lp">
            <div className="lp-row">
              <span className="lp-t">
                <b>Scegli tu per me</b>
                <small>in alto vanno quelle che apri di più; le fissate restano</small>
              </span>
              <button className="sw" role="switch" aria-checked={pref.auto} aria-label="Scegli tu per me" onClick={() => void saveMenuPref(page, { ...pref, auto: !pref.auto })} />
            </div>
          </div>
          {pinned.length > 0 && (
            <>
              <div className="pg-sec-h">
                <h2>Fissate</h2>
                <span className="num">{pinned.length}</span>
              </div>
              <div className="lp">{pinned.map(row)}</div>
            </>
          )}
          <div className="pg-sec-h">
            <h2>{pinned.length ? 'Le altre' : 'Tutte'}</h2>
          </div>
          <div className="lp">{others.map(row)}</div>
          <button className="btn" onClick={close}>
            Fatto
          </button>
        </div>
      )}
    </Sheet>
  )
}
