package de.blaintino.viewer3d

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.IntentCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import kotlin.concurrent.thread

private const val DOMAIN = WebViewAssetLoader.DEFAULT_DOMAIN
private const val START = "https://$DOMAIN/assets/web/index.html"
private const val MAX_BYTES = 200L * 1024 * 1024

class MainActivity : ComponentActivity() {
    private lateinit var rahmen: FrameLayout
    private var web: WebView? = null
    private var seiteBereit = false
    private var meldung: String? = null

    /** Die angezeigte Datei; wird auch vom Lade-Thread der WebView gelesen. */
    @Volatile private var datei: Uri? = null
    @Volatile private var nummer = 0

    /** Wurde die Datei von einer anderen App übergeben? Dann bietet die Seite „Speichern“ an. */
    private var vonAussen = false

    private val speicherziel = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { ziel ->
        val quelle = datei
        if (ziel != null && quelle != null) speichereNach(quelle, ziel)
    }

    private val auswahl = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            vonAussen = false
            oeffne(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        rahmen = FrameLayout(this).apply { setBackgroundColor(Color.rgb(0x15, 0x18, 0x1c)) }
        ViewCompat.setOnApplyWindowInsetsListener(rahmen) { view, insets ->
            val r = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(r.left, r.top, r.right, r.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(rahmen)
        val gemerkt = savedInstanceState?.getString("datei")?.let(Uri::parse)
        datei = gemerkt ?: ausIntent(intent)
        vonAussen = if (gemerkt != null) savedInstanceState?.getBoolean("vonAussen") == true else datei != null
        starteWebView()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        ausIntent(intent)?.let {
            vonAussen = true
            oeffne(it)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        datei?.let { outState.putString("datei", it.toString()) }
        outState.putBoolean("vonAussen", vonAussen)
    }

    override fun onDestroy() {
        web?.destroy()
        super.onDestroy()
    }

    /** Nur content-URIs: so liest die App nur, was ihr ausdrücklich übergeben wurde. */
    private fun ausIntent(intent: Intent?): Uri? = when (intent?.action) {
        Intent.ACTION_VIEW -> intent.data
        Intent.ACTION_SEND -> IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
        else -> null
    }?.takeIf { it.scheme == "content" }

    private fun oeffne(uri: Uri) {
        datei = uri
        nummer++
        zeige()
    }

    private fun zeige() {
        val view = web ?: return
        if (!seiteBereit) return
        meldung?.let {
            view.evaluateJavascript("window.zeigeFehler(${JSONObject.quote(it)})", null)
            meldung = null
            return
        }
        val uri = datei ?: return
        var name = uri.lastPathSegment ?: "Datei"
        var groesse = -1L
        runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
                if (it.moveToFirst()) {
                    if (!it.isNull(0)) name = it.getString(0)
                    if (!it.isNull(1)) groesse = it.getLong(1)
                }
            }
        }
        if (groesse > MAX_BYTES) {
            view.evaluateJavascript("window.zeigeFehler(${JSONObject.quote("$name ist größer als 200 MB und für die App zu groß.")})", null)
            return
        }
        val auftrag = JSONObject().put("name", name).put("nummer", nummer).put("speicherbar", vonAussen)
        view.evaluateJavascript("window.oeffne($auftrag)", null)
    }

    private fun anzeigename(uri: Uri): String? = runCatching {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }
    }.getOrNull()

    /** Kopiert erst in den Cache: So bleibt die Quelle heil, falls Quelle und Ziel dieselbe Datei sind. */
    private fun speichereNach(quelle: Uri, ziel: Uri) {
        thread {
            val zwischen = File(cacheDir, "speichern.tmp")
            val ok = runCatching {
                contentResolver.openInputStream(quelle)!!.use { ein -> zwischen.outputStream().use { ein.copyTo(it) } }
                contentResolver.openOutputStream(ziel, "wt")!!.use { aus -> zwischen.inputStream().use { it.copyTo(aus) } }
            }.isSuccess
            zwischen.delete()
            runOnUiThread {
                Toast.makeText(applicationContext, if (ok) "Gespeichert" else "Speichern fehlgeschlagen", Toast.LENGTH_SHORT).show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun starteWebView() {
        val lader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/datei/", WebViewAssetLoader.PathHandler { ladeDatei() })
            .build()

        val view = WebView(this)
        view.setBackgroundColor(Color.TRANSPARENT)
        view.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
            textZoom = 100
        }
        view.addJavascriptInterface(Bruecke(), "Android")
        view.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                lader.shouldInterceptRequest(request.url)

            // Die Seite wird nie verlassen
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            // Reicht der Speicher nicht, stirbt nur der Zeichenprozess: neu starten und melden
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rahmen.removeView(view)
                view.destroy()
                web = null
                datei = null
                meldung = "Die Datei ist zu groß für dieses Gerät."
                starteWebView()
                return true
            }
        }
        seiteBereit = false
        web = view
        rahmen.addView(view)
        view.loadUrl(START)
    }

    private fun ladeDatei(): WebResourceResponse {
        val strom = runCatching { datei?.let { contentResolver.openInputStream(it) } }.getOrNull()
        return if (strom != null) {
            WebResourceResponse("application/octet-stream", null, strom)
        } else {
            WebResourceResponse("text/plain", "utf-8", 404, "Nicht gefunden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }

    /** Aufrufe aus der Webseite (laufen nicht auf dem Haupt-Thread). */
    private inner class Bruecke {
        @JavascriptInterface
        fun bereit() = runOnUiThread {
            seiteBereit = true
            zeige()
        }

        @JavascriptInterface
        fun waehleDatei() = runOnUiThread { auswahl.launch(arrayOf("*/*")) }

        @JavascriptInterface
        fun speichere() = runOnUiThread {
            datei?.let { speicherziel.launch(anzeigename(it) ?: "Modell.3mf") }
        }

        @JavascriptInterface
        fun kopiere(text: String) = runOnUiThread {
            getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Messung", text))
        }

        /** Gibt den Bericht an eine andere App weiter, z. B. an die Claude-App. */
        @JavascriptInterface
        fun teile(text: String) = runOnUiThread {
            val senden = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
            startActivity(Intent.createChooser(senden, null))
        }
    }
}
