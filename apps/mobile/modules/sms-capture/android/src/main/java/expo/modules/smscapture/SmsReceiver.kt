package expo.modules.smscapture

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony

/**
 * Receives every incoming SMS while the app is closed or open (SMS_RECEIVED is
 * exempt from Android's implicit-broadcast limits). Joins multipart messages,
 * keeps only those that pass [SmsGate], queues them for the app, and posts one
 * quiet notification so the user has a reason to open the app and review.
 * Everything else is dropped here and never stored.
 */
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = try {
      Telephony.Sms.Intents.getMessagesFromIntent(intent)
    } catch (e: Exception) {
      null
    } ?: return

    // One SMS can arrive as several parts from the same sender.
    val bySender = LinkedHashMap<String, Pair<StringBuilder, Long>>()
    for (p in parts) {
      if (p == null) continue
      val sender = p.displayOriginatingAddress ?: p.originatingAddress ?: continue
      val entry = bySender.getOrPut(sender) { Pair(StringBuilder(), p.timestampMillis) }
      entry.first.append(p.displayMessageBody ?: p.messageBody ?: "")
    }

    var kept: String? = null
    for ((sender, entry) in bySender) {
      val body = entry.first.toString()
      if (!SmsGate.passes(body)) continue
      SmsQueue.add(context, SmsQueue.Item(sender, body, entry.second))
      kept = sender
    }
    kept?.let { notify(context, it) }
  }

  private fun notify(context: Context, sender: String) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (!manager.areNotificationsEnabled()) return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Expenses from messages",
        NotificationManager.IMPORTANCE_DEFAULT,
      )
      channel.description = "A bank or wallet message is waiting for you to review"
      manager.createNotificationChannel(channel)
    }

    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(EXTRA_FROM_NOTIFICATION, true)
    }
    val pending = launch?.let {
      PendingIntent.getActivity(
        context,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    val waiting = SmsQueue.size(context)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context)
    }
    builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(if (waiting > 1) "$waiting expenses to review" else "New expense from $sender")
      .setContentText("Tap to check it before it's saved")
      .setAutoCancel(true)
    pending?.let { builder.setContentIntent(it) }
    manager.notify(NOTIFICATION_ID, builder.build())
  }

  companion object {
    const val CHANNEL_ID = "sms_expenses"
    const val NOTIFICATION_ID = 7301
    const val EXTRA_FROM_NOTIFICATION = "expo.modules.smscapture.FROM_NOTIFICATION"
  }
}
