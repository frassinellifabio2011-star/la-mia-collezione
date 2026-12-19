package it.lamiacollezione.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.net.Uri
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

const val ACTION_REFRESH = "it.lamiacollezione.widget.REFRESH"
private const val SMALL = 0
private const val MEDIUM = 1
private const val LARGE = 2

abstract class BaseWidget(private val size: Int) : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        for (id in ids) Widgets.draw(ctx, mgr, id, size)
        // dati vecchi di più di 20 minuti: li chiedo di nuovo
        if (System.currentTimeMillis() - Store.fetchedAt(ctx) > 20 * 60 * 1000) Widgets.refresh(ctx, goAsync())
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) Widgets.refresh(ctx, goAsync()) else super.onReceive(ctx, intent)
    }
}

class SmallWidget : BaseWidget(SMALL)
class MediumWidget : BaseWidget(MEDIUM)
class LargeWidget : BaseWidget(LARGE)

object Widgets {
    private val kinds = listOf(SMALL to SmallWidget::class.java, MEDIUM to MediumWidget::class.java, LARGE to LargeWidget::class.java)

    /** Chiede i dati e ridisegna tutti i widget */
    fun refresh(ctx: Context, pending: android.content.BroadcastReceiver.PendingResult?) {
        Thread {
            try {
                Store.refresh(ctx)
                updateAll(ctx)
            } finally {
                pending?.finish()
            }
        }.start()
    }

    fun updateAll(ctx: Context) {
        val mgr = AppWidgetManager.getInstance(ctx)
        for ((size, cls) in kinds) for (id in mgr.getAppWidgetIds(ComponentName(ctx, cls))) draw(ctx, mgr, id, size)
    }

    fun drawOne(ctx: Context, id: Int) {
        val mgr = AppWidgetManager.getInstance(ctx)
        val info = mgr.getAppWidgetInfo(id) ?: return
        val size = kinds.firstOrNull { it.second.name == info.provider.className }?.first ?: return
        draw(ctx, mgr, id, size)
    }

    private fun color(ctx: Context, res: Int) = ctx.getColor(res)

