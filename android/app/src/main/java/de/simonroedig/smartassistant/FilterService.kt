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
 * front, and – only for apps with a blocked section – the names of the screen's parts
 * (never what's on it). It decides on the device and sends nothing anywhere.
 *
 * - Blocked apps: coming to the front sends the phone back to the home screen.
 * - Time limits: while one of a limit's apps is in front (screen on and unlocked), its
 *   time adds up; at each step's minute comes a warning, a wait or a close ([AppLimits]).
 * - Blocked sections: a screen with enough of a section's markers closes the app or goes
 *   back ([AppSections]); teaching shows a bar to mark screens.
 *
 * It needs the accessibility permission, granted by hand (as with usage access,
 * "Restricted settings" must be allowed first on Android 13+). A launcher can't
 * uninstall or truly lock an app, so this is a self-limit, not a parental lock.
 */
class FilterService : AccessibilityService() {
    private var lastBlockedAt = 0L
    private val main = Handler(Looper.getMainLooper())
    private lateinit var overlay: LimitOverlay
    private lateinit var teachBar: TeachBar
    private var sectionCheckPending = false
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
        teachBar = TeachBar(this)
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
        if (::teachBar.isInitialized) teachBar.hide()
        AppLimits.save(this)
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        val pkg = event.packageName?.toString() ?: return
        // Screens changing inside an app: only looked at for apps with a blocked section.
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            if (pkg in AppSections.packages && pkg == current) checkSectionsSoon()
            return
        }
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        if (pkg == packageName) {
            // Our own popup isn't an app coming to the front; the launcher itself is.
            if (event.className?.toString() == LauncherActivity::class.java.name) foreground(pkg)
            return
        }
        if (pkg == "com.android.systemui" || pkg in keyboards()) return
        if (pkg in AppFilter.blocked) {
            val now = SystemClock.uptimeMillis()
            if (now - lastBlockedAt < COOLDOWN_MS) return
            lastBlockedAt = now
            performGlobalAction(GLOBAL_ACTION_HOME)
            Toast.makeText(this, "App blocked", Toast.LENGTH_SHORT).show()
            return
        }
        foreground(pkg)
        if (pkg in AppSections.packages) checkSectionsSoon()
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
        // The teaching bar shows only over the app being taught.
        if (AppSections.teaching == pkg) showTeachBar() else teachBar.hide()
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

    /** At most a few times a second: an app's screen changes all the time while it's used. */
    private fun checkSectionsSoon() {
        if (sectionCheckPending) return
        sectionCheckPending = true
        main.postDelayed({
            sectionCheckPending = false
            checkSections()
        }, SECTION_CHECK_MS)
    }

    private fun checkSections() {
        val pkg = current ?: return
        if (AppSections.teaching == pkg) return
        val rules = AppSections.forPackage(pkg)
        if (rules.isEmpty()) return
        val root = rootInActiveWindow ?: return
        if (root.packageName?.toString() != pkg) return
        val features = AppSections.features(root)
        val rule = rules.firstOrNull { r -> r.markers.count { it in features } >= r.needed } ?: return
        val now = SystemClock.uptimeMillis()
        if (now - lastSectionAt < COOLDOWN_MS) return
        lastSectionAt = now
        performGlobalAction(if (rule.action == "back") GLOBAL_ACTION_BACK else GLOBAL_ACTION_HOME)
        Toast.makeText(this, "${rule.name} is blocked", Toast.LENGTH_SHORT).show()
    }

    /** New sections from the dashboard. */
    fun sectionsChanged() {
        if (current in AppSections.packages) checkSectionsSoon()
    }

    /** Teaching starts: the bar comes up once the app is in front. */
    fun teachingChanged() {
        if (AppSections.teaching != null && AppSections.teaching == current) showTeachBar() else teachBar.hide()
    }

    private fun showTeachBar() {
        teachBar.show(
            onFine = { mark(block = false) },
            onBlock = { mark(block = true) },
            onDone = {
                AppSections.finishTeaching(this)
                teachBar.hide()
                performGlobalAction(GLOBAL_ACTION_HOME)
            },
        )
    }

    private fun mark(block: Boolean) {
        val pkg = AppSections.teaching ?: return
        val root = rootInActiveWindow
        if (root == null || root.packageName?.toString() != pkg) {
            Toast.makeText(this, "Open a screen of the app first", Toast.LENGTH_SHORT).show()
            return
        }
        val features = AppSections.features(root)
        if (block) AppSections.markBlock(features) else AppSections.markFine(features)
        teachBar.update()
        Toast.makeText(this, if (block) "Marked to block" else "Marked as fine", Toast.LENGTH_SHORT).show()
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

        /** The running service (null while it's off), for the launcher to tell it things. */
        var instance: FilterService? = null
            private set
    }
}
