package de.simonroedig.smartassistant

import android.content.pm.LauncherApps
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity

/**
 * An app asks to put a shortcut on the home screen ("Add to Home screen" in Firefox or
 * Chrome – a web app, say): taken at once, since that's what was just tapped there. It
 * shows up under Apps like any app; holding it there takes it off again.
 */
class PinShortcutActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val request = runCatching { getSystemService(LauncherApps::class.java).getPinItemRequest(intent) }.getOrNull()
        if (request != null && request.requestType == LauncherApps.PinItemRequest.REQUEST_TYPE_SHORTCUT && request.isValid) {
            val label = request.shortcutInfo?.shortLabel?.toString()
            if (runCatching { request.accept() }.getOrDefault(false)) {
                Toast.makeText(this, if (label.isNullOrBlank()) "Added to Apps" else "$label is in Apps now", Toast.LENGTH_SHORT)
                    .show()
            }
        }
        finish()
    }
}
