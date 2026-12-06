package de.simonroedig.smartassistant

import android.content.ComponentName
import android.content.Context
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.UserHandle
import android.os.UserManager
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap

/** A pinned shortcut's id starts so (an app's is its component). */
private const val SHORTCUT = "shortcut:"

/**
 * The installed apps that can be opened, with their icons (as small images for the page) –
 * and the shortcuts pinned to this launcher (a web app from Firefox or Chrome, say).
 */
class AppRepository(private val context: Context) {
    val launcherApps: LauncherApps = context.getSystemService(LauncherApps::class.java)
    private val users: UserManager = context.getSystemService(UserManager::class.java)
    private val icons = ConcurrentHashMap<String, String>()

    /** `[{id, label, package, icon, shortcut?}]` – the icon as a data URL. */
    fun list(): JSONArray {
        val result = JSONArray()
        for (user in launcherApps.profiles) {
            if (!isShown(user)) continue
            val activities = runCatching { launcherApps.getActivityList(null, user) }.getOrDefault(emptyList())
            for (info in activities) {
                val packageName = info.componentName.packageName
                if (packageName == context.packageName) continue
                val id = idOf(info.componentName, user)
                // A new APK (update) gets a new path, so its icon is drawn again.
                val iconKey = "$id@${info.applicationInfo.sourceDir}"
                val icon = icons.getOrPut(iconKey) { encode(info) }
                result.put(
                    JSONObject()
                        .put("id", id)
                        .put("label", info.label.toString())
                        .put("package", packageName)
                        .put("icon", icon),
                )
            }
            for (shortcut in pinned(user)) {
                val id = "$SHORTCUT${shortcut.`package`}/${shortcut.id}|${users.getSerialNumberForUser(user)}"
                val iconKey = "$id@${shortcut.lastChangedTimestamp}"
                val icon = icons[iconKey] ?: run {
                    val drawable = runCatching {
                        launcherApps.getShortcutBadgedIconDrawable(shortcut, context.resources.displayMetrics.densityDpi)
                    }.getOrNull()
                    drawable?.let { encode(it) }?.also { icons[iconKey] = it } ?: ""
                }
                result.put(
                    JSONObject()
                        .put("id", id)
                        .put("label", (shortcut.shortLabel ?: shortcut.longLabel ?: "").toString())
                        .put("package", shortcut.`package`)
                        .put("icon", icon)
                        .put("shortcut", true),
                )
            }
        }
        return result
    }

    /** The shortcuts pinned here (only the home app may read them – otherwise none). */
    private fun pinned(user: UserHandle, packageName: String? = null): List<ShortcutInfo> {
        if (!runCatching { launcherApps.hasShortcutHostPermission() }.getOrDefault(false)) return emptyList()
        val query = LauncherApps.ShortcutQuery().setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_PINNED)
        if (packageName != null) query.setPackage(packageName)
        return runCatching { launcherApps.getShortcuts(query, user) }.getOrNull().orEmpty().filter { it.isEnabled }
    }

    fun isShortcut(id: String) = id.startsWith(SHORTCUT)

    /** A pinned shortcut by its id: `shortcut:package/shortcutId|user`. */
    private fun findShortcut(id: String): Pair<ShortcutInfo, UserHandle>? {
        if (!isShortcut(id)) return null
        val parts = id.removePrefix(SHORTCUT).split("|")
        if (parts.size != 2) return null
        val packageName = parts[0].substringBefore("/")
        val shortcutId = parts[0].substringAfter("/")
        val user = parts[1].toLongOrNull()?.let { users.getUserForSerialNumber(it) } ?: return null
        val shortcut = pinned(user, packageName).firstOrNull { it.id == shortcutId } ?: return null
        return shortcut to user
    }

    fun shortcutLabel(id: String): String? = findShortcut(id)?.first?.shortLabel?.toString()

    /** Off the home screen again: this launcher stops pinning it (the app keeps it otherwise). */
    fun unpin(id: String): Boolean {
        val (shortcut, user) = findShortcut(id) ?: return false
        val keep = pinned(user, shortcut.`package`).map { it.id }.filter { it != shortcut.id }
        return runCatching { launcherApps.pinShortcuts(shortcut.`package`, keep, user) }.isSuccess
    }

    /** An app for the native offline screen. */
    class Entry(val id: String, val label: String, private val info: LauncherActivityInfo) {
        private var drawable: android.graphics.drawable.Drawable? = null

        fun icon() = drawable ?: info.getBadgedIcon(0).also { drawable = it }
    }

    /** The same apps as `list()`, A–Z, for native use. */
    fun entries(): List<Entry> =
        launcherApps.profiles
            .filter { isShown(it) }
            .flatMap { user ->
                runCatching { launcherApps.getActivityList(null, user) }.getOrDefault(emptyList()).map { info -> info to user }
            }.filter { (info, _) -> info.componentName.packageName != context.packageName }
            .map { (info, user) -> Entry(idOf(info.componentName, user), info.label.toString(), info) }
            .sortedBy { it.label.lowercase() }

    fun launch(id: String): Boolean {
        findShortcut(id)?.let { (shortcut, user) ->
            return runCatching { launcherApps.startShortcut(shortcut.`package`, shortcut.id, null, null, user) }.isSuccess
        }
        val (component, user) = find(id) ?: return false
        return runCatching { launcherApps.startMainActivity(component, user, null, null) }.isSuccess
    }

    fun showInfo(id: String): Boolean {
        val (component, user) = find(id) ?: return false
        return runCatching { launcherApps.startAppDetailsActivity(component, user, null, null) }.isSuccess
    }

    /** The phone's own apps and a work profile – not a locked/paused profile or the private space. */
    private fun isShown(user: UserHandle): Boolean {
        if (user == android.os.Process.myUserHandle()) return true
        if (users.isQuietModeEnabled(user)) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            val type = runCatching { launcherApps.getLauncherUserInfo(user)?.userType }.getOrNull()
            if (type == null || type == UserManager.USER_TYPE_PROFILE_PRIVATE) return false
        }
        return true
    }

    private fun idOf(component: ComponentName, user: UserHandle) =
        "${component.flattenToShortString()}|${users.getSerialNumberForUser(user)}"

    /** Only apps that are really installed can be started this way. */
    private fun find(id: String): Pair<ComponentName, UserHandle>? {
        val parts = id.split("|")
        if (parts.size != 2) return null
        val component = ComponentName.unflattenFromString(parts[0]) ?: return null
        val user = parts[1].toLongOrNull()?.let { users.getUserForSerialNumber(it) } ?: return null
        val exists = launcherApps.getActivityList(component.packageName, user).any { it.componentName == component }
        return if (exists) component to user else null
    }

    private fun encode(info: LauncherActivityInfo): String = encode(info.getBadgedIcon(0))

    private fun encode(drawable: Drawable): String {
        val size = 128
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        drawable.setBounds(0, 0, size, size)
        drawable.draw(Canvas(bitmap))
        val out = ByteArrayOutputStream()
        val (format, mime) =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Bitmap.CompressFormat.WEBP_LOSSY to "image/webp"
            } else {
                Bitmap.CompressFormat.PNG to "image/png"
            }
        bitmap.compress(format, 90, out)
        bitmap.recycle()
        return "data:$mime;base64,${Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)}"
    }
}
