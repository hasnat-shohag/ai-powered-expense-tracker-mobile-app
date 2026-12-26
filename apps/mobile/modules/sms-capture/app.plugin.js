/**
 * Config plugin for the local sms-capture module.
 *
 * Always: adds share intent filters (text and images) to the main activity, so
 * the user can share a message or a receipt photo into the app with no special
 * permission.
 *
 * Unless the build runs with SMS_CAPTURE=off: declares RECEIVE_SMS, READ_SMS and
 * POST_NOTIFICATIONS and registers the SMS receiver. The off switch produces a
 * build Google Play can review without the SMS permissions declaration.
 */
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const RECEIVER = "expo.modules.smscapture.SmsReceiver";
const SMS_PERMISSIONS = [
  "android.permission.RECEIVE_SMS",
  "android.permission.READ_SMS",
  "android.permission.POST_NOTIFICATIONS",
];

function addShareFilters(activity) {
  activity["intent-filter"] = activity["intent-filter"] || [];
  const filters = activity["intent-filter"];
  for (const mimeType of ["text/plain", "image/*"]) {
    const exists = filters.some(
      (f) =>
        (f.action || []).some((a) => a.$["android:name"] === "android.intent.action.SEND") &&
        (f.data || []).some((d) => d.$["android:mimeType"] === mimeType),
    );
    if (exists) continue;
    filters.push({
      action: [{ $: { "android:name": "android.intent.action.SEND" } }],
      category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
      data: [{ $: { "android:mimeType": mimeType } }],
    });
  }
}

function addReceiver(app) {
  app.receiver = (app.receiver || []).filter((r) => r.$["android:name"] !== RECEIVER);
  app.receiver.push({
    $: {
      "android:name": RECEIVER,
      "android:exported": "true",
      "android:permission": "android.permission.BROADCAST_SMS",
    },
    "intent-filter": [
      {
        $: { "android:priority": "999" },
        action: [{ $: { "android:name": "android.provider.Telephony.SMS_RECEIVED" } }],
      },
    ],
  });
}

module.exports = function withSmsCapture(config, props = {}) {
  const enabled = props.sms !== false && process.env.SMS_CAPTURE !== "off";
  if (enabled) {
    config = AndroidConfig.Permissions.withPermissions(config, SMS_PERMISSIONS);
  }
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    addShareFilters(AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults));
    if (enabled) addReceiver(app);
    return cfg;
  });
};
