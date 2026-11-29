package de.simonroedig.smartassistant

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.InputMethodManager
import android.widget.Toast
import androidx.core.content.ContextCompat

/**
 * The app filter, the time limits and the blocked sections. It reads which app is in
 * front, and – only for apps with a blocked section – looks for that section's few fixed
 * words of the app's layout (nothing else is kept). It decides on the device and sends
 * nothing anywhere.
 *
 * - Blocked apps: coming to the front sends the phone back to the home screen.
 * - Time limits: while one of a limit's apps is in front (screen on and unlocked), its
 *   time adds up; at each step's minute comes a warning, a wait or a close ([AppLimits]).
 * - Blocked sections: a screen with enough of a section's markers closes the app or goes
 *   back ([AppSections]).
 *
 * It needs the accessibility permission, granted by hand (as with usage access,
 * "Restricted settings" must be allowed first on Android 13+). A launcher can't
 * uninstall or truly lock an app, so this is a self-limit, not a parental lock.
 */
class FilterService : AccessibilityService() {
    private var lastBlockedAt = 0L
    private val main = Handler(Looper.getMainLooper())
    private lateinit var overlay: LimitOverlay
    private var sectionCheckPending = false
    private var sectionCheckFor: String? = null
    private var lastSectionAt = 0L

    /** The app in front (keyboards, the status bar and our own popup don't count). */
    private var current: String? = null
    private var lastTick = 0L
    private var lastSave = 0L
    private var ticking = false

