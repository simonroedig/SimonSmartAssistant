package de.simonroedig.smartassistant

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The small bar shown at the top while a section is taught: how many screens are marked,
 * and "Fine here", "Block this" and "Done". It doesn't take the focus, so the app beneath
 * stays usable – the user moves between its screens and marks them.
 */
class TeachBar(private val context: Context) {
    private val windows = context.getSystemService(WindowManager::class.java)
    private var root: LinearLayout? = null
    private var counts: TextView? = null

    val isShown: Boolean
        get() = root != null

    fun show(onFine: () -> Unit, onBlock: () -> Unit, onDone: () -> Unit) {
        if (root != null) return
        val dp = context.resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()

        val bar = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(14), px(10), px(14), px(10))
            background = GradientDrawable().apply {
                cornerRadius = 22 * dp
                setColor(Color.argb(235, 24, 24, 28))
            }
        }
        val label = TextView(context).apply {
            textSize = 13f
            setTextColor(Color.rgb(200, 200, 208))
        }
        counts = label
        bar.addView(label)

        val buttons = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, px(8), 0, 0)
        }
        fun button(text: String, color: Int, onClick: () -> Unit) =
            Button(context).apply {
                this.text = text
                isAllCaps = false
                textSize = 14f
                minHeight = px(40)
                minimumHeight = px(40)
                setPadding(px(14), 0, px(14), 0)
                setTextColor(Color.WHITE)
                background = GradientDrawable().apply {
                    cornerRadius = 20 * dp
                    setColor(color)
                }
                stateListAnimator = null
                setOnClickListener { onClick() }
            }
        val gap = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginEnd = px(6)
        }
        buttons.addView(button("Fine here", Color.rgb(22, 101, 52), onFine), gap)
        buttons.addView(button("Block this", Color.rgb(185, 28, 28), onBlock), gap)
        buttons.addView(
            button("Done", Color.rgb(63, 63, 70), onDone),
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        bar.addView(buttons)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP
            x = 0
            y = px(44)
            horizontalMargin = 0f
        }
        val frame = LinearLayout(context).apply {
            setPadding(px(12), 0, px(12), 0)
            addView(bar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
        runCatching { windows.addView(frame, params) }.onSuccess { root = frame }
        update()
    }

    fun update() {
        counts?.text =
            "Teaching · fine: ${AppSections.fineCount} · to block: ${AppSections.blockCount}"
    }

    fun hide() {
        root?.let { runCatching { windows.removeView(it) } }
        root = null
        counts = null
    }
}
