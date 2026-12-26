package expo.modules.smscapture

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Messages the receiver kept, waiting for the app to read them. Stored in the
 * app's private SharedPreferences, capped, and emptied when JS drains it.
 * Only messages that passed [SmsGate] are ever written here.
 */
object SmsQueue {
  private const val PREFS = "expo.modules.smscapture"
  private const val KEY = "queue"
  private const val MAX = 300

  data class Item(val sender: String, val body: String, val receivedAt: Long)

  @Synchronized
  fun add(context: Context, item: Item) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val arr = JSONArray(prefs.getString(KEY, "[]"))
    arr.put(
      JSONObject()
        .put("sender", item.sender)
        .put("body", item.body)
        .put("receivedAt", item.receivedAt),
    )
    // Keep the newest MAX entries.
    val trimmed = JSONArray()
    val start = maxOf(0, arr.length() - MAX)
    for (i in start until arr.length()) trimmed.put(arr.get(i))
    prefs.edit().putString(KEY, trimmed.toString()).apply()
  }

  /** Returns every queued message and empties the queue. */
  @Synchronized
  fun drain(context: Context): List<Map<String, Any>> {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val arr = JSONArray(prefs.getString(KEY, "[]"))
    prefs.edit().putString(KEY, "[]").commit()
    val out = ArrayList<Map<String, Any>>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      out.add(
        mapOf(
          "sender" to o.optString("sender"),
          "body" to o.optString("body"),
          "receivedAt" to o.optLong("receivedAt").toDouble(),
        ),
      )
    }
    return out
  }

  @Synchronized
  fun size(context: Context): Int {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    return JSONArray(prefs.getString(KEY, "[]")).length()
  }
}
