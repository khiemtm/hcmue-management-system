package vn.edu.hcmue.attendance

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView

class WebPortalScreen(
    private val host: AppHost,
    private val openFileChooser: (ValueCallback<Array<Uri>>, Intent) -> Unit,
) : FeatureScreen {

    private val ctx get() = host.ctx
    private var webView: WebView? = null
    private var progressBar: ProgressBar? = null
    private var backBtn: TextView? = null
    private var forwardBtn: TextView? = null

    private fun initialPortalUrl(): String {
        val sess = host.api.session
        val base = host.api.serverUrl.trimEnd('/')
        return when {
            sess == null -> "$base/login"
            sess.isSuperAdmin -> "$base/admin"
            sess.isStudent && !sess.canManageAttendance -> "$base/admin/portal"
            else -> "$base/admin"
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun buildView(): View {
        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(UiKit.BG)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Compact native web navigation bar
        val navBar = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(UiKit.SURFACE)
            val px = UiKit.dp(ctx, 8)
            val py = UiKit.dp(ctx, 4)
            setPadding(px, py, px, py)
        }
        val rippleRes = UiKit.rippleBorderlessRes(ctx)
        fun navIcon(label: String, desc: String, onClick: () -> Unit): TextView {
            return TextView(ctx).apply {
                text = label
                textSize = 16f
                gravity = Gravity.CENTER
                contentDescription = desc
                setTextColor(UiKit.SLATE_700)
                if (rippleRes != 0) setBackgroundResource(rippleRes)
                layoutParams = LinearLayout.LayoutParams(UiKit.dp(ctx, 40), UiKit.dp(ctx, 36))
                setOnClickListener { onClick() }
            }
        }

        val btnBack = navIcon("←", "Quay lại") {
            if (webView?.canGoBack() == true) webView?.goBack()
        }
        val btnFwd = navIcon("→", "Tiến tới") {
            if (webView?.canGoForward() == true) webView?.goForward()
        }
        val btnReload = navIcon("↻", "Tải lại trang") {
            host.api.syncCookiesToWebView()
            webView?.reload()
        }
        val btnHome = navIcon("⌂", "Trang chính") {
            host.api.syncCookiesToWebView()
            webView?.loadUrl(initialPortalUrl())
        }
        backBtn = btnBack
        forwardBtn = btnFwd

        val urlHint = UiKit.mutedText(ctx, "Cổng thông tin HCMUE Portal", 12f).apply {
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = UiKit.dp(ctx, 6)
                marginEnd = UiKit.dp(ctx, 6)
            }
        }

        navBar.addView(btnBack)
        navBar.addView(btnFwd)
        navBar.addView(btnReload)
        navBar.addView(urlHint)
        navBar.addView(btnHome)
        root.addView(navBar)

        val pb = ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                UiKit.dp(ctx, 3)
            )
        }
        progressBar = pb
        root.addView(pb)

        val frame = FrameLayout(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        host.api.syncCookiesToWebView()
        val wv = WebView(ctx).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.allowContentAccess = true
            settings.loadWithOverviewMode = true
            settings.useWideViewPort = true
            settings.setSupportZoom(true)
            settings.builtInZoomControls = true
            settings.displayZoomControls = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.userAgentString = "${settings.userAgentString} HCMUEPortalAndroid/${host.api.appVersion}"

            val cm = CookieManager.getInstance()
            cm.setAcceptCookie(true)
            cm.setAcceptThirdPartyCookies(this, true)

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return false
                    val hostName = uri.host.orEmpty().lowercase()
                    val scheme = uri.scheme.orEmpty().lowercase()
                    if (scheme == "mailto" || scheme == "tel") {
                        try {
                            ctx.startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {
                        }
                        return true
                    }
                    if (hostName.isNotBlank() && !hostName.endsWith("tmkhiem.id.vn") && !hostName.endsWith("hcmue.edu.vn")) {
                        try {
                            ctx.startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {
                        }
                        return true
                    }
                    return false
                }

                override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                    progressBar?.visibility = View.VISIBLE
                    updateNavState()
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    progressBar?.visibility = View.GONE
                    CookieManager.getInstance().flush()
                    updateNavState()
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    progressBar?.progress = newProgress
                    if (newProgress >= 100) {
                        progressBar?.visibility = View.GONE
                    }
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    if (filePathCallback == null) return false
                    val intent = try {
                        fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    } catch (_: Exception) {
                        Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    }
                    openFileChooser(filePathCallback, intent)
                    return true
                }
            }

            setDownloadListener { url, _, _, _, _ ->
                try {
                    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {
                    host.toast("Không thể mở liên kết tải tệp")
                }
            }
        }

        webView = wv
        frame.addView(wv)
        root.addView(frame)
        wv.loadUrl(initialPortalUrl())
        updateNavState()
        return root
    }

    private fun updateNavState() {
        backBtn?.alpha = if (webView?.canGoBack() == true) 1f else 0.35f
        forwardBtn?.alpha = if (webView?.canGoForward() == true) 1f else 0.35f
    }

    fun handleBackPress(): Boolean {
        val wv = webView ?: return false
        if (wv.canGoBack()) {
            wv.goBack()
            return true
        }
        return false
    }

    override fun onResume() {
        webView?.onResume()
    }

    override fun onPause() {
        webView?.onPause()
    }

    override fun onDestroy() {
        try {
            webView?.stopLoading()
            webView?.destroy()
        } catch (_: Exception) {
        }
        webView = null
    }
}
