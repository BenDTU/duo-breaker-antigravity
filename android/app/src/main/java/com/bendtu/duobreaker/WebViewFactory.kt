package com.bendtu.duobreaker

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.IOException

/**
 * Shared low-latency WebView setup serving bundled Vite dist assets over
 * https://duobreaker.local/ so ES modules load cleanly with zero file:// CORS issues.
 */
object WebViewFactory {
    const val HOST = "duobreaker.local"
    const val BASE_URL = "https://$HOST/index.html"
    private val mainHandler = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    fun createGameWebView(
        context: Context,
        displayRole: String,
        onPeerMessage: (String) -> Unit,
    ): WebView {
        val webView = WebView(context).apply {
            setBackgroundColor(Color.BLACK)
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            isFocusable = true
            isFocusableInTouchMode = true
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_NO_CACHE
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }

        webView.addJavascriptInterface(
            object {
                @JavascriptInterface
                fun sendToPeer(jsonPayload: String) {
                    mainHandler.post { onPeerMessage(jsonPayload) }
                }
            },
            "DuoBridge"
        )

        val assets = context.assets
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url ?: return null
                if (uri.host != HOST) return null
                val rawPath = (uri.path ?: "/index.html").trimStart('/')
                val assetPath = if (rawPath.isEmpty()) "www/index.html" else "www/$rawPath"
                return try {
                    val stream = assets.open(assetPath)
                    WebResourceResponse(mimeFor(assetPath), "UTF-8", stream)
                } catch (_: IOException) {
                    WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
                }
            }
        }

        webView.loadUrl("$BASE_URL?display=$displayRole")
        return webView
    }

    fun deliverToPeer(target: WebView?, rawJson: String) {
        if (target == null) return
        val quoted = JSONObject.quote(rawJson)
        target.evaluateJavascript("window.__duoBridgeReceive && window.__duoBridgeReceive($quoted);", null)
    }

    private fun mimeFor(path: String): String {
        val lower = path.lowercase()
        return when {
            lower.endsWith(".html") -> "text/html"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript"
            lower.endsWith(".css") -> "text/css"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".json") -> "application/json"
            lower.endsWith(".wasm") -> "application/wasm"
            else -> "application/octet-stream"
        }
    }
}
