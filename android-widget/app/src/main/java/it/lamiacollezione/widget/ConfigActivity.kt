package it.lamiacollezione.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/** Scelta dei 4 pulsanti del widget medio o grande */
class ConfigActivity : Activity() {
    private var id = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        id = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        // se si esce senza scegliere, il widget resta con i pulsanti di sempre
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))

        val info = AppWidgetManager.getInstance(this).getAppWidgetInfo(id)
        val large = info?.provider?.className == LargeWidget::class.java.name
        val chosen = Store.buttons(this, id, large).map { it.id }.toMutableList()

        val l = Look(this)
        val col = l.page(this)
        col.addView(l.title("I TUOI 4 PULSANTI", "Scegline 4: il primo è quello in nero"))
        val list = l.card()
        val order = TextView(this).apply { textSize = 13f; setTextColor(l.muted); setPadding(0, 0, 0, l.dp(8)) }
        fun showOrder() { order.text = "In ordine: " + chosen.mapNotNull { c -> CHOICES.find { it.id == c }?.label }.joinToString(" · ") }
        showOrder()
        list.addView(order)
        for (c in CHOICES) {
            val box = CheckBox(this).apply {
                text = c.label
                textSize = 15f
                setTextColor(l.text)
                isChecked = c.id in chosen
                minHeight = l.dp(48)
                buttonTintList = android.content.res.ColorStateList.valueOf(l.primary)
            }
            box.setOnCheckedChangeListener { b, on ->
                if (on) {
                    if (chosen.size >= 4) {
                        b.isChecked = false
                        Toast.makeText(this, "Ne puoi scegliere 4: togline prima uno", Toast.LENGTH_SHORT).show()
                        return@setOnCheckedChangeListener
                    }
                    chosen.add(c.id)
                } else chosen.remove(c.id)
                showOrder()
            }
            list.addView(box)
        }
        col.addView(list)
        col.addView(l.button("Fatto", true) {
            if (chosen.size != 4) {
                Toast.makeText(this, "Scegli 4 pulsanti", Toast.LENGTH_SHORT).show()
                return@button
            }
            Store.setButtons(this, id, chosen)
            Widgets.drawOne(this, id)
            finish()
        })
    }
}
