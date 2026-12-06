package com.rgbtuning.app

import android.app.Activity
import android.graphics.BitmapFactory
import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.ImageView
import android.widget.TextView

/**
 * Zeigt die Testbilder bildschirmfuellend. Bedienung mit der Fernbedienung:
 * ◀ ▶ wechselt das Testbild, OK blendet die Hilfe ein, Zurueck beendet.
 * Die Messung macht das Handy (Webseite, per QR-Code auf dem Startbild).
 */
class MainActivity : Activity() {

    private lateinit var image: ImageView
    private lateinit var label: TextView
    private var index = 0

    private val titles = listOf(
        "Start · QR-Code mit dem Handy scannen",
        "1/4 · Helligkeit",
        "2/4 · Kontrast",
        "3/4 · Farbtemperatur",
        "4/4 · Sättigung"
    )
    private val hideLabel = Runnable { label.animate().alpha(0f).setDuration(400).start() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_main)
        image = findViewById(R.id.image)
        label = findViewById(R.id.label)
        index = savedInstanceState?.getInt("index") ?: 0
        image.setOnClickListener { show(index + 1) }   // Touch-Geraete: Tippen = weiter
        show(index)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
        }
    }

    private fun show(i: Int) {
        index = (i + COUNT) % COUNT
        assets.open("p/$index.png").use { image.setImageBitmap(BitmapFactory.decodeStream(it)) }
        label.text = titles[index] + "   ◀ ▶ wechseln"
        label.removeCallbacks(hideLabel)
        label.alpha = 1f
        // Auf den Messbildern die Beschriftung schnell ausblenden, damit sie die Messung nicht stoert
        label.postDelayed(hideLabel, if (index == 0) 600_000L else 2500L)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean = when (keyCode) {
        KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_NEXT, KeyEvent.KEYCODE_PAGE_DOWN,
        KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> { show(index + 1); true }
        KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_MEDIA_PREVIOUS, KeyEvent.KEYCODE_PAGE_UP,
        KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_MEDIA_REWIND -> { show(index - 1); true }
        KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_DPAD_UP,
        KeyEvent.KEYCODE_DPAD_DOWN -> { show(index); true }
        else -> super.onKeyDown(keyCode, event)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt("index", index)
    }

    companion object { const val COUNT = 5 }
}
