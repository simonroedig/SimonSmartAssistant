package de.simonroedig.smartassistant

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The time-limit popup, drawn by the accessibility service above the app: a dark card
 * with what happened, "Leave" and "Go on". With a wait, "Go on" unlocks only when the
 * countdown is over. It takes every touch and the back button, so the app beneath
 * can't be used meanwhile.
 */
class LimitOverlay(private val context: Context) {
    /** The root view; the service ignores window events from it (it isn't an app coming to the front). */
    class Root(context: Context) : FrameLayout(context) {
        override fun dispatchKeyEvent(event: KeyEvent): Boolean =
            if (event.keyCode == KeyEvent.KEYCODE_BACK) true else super.dispatchKeyEvent(event)
    }

    private val windows = context.getSystemService(WindowManager::class.java)
    private val main = Handler(Looper.getMainLooper())
    private var root: Root? = null
    private var ticker: Runnable? = null

    /** Which limit it is about (null when nothing is shown). */
    var limitId: String? = null
        private set

    val isShown: Boolean
        get() = root != null

    /**
     * Shows the popup. [waitUntil] (wall clock) > now: "Go on" waits for the countdown.
     */
    fun show(
        limitId: String,
        title: String,
        message: String,
        waitUntil: Long,
        onLeave: () -> Unit,
        onGoOn: () -> Unit,
    ) {
        hide()
        this.limitId = limitId
        val dp = context.resources.displayMetrics.density
        fun px(v: Int) = (v * dp).toInt()

        val card = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(24), px(24), px(24), px(18))
            background = GradientDrawable().apply {
                cornerRadius = 28 * dp
                setColor(Color.rgb(28, 28, 32))
            }
        }
        card.addView(
            TextView(context).apply {
                text = title
                textSize = 22f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(Color.WHITE)
            },
        )
        card.addView(
            TextView(context).apply {
                text = message
                textSize = 16f
                setTextColor(Color.rgb(200, 200, 208))
                setPadding(0, px(8), 0, 0)
            },
        )
        val countdown = TextView(context).apply {
            textSize = 40f
            setTypeface(Typeface.MONOSPACE, Typeface.BOLD)
            setTextColor(Color.rgb(252, 211, 77))
            gravity = Gravity.CENTER
            setPadding(0, px(16), 0, px(4))
            visibility = View.GONE
        }
        card.addView(countdown)

        val buttons = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END
            setPadding(0, px(20), 0, 0)
        }
        fun button(label: String, filled: Boolean, onClick: () -> Unit) =
            Button(context).apply {
                text = label
                isAllCaps = false
                textSize = 16f
                minHeight = px(48)
                setPadding(px(20), 0, px(20), 0)
                setTextColor(if (filled) Color.rgb(20, 20, 24) else Color.WHITE)
                background = GradientDrawable().apply {
                    cornerRadius = 24 * dp
                    setColor(if (filled) Color.WHITE else Color.TRANSPARENT)
                }
                stateListAnimator = null
                setOnClickListener { onClick() }
            }
        val goOn = button("Go on", false) {
            hide()
            onGoOn()
        }
        val leave = button("Leave", true) {
            hide()
            onLeave()
        }
        buttons.addView(goOn)
        buttons.addView(
            leave,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                .apply { marginStart = px(8) },
        )
        card.addView(buttons)

        val view = Root(context).apply {
            setBackgroundColor(Color.argb(215, 0, 0, 0))
            isClickable = true
            isFocusable = true
            isFocusableInTouchMode = true
            addView(
                card,
                FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT)
                    .apply {
                        gravity = Gravity.CENTER
                        setMargins(px(24), 0, px(24), 0)
                    },
            )
        }

        if (waitUntil > System.currentTimeMillis()) {
            countdown.visibility = View.VISIBLE
            val tick = object : Runnable {
                override fun run() {
                    val left = waitUntil - System.currentTimeMillis()
                    if (left <= 0) {
                        countdown.text = "0:00"
                        goOn.isEnabled = true
                        goOn.alpha = 1f
                        return
                    }
                    val seconds = (left + 999) / 1000
                    countdown.text = "%d:%02d".format(seconds / 60, seconds % 60)
                    main.postDelayed(this, 250)
                }
            }
            goOn.isEnabled = false
            goOn.alpha = 0.35f
            ticker = tick
            tick.run()
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        )
        runCatching { windows.addView(view, params) }
            .onSuccess {
                root = view
                view.requestFocus()
            }
            .onFailure { this.limitId = null }
    }

    fun hide() {
        ticker?.let(main::removeCallbacks)
        ticker = null
        root?.let { runCatching { windows.removeView(it) } }
        root = null
        limitId = null
    }
}