    private val tick = object : Runnable {
        override fun run() {
            ticking = false
            step()
            // Paused while the screen is off or locked; unlocking starts it again (enter).
            if (current?.let(AppLimits::isLimited) == true && usable()) {
                ticking = true
                main.postDelayed(this, TICK_MS)
            }
        }
    }

    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val pkg = current ?: return
            when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    step()
                    AppLimits.forPackage(pkg).forEach { AppLimits.left(it, System.currentTimeMillis()) }
                    AppLimits.save(this@FilterService)
                }
                // On again: right away without a lock screen, else once unlocked.
                Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> if (usable()) enter(pkg)
            }
        }
    }

    override fun onServiceConnected() {
        instance = this
        AppFilter.ensureLoaded(this)
        AppLimits.ensureLoaded(this)
        AppSections.ensureLoaded(this)
        overlay = LimitOverlay(this)
        ContextCompat.registerReceiver(
            this,
            screen,
            IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            },
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        main.removeCallbacksAndMessages(null)
        runCatching { unregisterReceiver(screen) }
        if (::overlay.isInitialized) overlay.hide()
        AppLimits.save(this)
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        val pkg = event.packageName?.toString() ?: return
        if (pkg == ScreenCapture.pkg) {
            ScreenCapture.note(event)
            captureSoon()
        }
        // Screens changing inside an app: only looked at for apps with a blocked section
        // (and only while that app's window is the active one, see checkSections).
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            if (watched(pkg)) checkSectionsSoon(pkg)
            return
        }
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        if (pkg == packageName) {
            // Our own popup isn't an app coming to the front; the launcher itself is.
            if (event.className?.toString() == LauncherActivity::class.java.name) foreground(pkg)
            return
        }
        if (pkg == "com.android.systemui") return
        // A keyboard popping up isn't an app coming to the front – but an app that also brings
        // a keyboard along (Snapchat's) is, when one of its screens opens.
        if (pkg in keyboards() && event.className?.toString()?.endsWith("Activity") != true) return
        if (pkg in AppFilter.blocked) {
            val now = SystemClock.uptimeMillis()
            if (now - lastBlockedAt < COOLDOWN_MS) return
            lastBlockedAt = now
            performGlobalAction(GLOBAL_ACTION_HOME)
            Toast.makeText(this, "App blocked", Toast.LENGTH_SHORT).show()
            return
        }
        foreground(pkg)
        if (watched(pkg)) checkSectionsSoon(pkg)
    }

    override fun onInterrupt() {}

    /** The launcher came to the front (from the activity – sooner and surer than the event). */
    fun launcherShown() = foreground(packageName)

    /** New limits from the dashboard: count again with them. */
    fun limitsChanged() {
        if (overlay.limitId != null && AppLimits.limits.none { it.id == overlay.limitId }) overlay.hide()
        current?.let(::enter)
    }

    private fun foreground(pkg: String) {
        if (pkg == current) return
        // Back in the launcher after capturing: the report stays as it is.
        if (pkg == packageName && ScreenCapture.pkg != null && current != null) ScreenCapture.stop()
        step()
        val now = System.currentTimeMillis()
        val before = current
        current = pkg
        if (before != null) {
            for (limit in AppLimits.forPackage(before)) if (pkg !in limit.packages) AppLimits.left(limit, now)
        }
        val shownFor = overlay.limitId
        if (shownFor != null && AppLimits.forPackage(pkg).none { it.id == shownFor }) overlay.hide()
        enter(pkg)
        AppLimits.save(this)
    }

    // --- Blocked sections ----------------------------------------------------

    /** For the screen capture: what the service holds about [pkg]. */
    fun describe(pkg: String) =
        "service: front=${current ?: "-"} watched=${watched(pkg)} keyboard=${pkg in keyboards()} blocked=${pkg in AppFilter.blocked}"

    /** At most a few times a second: an app's screen changes all the time while it's used. */
    private fun checkSectionsSoon(pkg: String) {
        sectionCheckFor = pkg
        if (sectionCheckPending) return
        sectionCheckPending = true
        main.postDelayed({
            sectionCheckPending = false
            sectionCheckFor?.let(::checkSections)
        }, SECTION_CHECK_MS)
    }

    private fun watched(pkg: String) = pkg in AppSections.packages

    private var capturePending = false

    /** Capturing: the app's screen is written down (a few times a second at most). */
    private fun captureSoon() {
        if (capturePending) return
        capturePending = true
        main.postDelayed({
            capturePending = false
            if (ScreenCapture.pkg != null) ScreenCapture.take(this)
        }, SECTION_CHECK_MS)
    }

    private fun checkSections(pkg: String) {
        val rules = AppSections.forPackage(pkg)
        if (rules.isEmpty()) return
        val root = rootInActiveWindow
        val rule = root?.takeIf { it.packageName?.toString() == pkg }?.let { AppSections.match(it, rules) }
        if (pkg == ScreenCapture.pkg) ScreenCapture.checked(root?.packageName?.toString(), rule?.name)
        rule ?: return
        val now = SystemClock.uptimeMillis()
        if (now - lastSectionAt < COOLDOWN_MS) return
        lastSectionAt = now
        // Back first, also when closing: going home straight from a playing video would
        // leave it running in the app's mini player (YouTube).
        performGlobalAction(GLOBAL_ACTION_BACK)
        if (rule.action == "home") {
            main.postDelayed({ performGlobalAction(GLOBAL_ACTION_HOME) }, HOME_AFTER_BACK_MS)
        } else {
            // Swiped on quickly (past a blocked page onto the next): one step back may land
            // on another blocked page that doesn't change by itself – look again.
            main.postDelayed({ checkSectionsSoon(pkg) }, COOLDOWN_MS)
        }
        Toast.makeText(this, "${rule.name} is blocked", Toast.LENGTH_SHORT).show()
    }

    /** New sections from the dashboard. */
    fun sectionsChanged() {
        current?.takeIf(::watched)?.let(::checkSectionsSoon)
    }

    /** Into one of the limited apps (or back to it): new visit? closed? still waiting? */
    private fun enter(pkg: String) {
        val now = System.currentTimeMillis()
        val limits = AppLimits.forPackage(pkg)
        if (limits.isEmpty()) return
        limits.forEach { AppLimits.entered(it, now) }
        lastTick = SystemClock.elapsedRealtime()
        step()
        if (!ticking) {
            ticking = true
            main.postDelayed(tick, TICK_MS)
        }
    }

    /** Counts the time since the last step and does what's due. */
    private fun step() {
        val nowTick = SystemClock.elapsedRealtime()
        // Never more than a few seconds at once (a missed tick, a sleep).
        val delta = (nowTick - lastTick).coerceIn(0, 3 * TICK_MS)
        lastTick = nowTick
        val pkg = current ?: return
        val limits = AppLimits.forPackage(pkg)
        if (limits.isEmpty() || !usable()) return
        val now = System.currentTimeMillis()
        for (limit in limits) {
            if (overlay.isShown) break
            val state = AppLimits.state(limit)
            if (state.closed) {
                close(limit, pkg, again = true)
                return
            }
            if (state.waitUntil > now) {
                showWait(limit, state)
                return
            }
            state.waitUntil = 0
            state.usedMs += delta
            var due = -1
            while (true) {
                val at = limit.triggerAt(state.fired) ?: break
                if (at * 60_000L > state.usedMs) break
                due = state.fired
                state.fired++
            }
            if (due >= 0) {
                act(limit, state, pkg, due)
                AppLimits.save(this)
                return
            }
        }
        if (nowTick - lastSave > SAVE_MS) {
            lastSave = nowTick
            AppLimits.save(this)
        }
    }

    private fun act(limit: AppLimits.Limit, state: AppLimits.State, pkg: String, n: Int) {
        val step = limit.stepFor(n)
        val minutes = limit.triggerAt(n) ?: step.after
        when (step.action) {
            "close" -> {
                state.closed = true
                close(limit, pkg, again = false)
            }
            "wait" -> {
                state.waitUntil = System.currentTimeMillis() + step.wait * 60_000L
                showWait(limit, state, minutes)
            }
            else ->
                overlay.show(
                    limit.id,
                    "$minutes min",
                    "${spent(limit, minutes)} Still worth it?",
                    0,
                    onLeave = ::leave,
                    onGoOn = ::resume,
                )
        }
    }

    private fun showWait(limit: AppLimits.Limit, state: AppLimits.State, minutes: Int? = null) {
        val used = minutes ?: (state.usedMs / 60_000L).toInt()
        overlay.show(
            limit.id,
            "Time for a break",
            "${spent(limit, used)} You can go on when the countdown is over – or leave now.",
            state.waitUntil,
            onLeave = ::leave,
            onGoOn = {
                state.waitUntil = 0
                AppLimits.save(this)
                resume()
            },
        )
    }

    private fun close(limit: AppLimits.Limit, pkg: String, again: Boolean) {
        val now = SystemClock.uptimeMillis()
        if (again && now - lastBlockedAt < COOLDOWN_MS) return
        lastBlockedAt = now
        performGlobalAction(GLOBAL_ACTION_HOME)
        val name = limit.labels[pkg]?.takeIf(String::isNotBlank) ?: "This app"
        val until = if (limit.counting == "day") "for today" else "for now"
        Toast.makeText(this, "$name is closed $until", Toast.LENGTH_LONG).show()
    }

    private fun spent(limit: AppLimits.Limit, minutes: Int): String =
        if (limit.counting == "day") {
            "$minutes min in ${limit.groupLabel()} today."
        } else {
            "$minutes min in ${limit.groupLabel()} this time."
        }

    private fun leave() {
        performGlobalAction(GLOBAL_ACTION_HOME)
    }

    /** Back in the app after the popup: counting goes on from now. */
    private fun resume() {
        lastTick = SystemClock.elapsedRealtime()
    }

    /** The screen is on and unlocked (time on the lock screen doesn't count). */
    private fun usable(): Boolean {
        val power = getSystemService(PowerManager::class.java)
        val keyguard = getSystemService(KeyguardManager::class.java)
        return power?.isInteractive != false && keyguard?.isKeyguardLocked != true
    }

    private var keyboardPackages: Set<String>? = null

    private fun keyboards(): Set<String> =
        keyboardPackages
            ?: (getSystemService(InputMethodManager::class.java)?.enabledInputMethodList?.map { it.packageName }?.toSet()
                ?: emptySet()).also { keyboardPackages = it }

    companion object {
        private const val COOLDOWN_MS = 1200L
        private const val TICK_MS = 1000L
        private const val SAVE_MS = 15_000L
        private const val SECTION_CHECK_MS = 300L
        private const val HOME_AFTER_BACK_MS = 350L

        /** The running service (null while it's off), for the launcher to tell it things. */
        var instance: FilterService? = null
            private set
    }
}
