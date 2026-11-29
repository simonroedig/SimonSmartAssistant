package de.simonroedig.smartassistant

import android.content.Context
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.content.edit
import org.json.JSONArray
import java.util.ArrayDeque

/**
 * Blocked sections inside apps (YouTube Shorts, Snapchat's Spotlight), set in the
 * dashboard's settings. A section is recognised by markers, fixed words of the app's own
 * layout: the name of a part of the screen ("id:reel_recycler"), a picked tab
 * ("sel:Spotlight": that label, and it or a parent is selected) or a heading or other shown
 * text ("txt:Discover", not a description). Only these are looked for; nothing else on the screen is kept.
 */
object AppSections {
    class Rule(val id: String, val pkg: String, val name: String, val markers: Set<String>, val action: String) {
        /** Any marker of a few, else half of them. */
        val needed: Int = if (markers.size <= 3) 1 else (markers.size + 1) / 2
    }

    private const val PREFS = "launcher"
    private const val CONFIG_KEY = "sectionBlocks"
    private const val MAX_NODES = 2500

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

    /** The first rule with enough of its markers on this screen, or null. */
    fun match(root: AccessibilityNodeInfo, rules: List<Rule>): Rule? {
        val ids = HashSet<String>()
        val texts = HashMap<String, String>()
        val tabs = HashMap<String, String>()
        for (marker in rules.flatMap { it.markers }) {
            val value = marker.substringAfter(':')
            when (marker.substringBefore(':')) {
                "id" -> ids.add(value)
                "txt" -> texts[value.lowercase()] = marker
                "sel" -> tabs[value.lowercase()] = marker
            }
        }
        val found = HashSet<String>()
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var seen = 0
        while (queue.isNotEmpty() && seen < MAX_NODES) {
            val node = queue.removeFirst()
            seen++
            if (!node.isVisibleToUser) continue
            node.viewIdResourceName?.substringAfter(":id/")?.let { if (it in ids) found.add("id:$it") }
            if (texts.isNotEmpty() || tabs.isNotEmpty()) {
                // Compared with the markers only, never kept. Headings are shown text; a
                // description also names icons that are always there (Snapchat's tab bar).
                label(node.text)?.let { texts[it]?.let(found::add) }
                for (value in listOf(node.text, node.contentDescription)) {
                    label(value)?.let { tabs[it]?.let { m -> if (selected(node)) found.add(m) } }
                }
            }
            for (i in 0 until node.childCount) node.getChild(i)?.let(queue::add)
        }
        return rules.firstOrNull { rule -> rule.markers.count { it in found } >= rule.needed }
    }

    private fun label(value: CharSequence?): String? =
        value?.toString()?.trim()?.lowercase()?.takeIf { it.isNotEmpty() && it.length <= 60 }

    /** The node or one of its nearest parents is selected (a tab's label sits inside it). */
    private fun selected(node: AccessibilityNodeInfo): Boolean {
        var current: AccessibilityNodeInfo? = node
        var depth = 0
        while (current != null && depth < 4) {
            if (current.isSelected) return true
            current = current.parent
            depth++
        }
        return false
    }
}
