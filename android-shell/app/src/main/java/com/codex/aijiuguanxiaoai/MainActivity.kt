package com.codex.aijiuguanxiaoai

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewClientCompat

class MainActivity : AppCompatActivity() {
    private var webView: WebView? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        enableImmersiveMode()

        val nextWebView = WebView(this)
        nextWebView.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        nextWebView.isFocusable = true
        nextWebView.isFocusableInTouchMode = true
        nextWebView.setBackgroundColor(Color.BLACK)
        nextWebView.webChromeClient = WebChromeClient()
        nextWebView.webViewClient = WebViewClientCompat()
        nextWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            mediaPlaybackRequiresUserGesture = false
            builtInZoomControls = false
            displayZoomControls = false
            loadWithOverviewMode = true
            useWideViewPort = true
        }
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        nextWebView.loadUrl(BuildConfig.DISPLAY_URL)
        setContentView(nextWebView)
        nextWebView.requestFocus()
        webView = nextWebView
    }

    override fun onResume() {
        super.onResume()
        enableImmersiveMode()
        webView?.requestFocus()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action != KeyEvent.ACTION_DOWN) {
            return super.dispatchKeyEvent(event)
        }

        return when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_UP -> {
                dispatchRemoteMove("up")
                true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                dispatchRemoteMove("down")
                true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                dispatchRemoteMove("left")
                true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                dispatchRemoteMove("right")
                true
            }
            KeyEvent.KEYCODE_DPAD_CENTER,
            KeyEvent.KEYCODE_ENTER,
            KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                dispatchRemoteSelect()
                true
            }
            KeyEvent.KEYCODE_MENU,
            KeyEvent.KEYCODE_INFO -> {
                dispatchRemoteToggle()
                true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                dispatchRemoteCommand("advance")
                true
            }
            else -> super.dispatchKeyEvent(event)
        }
    }

    override fun onDestroy() {
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    private fun enableImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    private fun evaluateRemote(script: String) {
        webView?.evaluateJavascript(
            "(function(){ if (window.jiuguanRemote) { $script } })();",
            null,
        )
    }

    private fun dispatchRemoteMove(direction: String) {
        evaluateRemote("window.jiuguanRemote.move('$direction');")
    }

    private fun dispatchRemoteSelect() {
        evaluateRemote("window.jiuguanRemote.select();")
    }

    private fun dispatchRemoteToggle() {
        evaluateRemote("window.jiuguanRemote.toggle();")
    }

    private fun dispatchRemoteCommand(command: String) {
        evaluateRemote("window.jiuguanRemote.command('$command');")
    }
}
