package it.lamiacollezione.widget

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.NumberFormat
import java.util.Locale

/** Indirizzi: l'app (PWA) e il servizio del bot che prepara i dati del widget */
const val APP = "https://frassinellifabio2011-star.github.io/la-mia-collezione/"
const val API = "https://lmc-bot-nessuno6.vercel.app/api/widget"

/** I pulsanti tra cui scegliere: id, nome, icona, pagina dell'app */
data class Choice(val id: String, val label: String, val icon: Int, val page: String)

val CHOICES = listOf(
    Choice("rapido", "Rapido", R.drawable.i_rapido, "#/rapido"),
    Choice("foto", "Foto carta", R.drawable.i_foto, "#/riconosci"),
    Choice("fiera", "Fiera", R.drawable.i_fiera, "#/fiera"),
    Choice("cerca", "Cerca", R.drawable.i_cerca, "#/cerca"),
    Choice("chiedi", "Chiedi", R.drawable.i_chiedi, "#/chiedi"),
    Choice("bluray", "Blu-ray", R.drawable.i_bluray, "#/bluray?scan=1"),
    Choice("lista", "Lista fiera", R.drawable.i_lista, "#/fiera/lista"),
    Choice("sped", "Spedizioni", R.drawable.i_sped, "#/spedizioni"),
    Choice("conviene", "Mi conviene?", R.drawable.i_conviene, "#/conviene"),
    Choice("vendi", "Vendi doppie", R.drawable.i_vendi, "#/vendi"),
)
val DEFAULT_MEDIUM = listOf("rapido", "foto", "fiera", "cerca")
val DEFAULT_LARGE = listOf("rapido", "foto", "fiera", "chiedi")

data class Item(val title: String, val body: String, val page: String?, val color: String)

data class WData(
    val value: Double?,
    val delta: Double?,
    val cards: Int,
    val spark: List<Double>,
    val at: Long?,
    val items: List<Item>,
    val count: Int,
)

object Store {
    private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences("lmc", Context.MODE_PRIVATE)

    fun key(ctx: Context): String? = prefs(ctx).getString("key", null)
    fun setKey(ctx: Context, k: String?) = prefs(ctx).edit().putString("key", k).remove("data").apply()

    fun buttons(ctx: Context, id: Int, large: Boolean): List<Choice> {
        val saved = prefs(ctx).getString("btn_$id", null)?.split(",")?.filter { it.isNotBlank() }
        val ids = if (saved != null && saved.size == 4) saved else if (large) DEFAULT_LARGE else DEFAULT_MEDIUM
        return ids.mapNotNull { i -> CHOICES.find { it.id == i } }
    }
    fun setButtons(ctx: Context, id: Int, ids: List<String>) = prefs(ctx).edit().putString("btn_$id", ids.joinToString(",")).apply()

    /** Ultimi dati ricevuti (per mostrarli subito e senza rete) */
    fun cached(ctx: Context): WData? = prefs(ctx).getString("data", null)?.let { runCatching { parse(JSONObject(it)) }.getOrNull() }
    fun error(ctx: Context): String? = prefs(ctx).getString("err", null)
    fun fetchedAt(ctx: Context): Long = prefs(ctx).getLong("fetched", 0)

    /** Chiede i dati al servizio. Restituisce null se è andata bene, altrimenti il messaggio d'errore */
    fun refresh(ctx: Context): String? {
        val k = key(ctx) ?: return "Non collegato"
        return try {
            val c = URL("$API?k=$k").openConnection() as HttpURLConnection
            c.connectTimeout = 8000
            c.readTimeout = 8000
            val code = c.responseCode
            val body = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            c.disconnect()
            if (code in 200..299) {
                parse(JSONObject(body)) // controlla che si legga
                prefs(ctx).edit().putString("data", body).putLong("fetched", System.currentTimeMillis()).remove("err").apply()
                null
            } else {
                val msg = runCatching { JSONObject(body).optString("error") }.getOrNull()?.takeIf { it.isNotBlank() } ?: "Errore $code"
                if (code == 401) prefs(ctx).edit().remove("data").apply()
                prefs(ctx).edit().putString("err", msg).apply()
                msg
            }
        } catch (e: Exception) {
            val msg = "Senza rete"
            prefs(ctx).edit().putString("err", msg).apply()
            msg
        }
    }

    private fun parse(j: JSONObject): WData {
        val sp = j.optJSONArray("spark")
        val its = j.optJSONArray("items")
        return WData(
            value = if (j.isNull("v")) null else j.optDouble("v"),
            delta = if (j.isNull("d")) null else j.optDouble("d"),
            cards = j.optInt("n", 0),
            spark = (0 until (sp?.length() ?: 0)).map { sp!!.optDouble(it) },
            at = if (j.isNull("at")) null else j.optLong("at"),
            items = (0 until (its?.length() ?: 0)).map {
                val o = its!!.getJSONObject(it)
                Item(o.optString("t"), o.optString("b"), if (o.isNull("u")) null else o.optString("u"), o.optString("c", "red"))
            },
            count = j.optInt("count", 0),
        )
    }
}

private val IT = Locale.ITALY
fun euro(v: Double, decimals: Boolean = true): String {
    val f = NumberFormat.getNumberInstance(IT)
    f.minimumFractionDigits = if (decimals) 2 else 0
    f.maximumFractionDigits = if (decimals) 2 else 0
    return f.format(v) + " €"
}
fun signedEuro(v: Double) = (if (v >= 0) "+" else "−") + euro(kotlin.math.abs(v))
fun count(n: Int): String = NumberFormat.getNumberInstance(IT).format(n)
