package com.bendtu.duobreaker

import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.view.Display
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity

/**
 * Primary Activity for the Retroid Pocket Duo top 5.5" 1920x1080 120Hz AMOLED screen.
 * Automatically attaches SecondaryDeckPresentation to the bottom 4.5" 1280x960 screen
 * when present, and falls back gracefully to single-screen stacked mode (?display=dual).
 */
class MainActivity : AppCompatActivity() {

    private lateinit var displayManager: DisplayManager
    private var topWebView: WebView? = null
    private var deckPresentation: SecondaryDeckPresentation? = null
    private var isDualMode = false

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) = refreshSecondaryDisplay()
        override fun onDisplayRemoved(displayId: Int) = refreshSecondaryDisplay()
        override fun onDisplayChanged(displayId: Int) {}
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        requestHighestRefreshRate()

        displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        val secondary = findSecondaryDisplay()
        isDualMode = secondary != null

        val role = if (isDualMode) "top" else "dual"
        topWebView = WebViewFactory.createGameWebView(
            context = this,
            displayRole = role,
            onPeerMessage = { json -> deckPresentation?.sendFromTop(json) }
        )
        setContentView(topWebView)
        applyImmersiveFullscreen()

        if (secondary != null) {
            attachPresentation(secondary)
        }
        displayManager.registerDisplayListener(displayListener, null)
    }

    private fun requestHighestRefreshRate() {
        val disp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else windowManager.defaultDisplay
        val maxHz = disp?.supportedModes?.maxOfOrNull { it.refreshRate } ?: 120f
        val lp = window.attributes
        lp.preferredRefreshRate = maxHz
        window.attributes = lp
    }

    private fun applyImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.apply {
                hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        }
    }

    private fun findSecondaryDisplay(): Display? {
        val primaryId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display?.displayId ?: Display.DEFAULT_DISPLAY
        } else {
            Display.DEFAULT_DISPLAY
        }
        val presentations = displayManager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)
        presentations.firstOrNull { it.displayId != primaryId && it.state != Display.STATE_OFF }?.let { return it }
        return displayManager.displays.firstOrNull { it.displayId != primaryId && it.state != Display.STATE_OFF }
    }

    private fun attachPresentation(secondary: Display) {
        if (deckPresentation?.display?.displayId == secondary.displayId) return
        detachPresentation()
        deckPresentation = SecondaryDeckPresentation(
            outerContext = this,
            display = secondary,
            onMessageToTop = { json -> WebViewFactory.deliverToPeer(topWebView, json) }
        ).also { it.show() }
    }

    private fun detachPresentation() {
        deckPresentation?.release()
        deckPresentation = null
    }

    private fun refreshSecondaryDisplay() {
        val secondary = findSecondaryDisplay()
        if (secondary != null) {
            if (!isDualMode) {
                isDualMode = true
                topWebView?.loadUrl("${WebViewFactory.BASE_URL}?display=top")
            }
            attachPresentation(secondary)
        } else {
            detachPresentation()
            if (isDualMode) {
                isDualMode = false
                topWebView?.loadUrl("${WebViewFactory.BASE_URL}?display=dual")
            }
        }
    }

    // Forward Retroid Pocket Duo Hall-effect sticks & Hat D-pad directly into JS engine
    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        if ((event.source and InputDevice.SOURCE_JOYSTICK) != 0 &&
            event.action == MotionEvent.ACTION_MOVE
        ) {
            val lx = event.getAxisValue(MotionEvent.AXIS_X)
            val rx = event.getAxisValue(MotionEvent.AXIS_Z)
            val hatX = event.getAxisValue(MotionEvent.AXIS_HAT_X)
            val best = when {
                kotlin.math.abs(hatX) > 0.25f -> hatX
                kotlin.math.abs(lx) >= kotlin.math.abs(rx) -> lx
                else -> rx
            }
            topWebView?.evaluateJavascript("window.__duoNativeAxis && window.__duoNativeAxis($best);", null)
            return true
        }
        return super.dispatchGenericMotionEvent(event)
    }

    // Forward Retroid Pocket Duo hardware buttons (D-Pad, A/B/X/Y, L1/R1, L2/R2, Start/Select)
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val down = event.action == KeyEvent.ACTION_DOWN
        val first = down && event.repeatCount == 0
        when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                topWebView?.evaluateJavascript("window.__duoNativeDpad && window.__duoNativeDpad('left', $down);", null)
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                topWebView?.evaluateJavascript("window.__duoNativeDpad && window.__duoNativeDpad('right', $down);", null)
                return true
            }
            KeyEvent.KEYCODE_BUTTON_A,
            KeyEvent.KEYCODE_BUTTON_B,
            KeyEvent.KEYCODE_BUTTON_X,
            KeyEvent.KEYCODE_BUTTON_Y,
            KeyEvent.KEYCODE_BUTTON_R2,
            KeyEvent.KEYCODE_DPAD_CENTER -> {
                if (first) sendNativeBtn("action")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_START -> {
                if (first) sendNativeBtn("pause")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_SELECT -> {
                if (first) sendNativeBtn("restart")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_L1 -> {
                if (first) sendNativeBtn("prev")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_R1 -> {
                if (first) sendNativeBtn("next")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_L2 -> {
                if (first) sendNativeBtn("res")
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun sendNativeBtn(name: String) {
        topWebView?.evaluateJavascript("window.__duoNativeButton && window.__duoNativeButton('$name');", null)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveFullscreen()
    }

    override fun onPause() {
        super.onPause()
        topWebView?.onPause()
        deckPresentation?.webView?.onPause()
    }

    override fun onResume() {
        super.onResume()
        topWebView?.onResume()
        deckPresentation?.webView?.onResume()
    }

    override fun onDestroy() {
        displayManager.unregisterDisplayListener(displayListener)
        detachPresentation()
        topWebView?.destroy()
        topWebView = null
        super.onDestroy()
    }
}
