package com.rgbtuning.app

import android.app.Activity
import android.graphics.BitmapFactory
import android.graphics.drawable.BitmapDrawable
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.ImageView
import android.widget.TextView
import org.json.JSONArray

/**
 * Zeigt die Testbilder bildschirmfuellend. Bedienung mit der Fernbedienung:
 * ◀ ▶ wechselt das Testbild, OK blendet die Beschriftung ein, Zurueck beendet.
 * Gemessen wird auf dem Handy (Webseite, per QR-Code auf dem Startbild).
 */
class MainActivity : Activity() {

    private lateinit var image: ImageView
    private lateinit var label: TextView
    private lateinit var titles: List<String>
    private var index = 0

    private val hideLabel = Runnable { label.animate().alpha(0f).setDuration(300).start() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_main)
        image = findViewById(R.id.image)
        label = findViewById(R.id.label)
        titles = loadTitles()
        index = savedInstanceState?.getInt("index") ?: 0
        image.setOnClickListener { show(index + 1) }   // Touch-Geraete: Tippen = weiter
        show(index)
    }

    /** Titel der Testbilder aus assets/p/titles.json (wird mit den Bildern erzeugt). */
    private fun loadTitles(): List<String> = try {
        val json = assets.open("p/titles.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val arr = JSONArray(json)
        List(arr.length()) { arr.getString(it) }
    } catch (e: Exception) {
        listOf("Start", "Helligkeit", "Kontrast", "Farbtemperatur", "Farbe", "Schärfe & Fokus", "Kontrolle")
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
        val count = titles.size
        index = (i + count) % count
        val bmp = assets.open("p/$index.png").use { BitmapFactory.decodeStream(it) }
        // Ohne Glaettung skalieren: QR-Code, Feinlinien und Stufen bleiben pixelgenau
        val drawable = BitmapDrawable(resources, bmp)
        drawable.setFilterBitmap(false)
        drawable.setAntiAlias(false)
        image.setImageDrawable(drawable)
        label.removeCallbacks(hideLabel)
        label.animate().cancel()
        if (index == 0) {          // Das Startbild erklaert sich selbst
            label.alpha = 0f
            return
        }
        // Die Beschriftung sitzt links mittig (siehe Layout): dort liegen auf den Messbildern keine Messfelder
        label.text = "$index/${count - 1} · ${titles[index]}\n" + if (auto) "Automatik läuft" else "◀ ▶ wechseln"
        label.alpha = 1f
        label.postDelayed(hideLabel, 2500L)
    }

    /**
     * Automatik-Durchlauf (wie bei Samsungs Handy-Kalibrierung): OK auf dem Startbild zeigt die vier
     * Messbilder nacheinander fuer je AUTO_MS, das Handy misst mit und listet am Ende alle Aenderungen.
     * Jede Taste beendet die Automatik.
     */
    private var auto = false
    private val autoStep = object : Runnable {
        override fun run() {
            if (!auto) return
            if (index in 1..3) { show(index + 1); image.postDelayed(this, AUTO_MS) }
            else { auto = false; show(titles.size - 1) }     // Ende: Kontrollbild
        }
    }

    private fun startAuto() {
        auto = true
        show(1)
        image.postDelayed(autoStep, AUTO_MS)
    }

    private fun stopAuto() {
        auto = false
        image.removeCallbacks(autoStep)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val wasAuto = auto
        if (keyCode != KeyEvent.KEYCODE_BACK) stopAuto()
        return when (keyCode) {
            KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_NEXT, KeyEvent.KEYCODE_PAGE_DOWN,
            KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> { show(index + 1); true }
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_MEDIA_PREVIOUS, KeyEvent.KEYCODE_PAGE_UP,
            KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_MEDIA_REWIND -> { show(index - 1); true }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                if (index == 0 && !wasAuto) startAuto() else show(index); true
            }
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> { show(index); true }
            KeyEvent.KEYCODE_BACK -> { if (wasAuto) { stopAuto(); show(0); true } else super.onKeyDown(keyCode, event) }
            else -> super.onKeyDown(keyCode, event)
        }
    }

    override fun onPause() {
        super.onPause()
        stopAuto()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt("index", index)
    }

    companion object { const val AUTO_MS = 12_000L }
}
