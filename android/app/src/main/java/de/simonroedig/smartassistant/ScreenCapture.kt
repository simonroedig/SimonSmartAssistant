package de.simonroedig.smartassistant

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Writes down what the accessibility service sees of an app – to fix a blocked section the
 * phone doesn't catch (the app changed its layout, or hides it). Started from the settings;
 * the report stays here until the user copies it. It holds the events that came from the
 * app, its windows, and the last screen: parts' names, labels and the selected mark.
 */
object ScreenCapture {
    /** The app being captured (null: none, or done). */
    var pkg: String? = null
        private set
    private var target = ""
    private val counts = LinkedHashMap<String, Int>()
    private val recent = ArrayDeque<String>()
    private var windows = ""
    private var screen = ""
    private var checks = 0
    private var checkedIn = ""
    private var caught = ""

    fun start(pkg: String) {
        this.pkg = pkg
        target = pkg
        counts.clear()
        recent.clear()
        windows = ""
        screen = ""
        checks = 0
        checkedIn = ""
        caught = ""
    }

    /** The blocked sections were checked on the app's screen ([window]: whose it was). */
    fun checked(window: String?, rule: String?) {
        checks++
        checkedIn = window ?: "none"
        if (rule != null) caught = rule
    }

    /** Back in the launcher: the report stays as it is. */
    fun stop() {
        pkg = null
    }

    fun clear() {
        start("")
        pkg = null
    }

    fun note(event: AccessibilityEvent) {
        val type = AccessibilityEvent.eventTypeToString(event.eventType).removePrefix("TYPE_")
        counts[type] = (counts[type] ?: 0) + 1
        val text = event.text.joinToString("|").replace('\n', ' ').take(40)
        val line = "$type ${event.className ?: ""} ${if (text.isNotEmpty()) "\"$text\"" else ""}".trim()
        if (recent.lastOrNull() != line) {
            recent.addLast(line)
            while (recent.size > 12) recent.removeFirst()
        }
    }

    fun take(service: AccessibilityService) {
        val out = StringBuilder()
        val active = service.rootInActiveWindow
        out.append("active window: ").append(active?.packageName ?: "none").append(' ').append(stats(active)).append('\n')
        var found: AccessibilityNodeInfo? = active?.takeIf { it.packageName?.toString() == target }
        for (w in runCatching { service.windows }.getOrDefault(emptyList())) {
            val root = w.root
            out.append("window type=").append(w.type).append(" active=").append(w.isActive)
                .append(" title=").append(w.title?.toString()?.take(30) ?: "-")
                .append(" pkg=").append(root?.packageName ?: "-").append(' ').append(stats(root)).append('\n')
            if (found == null && root?.packageName?.toString() == target) found = root
        }
        // Leaving the app, the last screen of it stays (not the launcher coming up).
        if (found != null || windows.isEmpty()) windows = out.toString()
        found?.let { screen = dump(it) }
    }

    /** The whole report, as it stands. */
    fun report(): String {
        if (target.isEmpty()) return ""
        val out = StringBuilder()
        out.append("app: ").append(target).append('\n')
        out.append("events: ").append(if (counts.isEmpty()) "none" else counts.entries.joinToString { "${it.key}=${it.value}" }).append('\n')
        recent.forEach { out.append("  ").append(it).append('\n') }
        val rules = AppSections.forPackage(target)
        out.append("blocked here: ")
            .append(if (rules.isEmpty()) "none" else rules.joinToString(" / ") { "${it.name} ${it.markers.joinToString(",")} ${it.action}" })
            .append('\n')
        out.append(FilterService.instance?.describe(target) ?: "service: not running").append('\n')
        out.append("checks: ").append(checks)
        if (checks > 0) out.append(" (last on: ").append(checkedIn).append(')')
        out.append(", caught: ").append(caught.ifEmpty { "nothing" }).append('\n')
        out.append(windows.ifEmpty { "windows: not seen\n" })
        out.append("---\n").append(screen.ifEmpty { "(no screen of the app captured)\n" })
        return out.toString()
    }

    /** "nodes=120 visible=80 labelled=12 ids=30" */
    private fun stats(root: AccessibilityNodeInfo?): String {
        root ?: return ""
        var nodes = 0
        var visible = 0
        var labelled = 0
        var ids = 0
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        while (queue.isNotEmpty() && nodes < 4000) {
            val node = queue.removeFirst()
            nodes++
            if (node.isVisibleToUser) visible++
            if (!node.text.isNullOrBlank() || !node.contentDescription.isNullOrBlank()) labelled++
            if (node.viewIdResourceName != null) ids++
            for (i in 0 until node.childCount) node.getChild(i)?.let(queue::add)
        }
        return "nodes=$nodes visible=$visible labelled=$labelled ids=$ids"
    }

    private fun dump(root: AccessibilityNodeInfo): String {
        val out = StringBuilder()
        var lines = 0
        fun clip(v: CharSequence?) = v?.toString()?.trim()?.replace('\n', ' ')?.take(40).orEmpty()
        fun walk(node: AccessibilityNodeInfo, depth: Int) {
            if (depth > 40 || lines >= 400 || !node.isVisibleToUser) return
            val id = node.viewIdResourceName?.substringAfter(":id/").orEmpty()
            val text = clip(node.text)
            val desc = clip(node.contentDescription)
            if (id.isNotEmpty() || text.isNotEmpty() || desc.isNotEmpty() || node.isSelected) {
                out.append(" ".repeat(minOf(depth, 20)))
                if (text.isNotEmpty()) out.append('"').append(text).append("\" ")
                if (desc.isNotEmpty() && desc != text) out.append("desc=\"").append(desc).append("\" ")
                if (id.isNotEmpty()) out.append("id=").append(id).append(' ')
                if (node.isSelected) out.append("[SELECTED]")
                out.append('\n')
                lines++
            }
            for (i in 0 until node.childCount) node.getChild(i)?.let { walk(it, depth + 1) }
        }
        walk(root, 0)
        return out.toString()
    }
}
