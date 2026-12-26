package expo.modules.smscapture

/**
 * The phone-side filter. It runs inside the receiver before anything is stored,
 * so a message that fails it is dropped right there and never leaves the
 * receiver. The JS side (packages/shared/src/sms) reads what passes in detail.
 *
 * Keep these patterns in step with `looksFinancial` and the OTP pattern in
 * packages/shared/src/sms/index.ts.
 */
object SmsGate {
  private val banglaDigits = "০১২৩৪৫৬৭৮৯"

  private val amountNearCurrency = Regex(
    """(?:\b(?:Tk|BDT|USD|Taka)\.?|৳)\s*\d|\d[\d,]*(?:\.\d+)?\s*(?:Tk|BDT|Taka|টাকা)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val moneyWord = Regex(
    """\b(debited|credited|purchase[ds]?|payment|paid|sent|send\s+money|cash\s*(?:out|in|wd)|withdra\w*|received|transfer\w*|bill|txn|transaction|recharge|POS|thanks\s+for\s+using)\b|খরচ|পেমেন্ট|পরিশোধ|প্রেরণ|উত্তোলন|জমা|ক্রয়|লেনদেন""",
    RegexOption.IGNORE_CASE,
  )

  private val otp = Regex(
    """(?:\bOTP\b|one[-\s]?time\s+(?:pass(?:word|code)?|pin|code)|verification\s+code|security\s+code|passcode|ওটিপি|ভেরিফিকেশন\s+কোড)[^\n]{0,40}?\b\d{4,8}\b|\b\d{4,8}\b\s+is\s+(?:your|the)\s+(?:\w+\s+)?(?:OTP|verification\s+code|code)\b""",
    RegexOption.IGNORE_CASE,
  )

  private fun asciiDigits(text: String): String = buildString(text.length) {
    for (ch in text) {
      val i = banglaDigits.indexOf(ch)
      append(if (i >= 0) ('0' + i) else ch)
    }
  }

  /** True when the body looks like a money message and is not a one-time code. */
  fun passes(body: String): Boolean {
    val text = asciiDigits(body)
    if (otp.containsMatchIn(text)) return false
    return amountNearCurrency.containsMatchIn(text) && moneyWord.containsMatchIn(text)
  }
}
