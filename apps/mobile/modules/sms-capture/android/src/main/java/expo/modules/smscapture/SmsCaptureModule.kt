package expo.modules.smscapture

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS bridge for SMS capture and the Android share sheet.
 *
 * - `drainQueue` returns what the receiver kept since the last call.
 * - `readInbox` reads recent inbox messages (first-run import and catch-up for
 *   broadcasts a battery saver dropped), filtered by [SmsGate] here so other
 *   messages never reach JS.
 * - `consumeInitialShare` and the `onShare` event deliver text or an image the
 *   user shared into the app.
 */
class SmsCaptureModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is not available")

  override fun definition() = ModuleDefinition {
    Name("SmsCapture")

    Events("onShare")

    /** False in a build made with SMS_CAPTURE=off (no SMS permissions declared). */
    Function("isSmsSupported") {
      declaresPermission(Manifest.permission.RECEIVE_SMS) && declaresPermission(Manifest.permission.READ_SMS)
    }

    Function("hasSmsPermission") {
      granted(Manifest.permission.RECEIVE_SMS) && granted(Manifest.permission.READ_SMS)
    }

    Function("drainQueue") {
      SmsQueue.drain(context)
    }

    Function("clearNotification") {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancel(SmsReceiver.NOTIFICATION_ID)
      Unit
    }

    AsyncFunction("readInbox") { sinceMs: Double, limit: Int ->
      if (!granted(Manifest.permission.READ_SMS)) return@AsyncFunction emptyList<Map<String, Any>>()
      val out = ArrayList<Map<String, Any>>()
      val cursor = context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?",
        arrayOf(sinceMs.toLong().toString()),
        "${Telephony.Sms.DATE} DESC",
      )
      cursor?.use {
        val addr = it.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val body = it.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val date = it.getColumnIndexOrThrow(Telephony.Sms.DATE)
        var scanned = 0
        while (it.moveToNext() && out.size < limit && scanned < limit * 20) {
          scanned++
          val text = it.getString(body) ?: continue
          if (!SmsGate.passes(text)) continue
          out.add(
            mapOf(
              "sender" to (it.getString(addr) ?: ""),
              "body" to text,
              "receivedAt" to it.getLong(date).toDouble(),
            ),
          )
        }
      }
      out
    }

    Function("consumeInitialShare") {
      val activity = appContext.currentActivity ?: return@Function null
      val payload = shareFrom(activity.intent)
      if (payload != null) activity.intent = Intent()
      payload
    }

    OnNewIntent { intent ->
      shareFrom(intent)?.let { sendEvent("onShare", it) }
    }
  }

  private fun granted(permission: String): Boolean =
    context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private fun declaresPermission(permission: String): Boolean = try {
    val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.packageManager.getPackageInfo(
        context.packageName,
        PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong()),
      )
    } else {
      @Suppress("DEPRECATION")
      context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
    }
    info.requestedPermissions?.contains(permission) == true
  } catch (e: Exception) {
    false
  }

  /** Text or a single image from an ACTION_SEND intent, or null. */
  private fun shareFrom(intent: Intent?): Map<String, Any>? {
    if (intent?.action != Intent.ACTION_SEND) return null
    val type = intent.type ?: return null
    if (type.startsWith("text/")) {
      val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()
      if (text.isNullOrEmpty()) return null
      return mapOf("kind" to "text", "text" to text)
    }
    if (type.startsWith("image/")) {
      val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(Intent.EXTRA_STREAM)
      }
      return uri?.let { mapOf("kind" to "image", "uri" to it.toString()) }
    }
    return null
  }
}
