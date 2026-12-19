package it.lamiacollezione.widget

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Pezzi grafici delle due schermate, nei colori dell'app (chiaro/scuro come il telefono) */
class Look(private val ctx: Context) {
    val dark = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val bg = if (dark) Color.parseColor("#050608") else Color.parseColor("#EFEFEC")
    val surface = ctx.getColor(R.color.w_bg)
    val line = ctx.getColor(R.color.w_line)
    val text = ctx.getColor(R.color.w_text)
    val muted = ctx.getColor(R.color.w_muted)
    val primary = ctx.getColor(R.color.w_primary)
    val onPrimary = ctx.getColor(R.color.w_primary_text)
    val ok = ctx.getColor(R.color.w_ok)
    val red = ctx.getColor(R.color.w_red)

    fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), ctx.resources.displayMetrics).toInt()

    fun page(a: Activity): LinearLayout {
        val col = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(28), dp(18), dp(24))
        }
        val scroll = ScrollView(ctx).apply { setBackgroundColor(bg); addView(col) }
        a.setContentView(scroll)
        a.window.statusBarColor = bg
        a.window.navigationBarColor = bg
        return col
    }

    fun title(t: String, sub: String) = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        addView(TextView(ctx).apply { text = t; textSize = 18f; letterSpacing = 0.1f; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL); setTextColor(this@Look.text) })
        addView(TextView(ctx).apply { text = sub; textSize = 13f; setTextColor(muted); setPadding(0, dp(4), 0, dp(16)) })
    }

    fun card() = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(14), dp(16), dp(14))
        background = GradientDrawable().apply { setColor(surface); setStroke(dp(1), line); cornerRadius = dp(18).toFloat() }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(12) }
    }

    fun bold(t: String, color: Int = text) = TextView(ctx).apply { text = t; textSize = 15f; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL); setTextColor(color) }
    fun small(t: String) = TextView(ctx).apply { text = t; textSize = 13f; setTextColor(muted); setLineSpacing(0f, 1.25f); setPadding(0, dp(4), 0, 0) }

    fun button(t: String, filled: Boolean, onClick: () -> Unit) = Button(ctx).apply {
        text = t
        isAllCaps = false
        textSize = 14f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        setTextColor(if (filled) onPrimary else this@Look.text)
        stateListAnimator = null
        background = GradientDrawable().apply {
            cornerRadius = dp(14).toFloat()
            if (filled) setColor(primary) else { setColor(Color.TRANSPARENT); setStroke(dp(1), this@Look.text) }
        }
        minHeight = dp(48)
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply { topMargin = dp(10) }
        setOnClickListener { onClick() }
    }
}
