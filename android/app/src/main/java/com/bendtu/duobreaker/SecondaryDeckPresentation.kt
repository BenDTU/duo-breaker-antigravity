package com.bendtu.duobreaker

import android.app.Presentation
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.Display
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebView

/**
 * Secondary display Presentation targeting the Retroid Pocket Duo's bottom
 * 4.5-inch 1280x960 120Hz AMOLED touchscreen.
 */
class SecondaryDeckPresentation(
    outerContext: Context,
    display: Display,
    private val onMessageToTop: (String) -> Unit,
) : Presentation(outerContext, display) {

    var webView: WebView? = null
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Request highest refresh rate supported by the secondary display (120Hz on Retroid Pocket Duo)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val lp = window?.attributes
            if (lp != null) {
                lp.preferredRefreshRate = display.supportedModes.maxOfOrNull { it.refreshRate } ?: 120f
                window?.attributes = lp
            }
        }

        val wv = WebViewFactory.createGameWebView(
            context = context,
            displayRole = "bottom",
            onPeerMessage = onMessageToTop,
        )
        webView = wv
        setContentView(wv)
        applyFullscreen()
    }

    private fun applyFullscreen() {
        val win = window ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            win.setDecorFitsSystemWindows(false)
            win.insetsController?.apply {
                hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        }
    }

    fun sendFromTop(rawJson: String) {
        WebViewFactory.deliverToPeer(webView, rawJson)
    }

    override fun onStop() {
        super.onStop()
    }

    fun release() {
        webView?.destroy()
        webView = null
        dismiss()
    }
}
