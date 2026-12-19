// Profilo › Widget: scarica la piccola app del widget, collegala con un tocco, mettila sulla Home.
import { Check, Download, Link2, Loader2, Unlink } from 'lucide-react'
import { useState } from 'react'
import { PageHead } from '../components/SectionNav'
import { showToast } from '../lib/toast'
import { linkWidget, prepareKey, unlinkWidget, WIDGET_APK, widgetIntent, widgetKey, widgetLinkedAt } from '../lib/widget'

export function WidgetPage() {
  const [linked, setLinked] = useState(!!widgetKey())
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(prepareKey)
  const at = widgetLinkedAt()
  const android = /android/i.test(navigator.userAgent)

  // il tocco apre subito l'app del widget (con la chiave); intanto la chiave si salva su Firebase
  const link = async () => {
    setBusy(true)
    try {
      await linkWidget(key)
      setLinked(true)
    } catch {
      showToast('Non riesco a collegarlo: controlla la rete e tocca di nuovo')
    } finally {
      setBusy(false)
    }
  }

  const unlink = async () => {
    setBusy(true)
    try {
      await unlinkWidget()
      setLinked(false)
      setKey(prepareKey())
      showToast('Widget scollegato: non riceverà più dati')
    } catch {
      showToast('Non riesco a scollegarlo: controlla la rete e riprova')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-pad narrow-page wdg-page">
      <PageHead section="profilo" title="Widget" meta="sulla Home del telefono Android" />
      {!android && <p className="muted small">Il widget funziona solo su Android: apri questa pagina dal telefono.</p>}

      <ol className="wdg-steps">
        <li className="wdg-step">
          <span className="wdg-n num">1</span>
          <div className="wdg-t">
            <b>Scarica il widget</b>
            <small>È una piccola app separata, gratis, fatta solo per te. Android ti chiederà il permesso di installarla perché non viene dal Play Store.</small>
            <a className="btn" href={WIDGET_APK}>
              <Download aria-hidden="true" /> Scarica (meno di 1 MB)
            </a>
          </div>
        </li>
        <li className="wdg-step">
          <span className="wdg-n num">2</span>
          <div className="wdg-t">
            <b>Collegalo alla tua collezione</b>
            <small>Un tocco e il widget riceve la sua chiave. Non serve scrivere niente.</small>
            <a className="btn ghost" href={widgetIntent(key)} onClick={() => void link()} aria-disabled={busy}>
              {busy ? <Loader2 className="spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />} {linked ? 'Collega di nuovo' : 'Collega il widget'}
            </a>
          </div>
        </li>
        <li className="wdg-step">
          <span className="wdg-n num">3</span>
          <div className="wdg-t">
            <b>Mettilo sulla Home</b>
            <small>Tieni premuto su uno spazio vuoto della Home, tocca Widget e cerca La Mia Collezione. Scegli la misura e i 4 pulsanti.</small>
          </div>
        </li>
      </ol>

      {linked && (
        <div className="wdg-state">
          <Check aria-hidden="true" className="wdg-ok" />
          <span className="lp-t">
            <b>Collegato</b>
            <small>{at ? `dal ${new Date(at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}` : ''} · il valore si aggiorna ogni notte</small>
          </span>
          <button className="btn ghost small danger-t" onClick={() => void unlink()} disabled={busy}>
            <Unlink aria-hidden="true" /> Scollega
          </button>
        </div>
      )}
      <p className="muted small">
        Il widget mostra il valore con i prezzi della notte e le carte che avevi l’ultima volta che hai aperto l’app. Gli avvisi sono gli stessi delle notifiche e di Telegram.
      </p>
    </div>
  )
}
