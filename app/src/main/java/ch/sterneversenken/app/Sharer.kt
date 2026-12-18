package ch.sterneversenken.app

import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Spiel weitergeben – über den normalen Android-Teilen-Dialog:
 * - [shareText]: Nachricht mit Download-Link (WhatsApp, SMS, Mail …),
 * - [shareApk]: die installierte App selbst als APK-Datei, z. B. per Quick Share oder Bluetooth –
 *   so klappt es auch ganz ohne Internet.
 *
 * Fehler gehen als Ereignis "share-error" an die Seite (siehe web/js/share.js).
 */
class Sharer(
    private val activity: MainActivity,
    private val emit: (String, JSONObject) -> Unit,
) {
    private val io = Executors.newSingleThreadExecutor()

    /** Ist die App eine einzelne APK-Datei? (Bei aufgeteilten Installationen fehlt sonst ein Teil.) */
    fun canShareApk(): Boolean = activity.applicationInfo.splitSourceDirs.isNullOrEmpty()

    /** Muss im UI-Thread aufgerufen werden. */
    fun shareText(subject: String, text: String) {
        val intent = Intent(Intent.ACTION_SEND)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, subject)
            .putExtra(Intent.EXTRA_TEXT, text)
        start(Intent.createChooser(intent, "Sterne versenken teilen"))
    }

    /** Kopiert die installierte APK in den Cache und bietet sie zum Senden an. */
    fun shareApk(text: String) {
        io.execute {
            try {
                if (!canShareApk()) throw IllegalStateException("App besteht aus mehreren Dateien")
                val dir = File(activity.cacheDir, "share").apply { mkdirs() }
                val file = File(dir, "sterneversenken.apk")
                File(activity.applicationInfo.sourceDir).copyTo(file, overwrite = true)
                val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.files", file)
                val intent = Intent(Intent.ACTION_SEND)
                    .setType(APK_TYPE)
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .putExtra(Intent.EXTRA_TEXT, text)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                // ClipData sorgt dafür, dass die Leseberechtigung an die gewählte App weitergereicht wird.
                intent.clipData = ClipData.newRawUri("sterneversenken.apk", uri)
                val chooser = Intent.createChooser(intent, "App senden")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                activity.runOnUiThread { start(chooser) }
            } catch (e: Exception) {
                fail("Die App-Datei konnte nicht vorbereitet werden. Schick stattdessen den Link.")
            }
        }
    }

    private fun start(chooser: Intent) {
        try {
            activity.startActivity(chooser)
        } catch (e: Exception) {
            fail("Teilen ist auf diesem Gerät nicht möglich.")
        }
    }

    private fun fail(message: String) = emit("share-error", JSONObject().put("message", message))

    companion object {
        private const val APK_TYPE = "application/vnd.android.package-archive"
    }
}
