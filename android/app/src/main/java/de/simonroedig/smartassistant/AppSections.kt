package de.simonroedig.smartassistant

import android.content.Context
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import java.util.ArrayDeque

/**
 * Blocked sections inside apps (YouTube Shorts, Snapchat's Spotlight), set in the
 * dashboard's settings. A section is recognised by markers – names of the screen's parts
 * ("id:reel_recycler") or the name of the picked tab ("sel:Spotlight") – never by what's
 * on the screen. Markers are learned here by teaching: the user marks screens of the app
 * as fine or to block, and what only the blocked ones have becomes the markers.
 */
object AppSections {
    class Rule(val id: String, val pkg: String, val name: String, val markers: Set<String>, val action: String) {
        /** Any marker of a few, else half of them. */
        val needed: Int = if (markers.size <= 3) 1 else (markers.size + 1) / 2
    }

    private const val PREFS = "launcher"
    private const val CONFIG_KEY = "sectionBlocks"
    private const val RESULT_KEY = "teachResult"
    private const val MAX_NODES = 2000
    private val ID_NAME = Regex("^[A-Za-z0-9_.]{1,120}$")

    var rules: List<Rule> = emptyList()
        private set
    var packages: Set<String> = emptySet()
        private set
    private var loaded = false

    fun ensureLoaded(context: Context) {
        if (loaded) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        load(runCatching { JSONArray(prefs.getString(CONFIG_KEY, "[]")) }.getOrDefault(JSONArray()))
        loaded = true
    }

    fun set(context: Context, array: JSONArray) {
        load(array)
        loaded = true
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putString(CONFIG_KEY, array.toString()) }
    }

    private fun load(array: JSONArray) {
        rules =
            (0 until array.length()).mapNotNull { i ->
                val o = array.optJSONObject(i) ?: return@mapNotNull null
                val list = o.optJSONArray("markers") ?: return@mapNotNull null
                val markers = (0 until list.length()).map { list.optString(it) }.filter { it.isNotEmpty() }.toSet()
                val pkg = o.optString("package")
                if (pkg.isEmpty() || markers.isEmpty()) return@mapNotNull null
                Rule(o.optString("id"), pkg, o.optString("name"), markers, if (o.optString("action") == "back") "back" else "home")
            }
        packages = rules.map { it.pkg }.toSet()
    }

    fun forPackage(pkg: String): List<Rule> = rules.filter { it.pkg == pkg }

    /**
     * The markers on a screen: the names of its visible parts, and the name of each picked
     * tab. Text and descriptions of anything else are never read.
     */
    fun features(root: AccessibilityNodeInfo): Set<String> {
        val found = HashSet<String>()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var seen = 0
        while (queue.isNotEmpty() && seen < MAX_NODES) {
            val node = queue.removeFirst()
            seen++
            if (node.isVisibleToUser) {
                node.viewIdResourceName
                    ?.substringAfter(":id/")
                    ?.takeIf { ID_NAME.matches(it) }
                    ?.let { found.add("id:$it") }
                if (node.isSelected) {
                    val name = (node.contentDescription ?: node.text)?.toString()?.trim()
                    if (name != null && name.length in 1..40 && '\n' !in name) found.add("sel:$name")
                }
                for (i in 0 until node.childCount) node.getChild(i)?.let(queue::add)
            }
        }
        return found
    }

    // --- Teaching -----------------------------------------------------------

    /** The app being taught (null: not teaching). */
    var teaching: String? = null
        private set
    private var blockSamples = mutableListOf<Set<String>>()
    private val fineSamples = HashSet<String>()
    var fineCount = 0
        private set

    val blockCount: Int
        get() = blockSamples.size

    fun startTeaching(context: Context, pkg: String) {
        teaching = pkg
        blockSamples = mutableListOf()
        fineSamples.clear()
        fineCount = 0
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { remove(RESULT_KEY) }
    }

    fun markFine(features: Set<String>) {
        fineSamples.addAll(features)
        fineCount++
    }

    fun markBlock(features: Set<String>) {
        blockSamples.add(features)
    }

    /**
     * What every blocked screen had and no fine one did – the picked tab's name first,
     * at most 60.
     */
    fun finishTeaching(context: Context) {
        val pkg = teaching ?: return
        val common = blockSamples.reduceOrNull { a, b -> a intersect b } ?: emptySet()
        val markers =
            (common - fineSamples)
                .sortedWith(compareBy<String>({ !it.startsWith("sel:") }, { it }))
                .take(60)
        val result =
            JSONObject()
                .put("state", "done")
                .put("package", pkg)
                .put("markers", JSONArray(markers))
                .put("block", blockSamples.size)
                .put("fine", fineCount)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putString(RESULT_KEY, result.toString()) }
        teaching = null
    }

    fun result(context: Context): JSONObject {
        teaching?.let {
            return JSONObject()
                .put("state", "teaching")
                .put("package", it)
                .put("block", blockSamples.size)
                .put("fine", fineCount)
        }
        val saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(RESULT_KEY, null)
        return saved?.let { runCatching { JSONObject(it) }.getOrNull() } ?: JSONObject().put("state", "none")
    }

    fun clearTeaching(context: Context) {
        teaching = null
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { remove(RESULT_KEY) }
    }
}
