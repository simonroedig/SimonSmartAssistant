package de.simonroedig.smartassistant

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * Time limits for apps (set in the dashboard's settings), kept on the phone with how
 * much of each is used up. Time in a limit's apps adds up – per day, or per visit (a
 * visit ends after [VISIT_GAP_MS] away) – and at each step's minute something happens:
 * a warning, a wait before going on, or the apps close for the rest of the day/visit.
 * The accessibility service counts and enforces; nothing here leaves the phone.
 */
object AppLimits {
    class Step(val after: Int, val action: String, val wait: Int)

    class Limit(
        val id: String,
        val packages: Set<String>,
        val labels: Map<String, String>,
        val steps: List<Step>,
        val counting: String,
        val repeatEvery: Int?,
    ) {
        /** The minute of the [n]th step to come (the last one again every [repeatEvery]), or null. */
        fun triggerAt(n: Int): Int? {
            if (n < steps.size) return steps[n].after
            val every = repeatEvery ?: return null
            val last = steps.last()
            if (last.action == "close") return null
            return last.after + (n - steps.size + 1) * every
        }

        fun stepFor(n: Int): Step = steps[minOf(n, steps.size - 1)]

        /** "Reddit", "Reddit and YouTube", "Reddit, YouTube and 2 more". */
        fun groupLabel(): String {
            val names = packages.map { labels[it]?.takeIf(String::isNotBlank) ?: it }
            return when {
                names.size <= 2 -> names.joinToString(" and ")
                names.size == 3 -> "${names[0]}, ${names[1]} and ${names[2]}"
                else -> "${names[0]}, ${names[1]} and ${names.size - 2} more"
            }
        }
    }

    /** What's used up of one limit. Times are wall-clock milliseconds. */
    class State(
        var day: String = "",
        var usedMs: Long = 0,
        var fired: Int = 0,
        var waitUntil: Long = 0,
        var closed: Boolean = false,
        var leftAt: Long = 0,
    ) {
        fun reset() {
            usedMs = 0
            fired = 0
            closed = false
        }
    }

    const val VISIT_GAP_MS = 15 * 60_000L
    private const val PREFS = "launcher"
    private const val CONFIG_KEY = "appLimits"
    private const val STATE_KEY = "appLimitState"

    var limits: List<Limit> = emptyList()
        private set
    private val states = HashMap<String, State>()
    private var loaded = false

    fun ensureLoaded(context: Context) {
        if (loaded) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        limits = runCatching { parse(JSONArray(prefs.getString(CONFIG_KEY, "[]"))) }.getOrDefault(emptyList())
        runCatching {
            val saved = JSONObject(prefs.getString(STATE_KEY, "{}") ?: "{}")
            for (id in saved.keys()) {
                val s = saved.getJSONObject(id)
                states[id] = State(
                    s.optString("day"),
                    s.optLong("usedMs"),
                    s.optInt("fired"),
                    s.optLong("waitUntil"),
                    s.optBoolean("closed"),
                    s.optLong("leftAt"),
                )
            }
        }
        loaded = true
    }

    /** New limits from the dashboard; what's used up stays for the ones that are still there. */
    fun set(context: Context, array: JSONArray) {
        ensureLoaded(context)
        limits = parse(array)
        val ids = limits.map { it.id }.toSet()
        states.keys.retainAll(ids)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit {
            putString(CONFIG_KEY, array.toString())
        }
        save(context)
    }

    fun forPackage(pkg: String): List<Limit> = limits.filter { pkg in it.packages }

    fun isLimited(pkg: String): Boolean = limits.any { pkg in it.packages }

    /** The limit's state, started afresh on a new day (counting per day). */
    fun state(limit: Limit): State {
        val state = states.getOrPut(limit.id) { State() }
        val today = LocalDate.now().toString()
        if (limit.counting == "day" && state.day != today) {
            state.reset()
            state.day = today
        }
        return state
    }

    /** Coming to one of the limit's apps: a visit starts afresh after long enough away. */
    fun entered(limit: Limit, now: Long) {
        val state = state(limit)
        if (limit.counting == "visit" && state.leftAt > 0 && now - state.leftAt >= VISIT_GAP_MS) state.reset()
        state.leftAt = 0
    }

    fun left(limit: Limit, now: Long) {
        val state = state(limit)
        if (state.leftAt == 0L) state.leftAt = now
    }

    fun save(context: Context) {
        val json = JSONObject()
        for ((id, s) in states) {
            json.put(
                id,
                JSONObject()
                    .put("day", s.day)
                    .put("usedMs", s.usedMs)
                    .put("fired", s.fired)
                    .put("waitUntil", s.waitUntil)
                    .put("closed", s.closed)
                    .put("leftAt", s.leftAt),
            )
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putString(STATE_KEY, json.toString()) }
    }

    private fun parse(array: JSONArray): List<Limit> =
        (0 until array.length()).mapNotNull { i ->
            val o = array.optJSONObject(i) ?: return@mapNotNull null
            val packages = o.optJSONArray("packages") ?: return@mapNotNull null
            val labels = o.optJSONArray("labels")
            val pkgs = (0 until packages.length()).map { packages.optString(it) }
            val stepsJson = o.optJSONArray("steps") ?: return@mapNotNull null
            val steps =
                (0 until stepsJson.length())
                    .mapNotNull { stepsJson.optJSONObject(it) }
                    .map { Step(it.optInt("after"), it.optString("action"), it.optInt("wait", 5)) }
                    .filter { it.after > 0 && it.action in setOf("warn", "wait", "close") }
                    .sortedBy { it.after }
            if (pkgs.isEmpty() || steps.isEmpty()) return@mapNotNull null
            Limit(
                id = o.optString("id"),
                packages = pkgs.filter { it.isNotEmpty() }.toSet(),
                labels = pkgs.indices.associate { pkgs[it] to (labels?.optString(it) ?: "") },
                steps = steps,
                counting = if (o.optString("counting") == "visit") "visit" else "day",
                repeatEvery = o.optInt("repeatEvery", 0).takeIf { it > 0 },
            )
        }
}
