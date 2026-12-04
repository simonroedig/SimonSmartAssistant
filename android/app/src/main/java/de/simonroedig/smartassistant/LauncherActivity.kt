package de.simonroedig.smartassistant

import android.annotation.SuppressLint
import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.UserHandle
import android.provider.Settings
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.accessibility.AccessibilityManager
import android.view.InputDevice
import android.view.PixelCopy
import android.view.View
import android.view.MotionEvent
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.net.ConnectivityManager
import android.net.Network
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

/**
 * The home screen: the dashboard (the same web app as on the wall display and
 * in the browser) in a WebView, plus what only a launcher can do – list and
 * open the installed apps, search the web in the default browser, update itself.
 */
/** How soon after a tap the window must get the focus for the tap to count as "early". */
private const val EARLY_TAP_MS = 1500L

/** The last look stays at most this long when the page takes longer to show itself again. */
private const val UNVEIL_FALLBACK_MS = 2000L

class LauncherActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private lateinit var webView: WebView
    private lateinit var apps: AppRepository
    private lateinit var bridge: Bridge
    private lateinit var offline: OfflineScreen
    private var loadFailed = false
    /** How the page looked when leaving – shown at once on coming back, until the page draws again. */
    private lateinit var snapshot: ImageView
    private var lastFrame: Bitmap? = null
    private var unveilToken = 0
    private var rendererGone = false
    private var insetScript: ScriptHandler? = null
    private var safeArea: Pair<Float, Float>? = null
    private var failedUrl: String? = null
    private var themed = false
    // A tap that came while the window didn't have the focus yet (just back from an app):
    // where it landed (CSS px in the page) and when.
    private var earlyTap: Pair<Float, Float>? = null
    private var earlyTapAt = 0L
    private val connectivity by lazy { getSystemService(ConnectivityManager::class.java) }

    // Back online: bring the dashboard back by itself.
    private val networkCallback =
        object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                root.post { if (offline.isShown) retry() }
            }
        }
    private val dashboard: Uri = Uri.parse(BuildConfig.DASHBOARD_URL)
    private val prefs by lazy { getSharedPreferences("launcher", MODE_PRIVATE) }

    private val packageCallback = object : LauncherApps.Callback() {
        override fun onPackageRemoved(packageName: String, user: UserHandle) = appsChanged()
        override fun onPackageAdded(packageName: String, user: UserHandle) = appsChanged()
        override fun onPackageChanged(packageName: String, user: UserHandle) = appsChanged()
        override fun onPackagesAvailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
            appsChanged()
        override fun onPackagesUnavailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
            appsChanged()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val background = prefs.getInt("background", Color.parseColor("#060913"))
        applySystemBars(prefs.getBoolean("dark", true))

        root = FrameLayout(this).apply { setBackgroundColor(background) }
        webView = WebView(this).apply { setBackgroundColor(background) }
        root.addView(webView, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        // Above the page, below the offline screen; never takes a touch (they reach the page).
        snapshot = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_XY
            visibility = View.GONE
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        root.addView(snapshot, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        // Some systems (ColorOS) end a hidden page's process first: kept like a visible one's.
        webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        apps = AppRepository(this)
        // The blocked-apps set, ready for the accessibility service.
        AppFilter.ensureLoaded(this)
        offline = OfflineScreen(this, apps, onRetry = ::retry, onHomeSettings = ::openHomeSettings)
        root.addView(offline.view, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        setContentView(root)

        // The page draws behind the transparent status and gesture bars, so its own
        // background shows through them; it keeps its content clear of them with the
        // sizes it gets as --safe-top/--safe-bottom. Only the keyboard pushes it up.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, 0, bars.right, keyboard.bottom)
            offline.applyInsets(bars.top, bars.bottom)
            val density = resources.displayMetrics.density
            // With the keyboard up, nothing of the page is behind the gesture bar.
            publishSafeArea(bars.top / density, if (keyboard.bottom > 0) 0f else bars.bottom / density)
            WindowInsetsCompat.CONSUMED
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setSupportZoom(false)
            builtInZoomControls = false
            textZoom = 100
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString SmartAssistantLauncher/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptCookie(true)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.scheme == dashboard.scheme && url.host == dashboard.host) return false
                // Everything else (links, mail, phone numbers) opens in its own app.
                openExternal(Intent(Intent.ACTION_VIEW, url))
                return true
            }

            // The dashboard didn't load: show the offline screen instead of the browser's error page.
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) pageFailed(request.url.toString())
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse,
            ) {
                if (request.isForMainFrame && errorResponse.statusCode >= 500) pageFailed(request.url.toString())
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!loadFailed) offline.hide()
            }

            // The page's process ended (the system needed memory): start the page afresh
            // instead of taking the whole launcher down with it.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (rendererGone) return true
                rendererGone = true
                root.removeView(view)
                view.destroy()
                recreate()
                return true
            }
        }

        bridge = Bridge(this, apps)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            // Only the dashboard itself gets the launcher functions – no other page.
            val origin = "${dashboard.scheme}://${dashboard.host}"
            WebViewCompat.addWebMessageListener(webView, "SmartLauncher", setOf(origin), bridge)
        }
        UpdateStatus.listener = { status -> bridge.send(JSONObject().put("type", "updateStatus").put("status", status)) }
        apps.launcherApps.registerCallback(packageCallback, Handler(Looper.getMainLooper()))
        connectivity.registerDefaultNetworkCallback(networkCallback)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                // Back walks back in the dashboard (closing sheets first); a home screen never "exits".
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) webView.goBack()
                }
            },
        )

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(BuildConfig.DASHBOARD_URL)
        }
    }

    /** The home button (or gesture) while the launcher is open or comes back: show the home screen. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == Intent.ACTION_MAIN && intent.hasCategory(Intent.CATEGORY_HOME)) {
            // Coming back from an app (not yet resumed): the page jumps instead of animating –
            // a tap during a scroll animation would only stop it.
            val returning = !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
            bridge.send(JSONObject().put("type", "home").put("returning", returning))
        }
    }

    // No endTouch() here: coming back, the finger may already be down for the next tap
    // (the window takes touches before the activity counts as resumed), and cancelling
    // it would swallow that tap. Leaving (onPause) ends whatever was going on.
    // Coming back from an app: the last look at once (some systems drop the page's drawing
    // while it's hidden, and it would be dark until drawn again).
    override fun onRestart() {
        super.onRestart()
        val frame = lastFrame ?: return
        if (offline.isShown || frame.width != webView.width || frame.height != webView.height) return
        snapshot.animate().cancel()
        snapshot.alpha = 1f
        snapshot.setImageBitmap(frame)
        snapshot.visibility = View.VISIBLE
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        if (snapshot.visibility == View.VISIBLE) unveilWhenDrawn()
        // The time limits stop counting the app just left.
        FilterService.instance?.launcherShown()
        if (offline.isShown) retry()
    }

    override fun onPause() {
        captureFrame()
        endTouch()
        webView.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    // Back from another app: the page has the focus again before the first tap, so
    // that tap isn't spent on giving it the focus.
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (!hasFocus) return
        if (!webView.hasFocus()) webView.requestFocus()
        val tap = earlyTap
        earlyTap = null
        if (tap != null && SystemClock.uptimeMillis() - earlyTapAt < EARLY_TAP_MS) {
            // Let the tap finish in the page first, then see what it was meant for.
            root.postDelayed({ finishEarlyTap(tap.first, tap.second) }, 120)
        }
    }

    /** Notes taps that arrive before the window has the focus (see [finishEarlyTap]). */
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN && !hasWindowFocus()) {
            val at = IntArray(2)
            webView.getLocationInWindow(at)
            val density = resources.displayMetrics.density
            earlyTap = (event.x - at[0]) / density to (event.y - at[1]) / density
            earlyTapAt = SystemClock.uptimeMillis()
        }
        return super.dispatchTouchEvent(event)
    }

    /**
     * A text field tapped right after coming back from an app, before Android gave the
     * window its focus back: the page may have taken the tap without opening the keyboard
     * (or not taken it at all). If the tap landed on a text field, it gets the focus and
     * the keyboard comes up – one tap, like at any other time. Other taps are left alone.
     */
    private fun finishEarlyTap(x: Float, y: Float) {
        val script =
            """
            (function (x, y) {
              var t = document.elementFromPoint(x, y);
              if (!t) return false;
              var label = t.closest && t.closest("label");
              var el = (label && label.control) || (t.closest && t.closest("input, textarea, [contenteditable]"));
              if (!el || el.disabled || el.readOnly) return false;
              if (el.tagName === "INPUT" && /^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/.test(el.type)) return false;
              if (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" && !el.isContentEditable) return false;
              if (document.activeElement !== el) el.focus({ preventScroll: true });
              return document.activeElement === el;
            })($x, $y)
            """.trimIndent()
        webView.evaluateJavascript(script) { result ->
            if (result != "true") return@evaluateJavascript
            webView.requestFocus()
            getSystemService(InputMethodManager::class.java)?.showSoftInput(webView, 0)
        }
    }

    /**
     * Ends a touch the page may still count as going on – the tap that opened an
     * app, ended while the launcher was already leaving. Otherwise the next tap
     * after coming back can get lost.
     */
    private fun endTouch() {
        earlyTap = null
        val now = SystemClock.uptimeMillis()
        val cancel = MotionEvent.obtain(now, now, MotionEvent.ACTION_CANCEL, 0f, 0f, 0)
        cancel.source = InputDevice.SOURCE_TOUCHSCREEN
        webView.dispatchTouchEvent(cancel)
        cancel.recycle()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (!rendererGone) webView.saveState(outState)
    }

    override fun onDestroy() {
        apps.launcherApps.unregisterCallback(packageCallback)
        runCatching { connectivity.unregisterNetworkCallback(networkCallback) }
        UpdateStatus.listener = null
        if (!rendererGone) webView.destroy()
        lastFrame = null
        super.onDestroy()
    }

    /** The page as it is on screen now, kept for coming back (a copy of the window, no redraw). */
    private fun captureFrame() {
        if (offline.isShown || rendererGone || webView.width == 0 || webView.height == 0) return
        val at = IntArray(2)
        webView.getLocationInWindow(at)
        val area = Rect(at[0], at[1], at[0] + webView.width, at[1] + webView.height)
        val reusable = lastFrame?.takeIf {
            it.width == webView.width && it.height == webView.height && snapshot.visibility != View.VISIBLE
        }
        val bitmap = reusable ?: Bitmap.createBitmap(webView.width, webView.height, Bitmap.Config.ARGB_8888)
        runCatching {
            PixelCopy.request(
                window,
                area,
                bitmap,
                { result -> lastFrame = if (result == PixelCopy.SUCCESS) bitmap else null },
                Handler(Looper.getMainLooper()),
            )
        }.onFailure { lastFrame = null }
    }

    /** Away with the last look once the page has drawn itself again (or after a while anyway). */
    private fun unveilWhenDrawn() {
        val token = ++unveilToken
        if (WebViewFeature.isFeatureSupported(WebViewFeature.VISUAL_STATE_CALLBACK)) {
            WebViewCompat.postVisualStateCallback(webView, token.toLong()) { unveil(token) }
        }
        snapshot.postDelayed({ unveil(token) }, UNVEIL_FALLBACK_MS)
    }

    private fun unveil(token: Int) {
        if (token != unveilToken || snapshot.visibility != View.VISIBLE) return
        unveilToken++
        // A frame later the page's drawing is on screen under it; then a short fade.
        snapshot.postOnAnimation {
            snapshot.animate().alpha(0f).setDuration(120).withEndAction {
                snapshot.visibility = View.GONE
                snapshot.setImageDrawable(null)
            }.start()
        }
    }

    private fun pageFailed(url: String) {
        loadFailed = true
        failedUrl = url
        offline.show(prefs.getInt("background", Color.parseColor("#060913")), prefs.getBoolean("dark", true))
    }

    /** Loads the dashboard again (the page that failed, or home). */
    private fun retry() {
        loadFailed = false
        webView.loadUrl(failedUrl ?: BuildConfig.DASHBOARD_URL)
    }

    private fun appsChanged() {
        bridge.send(JSONObject().put("type", "appsChanged"))
    }

    /**
     * Tells the page how much of the screen the status and gesture bars cover (CSS px):
     * before its first paint (document-start script) and right away for the open page.
     */
    private fun publishSafeArea(top: Float, bottom: Float) {
        if (safeArea == top to bottom) return
        safeArea = top to bottom
        val script =
            "(function(s){s.setProperty('--safe-top','${top}px');s.setProperty('--safe-bottom','${bottom}px')})" +
                "(document.documentElement.style)"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            insetScript?.remove()
            val origin = "${dashboard.scheme}://${dashboard.host}"
            insetScript = WebViewCompat.addDocumentStartJavaScript(webView, script, setOf(origin))
        }
        webView.evaluateJavascript(script, null)
    }

    /** The dashboard's background and light/dark theme, so the status bar blends in. */
    fun applyTheme(color: String, dark: Boolean) {
        val parsed = runCatching { Color.parseColor(color) }.getOrNull() ?: return
        // Unchanged (the page says it again when it comes back): leave the window alone.
        if (themed && prefs.getInt("background", 0) == parsed && prefs.getBoolean("dark", true) == dark) return
        themed = true
        root.setBackgroundColor(parsed)
        webView.setBackgroundColor(parsed)
        applySystemBars(dark)
        prefs.edit {
            putInt("background", parsed)
            putBoolean("dark", dark)
        }
    }

    private fun applySystemBars(dark: Boolean) {
        val style =
            if (dark) {
                SystemBarStyle.dark(Color.TRANSPARENT)
            } else {
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
            }
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }

    /**
     * The browser picked in Android's settings (Default apps → Browser app), or null when
     * none is picked (the system would ask which one).
     */
    private fun defaultBrowser(): String? {
        val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.example.com")).addCategory(Intent.CATEGORY_BROWSABLE)
        val pkg = packageManager.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        return if (pkg == null || pkg == "android" || pkg.contains("resolver")) null else pkg
    }

    /**
     * Searches the web in the default browser (with its own search engine); without a query it
     * just opens the browser.
     */
    fun webSearch(query: String) {
        val text = query.trim()
        val browser = defaultBrowser()
        val google = Uri.parse("https://www.google.com/search?q=${Uri.encode(text)}")
        val attempts =
            if (text.isEmpty()) {
                listOfNotNull(
                    browser?.let { packageManager.getLaunchIntentForPackage(it) },
                    Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com")),
                )
            } else {
                listOfNotNull(
                    browser?.let { Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, text).setPackage(it) },
                    browser?.let { Intent(Intent.ACTION_VIEW, google).setPackage(it) },
                    Intent(Intent.ACTION_VIEW, google),
                )
            }
        for (intent in attempts) {
            if (openExternal(intent)) return
        }
    }

    /** Where "Usage data access" is allowed (for the apps used last) – this app's page, if the phone has one. */
    fun openUsageAccess() {
        val page = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:$packageName"))
        if (!openExternal(page)) openExternal(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
    }

    /** The system's choice of home app (to make this one the default). */
    fun openHomeSettings() {
        openExternal(Intent(Settings.ACTION_HOME_SETTINGS))
    }

    /** The accessibility settings, where the app filter is switched on. */
    fun openAccessibilitySettings() {
        openExternal(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    /** Whether the app-filter accessibility service is on right now. */
    private fun isFilterEnabled(): Boolean {
        val manager = getSystemService(AccessibilityManager::class.java) ?: return false
        return manager
            .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { it.resolveInfo.serviceInfo.packageName == packageName }
    }

    /** For the page: is the filter on (enforced), and which apps it blocks. */
    fun appFilterStatus(): JSONObject {
        AppFilter.ensureLoaded(this)
        return JSONObject()
            .put("enabled", isFilterEnabled())
            .put("blocked", JSONArray(AppFilter.blocked.toList()))
    }

    private fun openExternal(intent: Intent): Boolean =
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
}
