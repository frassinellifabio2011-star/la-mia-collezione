// Menu corto (Valore, Mercato): in alto le voci che usi, il resto raccolto in gruppi che si aprono
import { ChevronDown, ChevronRight, Pin, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { loadUses, thisMonthKey, useMenuPref, type MenuPage } from '../lib/menu'
import { topItems } from '../lib/menuCore'

const MenuChoose = lazy(() => import('./MenuChoose').then((m) => ({ default: m.MenuChoose })))

export interface MenuItem {
  to: string
  label: string
  sub: string
  Icon: LucideIcon
  group: string
  start?: boolean // in alto finché non sappiamo cosa usi
  pill?: string
  tone?: string
}
export interface MenuGroup {
  id: string
  title: string
  Icon: LucideIcon
}

function Row({ it, icon = true }: { it: MenuItem; icon?: boolean }) {
  return (
    <Link to={it.to} className="lp-row">
      {icon && <it.Icon />}
      <span className="lp-t">
        <b>{it.label}</b>
        <small>{it.sub}</small>
      </span>
      {it.pill && <span className={`pill ${it.tone ?? ''}`}>{it.pill}</span>}
      <ChevronRight className="chev" />
    </Link>
  )
}

const lower = (s: string) => s[0].toLowerCase() + s.slice(1)

export function SmartMenu({ page, items, groups }: { page: MenuPage; items: MenuItem[]; groups: MenuGroup[] }) {
  const pref = useMenuPref(page)
  const [uses] = useState(loadUses)
  const [open, setOpen] = useState<string[]>([])
  const [choosing, setChoosing] = useState(false)
  if (!pref) return null
  const ids = topItems(items.map((i) => i.to), items.filter((i) => i.start).map((i) => i.to), uses, pref, thisMonthKey())
  const top = items.filter((i) => ids.includes(i.to))
  const rest = groups.map((g) => ({ g, list: items.filter((i) => i.group === g.id && !ids.includes(i.to)) })).filter((x) => x.list.length)
  return (
    <>
      <section className="pg-sec" aria-label="Le tue" style={{ '--d': 1 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>Le tue</h2>
          <button className="sm-choose" onClick={() => setChoosing(true)}>
            <Pin aria-hidden="true" /> Scegli
          </button>
        </div>
        <div className="lp">
          {top.map((it) => (
            <Row key={it.to} it={it} />
          ))}
        </div>
      </section>
      {rest.length > 0 && (
        <section className="pg-sec" aria-label="Tutto il resto" style={{ '--d': 2 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Tutto il resto</h2>
          </div>
          <div className="lp">
            {rest.map(({ g, list }) => {
              const on = open.includes(g.id)
              return (
                <div key={g.id} className={`sm-group ${on ? 'open' : ''}`}>
                  <button className="lp-row" aria-expanded={on} onClick={() => setOpen(on ? open.filter((x) => x !== g.id) : [...open, g.id])}>
                    <g.Icon />
                    <span className="lp-t">
                      <b>{g.title}</b>
                      <small>{list.map((i) => lower(i.label)).join(', ')}</small>
                    </span>
                    <ChevronDown className="chev" />
                  </button>
                  {on && (
                    <div className="sm-sub">
                      {list.map((it) => (
                        <Row key={it.to} it={it} icon={false} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}
      {choosing && (
        <Suspense fallback={null}>
          <MenuChoose page={page} items={items} pref={pref} uses={uses} onClose={() => setChoosing(false)} />
        </Suspense>
      )}
    </>
  )
}
