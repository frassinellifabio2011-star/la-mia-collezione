package it.lamiacollezione.widget

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.LinearLayout
import android.widget.TextView

/** La schermata dell'app del widget: riceve la chiave da La Mia Collezione e dice se è tutto a posto */
class LinkActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    private lateinit var detail: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        take(intent)
        build()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        take(intent)
        check()
    }

    /** lmcwidget://collega?k=… : la chiave arriva dal Profilo dell'app */
    private fun take(i: Intent?) {
        val k = i?.data?.takeIf { it.scheme == "lmcwidget" }?.getQueryParameter("k")
        if (k != null && Regex("^[0-9a-f]{48}$").matches(k)) Store.setKey(this, k)
    }

    private fun build() {
        val l = Look(this)
        val col = l.page(this)
        col.addView(l.title("WIDGET", "La Mia Collezione · sulla Home di Android"))

        val st = l.card()
        status = l.bold("")
        detail = l.small("")
        st.addView(status)
        st.addView(detail)
        st.addView(l.button("Aggiorna adesso", false) { check() })
        col.addView(st)

        val how = l.card()
        how.addView(l.bold("Mettilo sulla Home"))
        how.addView(l.small("Tieni premuto su uno spazio vuoto della Home, tocca Widget e cerca La Mia Collezione. Ci sono tre misure: piccola, media (con 4 pulsanti) e grande (con le cose da fare). Per cambiare i pulsanti tieni premuto il widget e tocca la matita o Impostazioni."))
        col.addView(how)

        col.addView(l.button("Apri La Mia Collezione", true) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$APP#/widget")))
        })
        check()
    }

    private fun check() {
        val l = Look(this)
        if (Store.key(this) == null) {
            status.text = "Non ancora collegato"
            status.setTextColor(l.red)
            detail.text = "Apri La Mia Collezione, vai in Profilo › Widget e tocca «Collega il widget»."
            return
        }
        status.text = "Controllo il collegamento…"
        status.setTextColor(l.text)
        detail.text = ""
        Thread {
            // appena collegato l'app sta ancora salvando la chiave: qualche tentativo
            var err: String? = null
            for (attempt in 0 until 4) {
                err = Store.refresh(this)
                if (err == null || err == "Senza rete") break
                Thread.sleep(2500)
            }
            Widgets.updateAll(this)
            val d = Store.cached(this)
            main.post {
                if (err == null && d != null) {
                    status.text = "Collegato"
                    status.setTextColor(l.ok)
                    detail.text = (d.value?.let { "La collezione vale ${euro(it)}. " } ?: "") + "Il valore si aggiorna ogni notte con i prezzi nuovi."
                } else {
                    status.text = if (err == "Senza rete") "Senza rete" else "Non collegato"
                    status.setTextColor(l.red)
                    detail.text = err ?: ""
                }
            }
        }.start()
    }
}