    private fun open(ctx: Context, req: Int, page: String?): PendingIntent {
        val url = if (page != null && page.startsWith("#")) APP + page else APP
        val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(ctx, req, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun openLink(ctx: Context, req: Int): PendingIntent {
        val i = Intent(ctx, LinkActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(ctx, req, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun whenText(at: Long?): String {
        if (at == null) return ""
        val d = Calendar.getInstance().apply { timeInMillis = at }
        val now = Calendar.getInstance()
        val hm = SimpleDateFormat("HH:mm", Locale.ITALY).format(Date(at))
        if (d.get(Calendar.YEAR) == now.get(Calendar.YEAR) && d.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)) return "oggi $hm"
        now.add(Calendar.DAY_OF_YEAR, -1)
        if (d.get(Calendar.YEAR) == now.get(Calendar.YEAR) && d.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)) return "ieri $hm"
        return SimpleDateFormat("d MMM", Locale.ITALY).format(Date(at))
    }

    fun draw(ctx: Context, mgr: AppWidgetManager, id: Int, size: Int) {
        val layout = when (size) { SMALL -> R.layout.w_small; MEDIUM -> R.layout.w_medium; else -> R.layout.w_large }
        val v = RemoteViews(ctx.packageName, layout)
        val linked = Store.key(ctx) != null
        val data = Store.cached(ctx)
        val err = Store.error(ctx)
        val muted = color(ctx, R.color.w_muted)

        if (!linked || data == null) {
            v.setTextViewText(R.id.value, "—")
            v.setTextViewText(R.id.sub, if (!linked) "Tocca per collegare" else err ?: "Carico…")
            v.setTextColor(R.id.sub, muted)
            v.setOnClickPendingIntent(R.id.root, openLink(ctx, id * 100))
        } else {
            val value = data.value
            v.setTextViewText(R.id.value, if (value == null) "—" else euro(value, size != SMALL))
            v.setOnClickPendingIntent(R.id.root, open(ctx, id * 100, "#/valore"))
            v.setTextViewText(R.id.sub, subLine(ctx, data, size, err))
            v.setTextColor(R.id.sub, muted)
            if (data.spark.size >= 2) v.setImageViewBitmap(R.id.spark, spark(ctx, data.spark, size))
        }

        when (size) {
            SMALL -> {
                val n = data?.count ?: 0
                v.setViewVisibility(R.id.badge, if (n > 0) View.VISIBLE else View.GONE)
                v.setTextViewText(R.id.badge, n.toString())
            }
            MEDIUM -> {
                v.setTextViewText(R.id.time, if (data != null) whenText(data.at) else "")
                buttons(ctx, v, id, false)
            }
            LARGE -> {
                val i = Intent(ctx, LargeWidget::class.java).setAction(ACTION_REFRESH)
                v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(ctx, id * 100 + 50, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
                v.setInt(R.id.refresh, "setColorFilter", muted)
                rows(ctx, v, id, data)
                buttons(ctx, v, id, true)
            }
        }
        mgr.updateAppWidget(id, v)
    }

    private fun subLine(ctx: Context, d: WData, size: Int, err: String?): CharSequence {
        val sb = SpannableStringBuilder()
        val delta = d.delta
        val upColor = color(ctx, R.color.w_ok)
        val downColor = color(ctx, R.color.w_down)
        if (size == SMALL) {
            if (delta != null && d.value != null && d.value - delta > 0) {
                val pct = delta / (d.value - delta) * 100
                val s = String.format(Locale.ITALY, "%s%.1f%% da ieri", if (pct >= 0) "+" else "−", kotlin.math.abs(pct))
                sb.append(s, ForegroundColorSpan(if (pct >= 0) upColor else downColor), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else sb.append("${count(d.cards)} carte")
            return sb
        }
        if (delta != null && delta != 0.0) {
            sb.append("${signedEuro(delta)} da ieri", ForegroundColorSpan(if (delta >= 0) upColor else downColor), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            sb.append(" · ")
        }
        if (size == LARGE) sb.append(if (err != null) err.lowercase(Locale.ITALY) else "aggiornato ${whenText(d.at)}")
        else sb.append("${count(d.cards)} carte")
        return sb
    }

    private fun buttons(ctx: Context, v: RemoteViews, id: Int, large: Boolean) {
        val ids = listOf(
            Triple(R.id.b1, R.id.bi1, R.id.bt1), Triple(R.id.b2, R.id.bi2, R.id.bt2),
            Triple(R.id.b3, R.id.bi3, R.id.bt3), Triple(R.id.b4, R.id.bi4, R.id.bt4),
        )
        Store.buttons(ctx, id, large).forEachIndexed { i, c ->
            val (b, icon, text) = ids[i]
            val first = i == 0
            v.setInt(b, "setBackgroundResource", if (first) R.drawable.w_primary else R.drawable.w_btn)
            val fg = color(ctx, if (first) R.color.w_primary_text else R.color.w_btn_text)
            v.setImageViewResource(icon, c.icon)
            v.setInt(icon, "setColorFilter", fg)
            v.setTextViewText(text, c.label)
            v.setTextColor(text, fg)
            v.setContentDescription(b, c.label)
            v.setOnClickPendingIntent(b, open(ctx, id * 100 + 1 + i, c.page))
        }
    }

    private fun rows(ctx: Context, v: RemoteViews, id: Int, d: WData?) {
        val rows = listOf(
            listOf(R.id.r1, R.id.rd1, R.id.rt1, R.id.rb1), listOf(R.id.r2, R.id.rd2, R.id.rt2, R.id.rb2), listOf(R.id.r3, R.id.rd3, R.id.rt3, R.id.rb3),
        )
        val items = d?.items ?: emptyList()
        v.setTextViewText(R.id.count, if ((d?.count ?: 0) > 0) "${d!!.count} ${if (d.count == 1) "avviso" else "avvisi"}" else "")
        v.setViewVisibility(R.id.empty, if (d != null && items.isEmpty()) View.VISIBLE else View.GONE)
        rows.forEachIndexed { i, r ->
            val item = items.getOrNull(i)
            v.setViewVisibility(r[0], if (item != null) View.VISIBLE else View.GONE)
            if (item != null) {
                v.setInt(r[1], "setColorFilter", color(ctx, when (item.color) { "gold" -> R.color.w_gold; "grey" -> R.color.w_grey; else -> R.color.w_red }))
                v.setTextViewText(r[2], item.title)
                v.setTextViewText(r[3], item.body)
                v.setOnClickPendingIntent(r[0], open(ctx, id * 100 + 10 + i, item.page))
            }
        }
    }

    /** Il piccolo grafico del valore negli ultimi 30 giorni */
    private fun spark(ctx: Context, pts: List<Double>, size: Int): Bitmap {
        val dens = ctx.resources.displayMetrics.density
        val w = ((if (size == SMALL) 140 else 88) * dens).toInt()
        val h = ((if (size == SMALL) 28 else 34) * dens).toInt()
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val min = pts.min()
        val max = pts.max()
        val pad = 4 * dens
        val span = if (max - min < 0.01) 1.0 else max - min
        fun x(i: Int) = pad + (w - 2 * pad) * i / (pts.size - 1).toFloat()
        fun y(p: Double) = (h - pad - (h - 2 * pad) * ((p - min) / span)).toFloat()
        val path = Path()
        pts.forEachIndexed { i, p -> if (i == 0) path.moveTo(x(i), y(p)) else path.lineTo(x(i), y(p)) }
        val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2 * dens
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
            color = color(ctx, R.color.w_text)
        }
        c.drawPath(path, line)
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = color(ctx, R.color.w_gold) }
        c.drawCircle(x(pts.size - 1), y(pts.last()), 3 * dens, dot)
        return bmp
    }
}
