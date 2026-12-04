package de.simonroedig.smartassistant

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Process
import org.json.JSONArray

/**
 * The apps you used last, newest first – from the system's usage statistics,
 * which a launcher may read once "Usage data access" is allowed for it. (The
 * system's own recents screen, with its previews and closing, is reserved for
 * the system itself.)
 */
class RecentApps(private val context: Context) {
    private val usage: UsageStatsManager = context.getSystemService(UsageStatsManager::class.java)
    private val appOps: AppOpsManager = context.getSystemService(AppOpsManager::class.java)

    fun allowed(): Boolean =
        appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName) ==
            AppOpsManager.MODE_ALLOWED

    /** When each app last came to the front – kept, so each look only reads what's new since. */
    private val last = HashMap<String, Long>()
    private var readUntil = 0L

    /** Package names, newest first: the apps that came to the front in the last days. */
    @Synchronized
    fun list(limit: Int = 24): JSONArray {
        val now = System.currentTimeMillis()
        val events = usage.queryEvents(maxOf(now - WINDOW_MS, readUntil), now)
        if (events != null) {
            val event = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) last[event.packageName] = event.timeStamp
            }
            readUntil = now
        }
        last.entries.removeAll { it.value < now - WINDOW_MS }
        // Not this launcher, not the system's home screen.
        val hidden = homeApps().toSet() + context.packageName
        return JSONArray(
            last.entries.filter { it.key !in hidden }.sortedByDescending { it.value }.take(limit).map { it.key },
        )
    }

    private fun homeApps(): List<String> =
        runCatching {
            context.packageManager
                .queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
                .map { it.activityInfo.packageName }
        }.getOrDefault(emptyList())

    private companion object {
        const val WINDOW_MS = 3L * 24 * 60 * 60 * 1000
    }
}
