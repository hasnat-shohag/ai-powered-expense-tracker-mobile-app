import { useCallback, useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MessageSquareText from "lucide-react-native/icons/message-square-text";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { useReloadToken } from "../../navigation/reload";
import { buildSmsDraft, refreshSmsInbox } from "../../sms/ingest";
import { smsBannerLabel } from "../../sms/smsModel";
import { pendingSmsCount } from "../../sms/store";
import { Surface, Text } from "../../ui";

/**
 * Home banner: "3 expenses from messages". Reads new messages whenever Home is
 * focused or the app returns to the foreground; tap opens them on Review.
 * Renders nothing when none are waiting.
 */
export function SmsBanner() {
  const { c } = useTheme();
  const nav = useNavigation();
  const reload = useReloadToken();
  const [n, setN] = useState(0);
  const [opening, setOpening] = useState(false);

  const refresh = useCallback(() => {
    refreshSmsInbox()
      .catch(() => 0)
      .then(() => pendingSmsCount())
      .then(setN)
      .catch(() => {});
  }, []);

  useFocusEffect(refresh);
  useEffect(refresh, [refresh, reload]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  if (n === 0) return null;

  const open = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const draft = await buildSmsDraft();
      if (draft.items.length > 0) nav.navigate("Review", { draft });
    } finally {
      setOpening(false);
    }
  };

  return (
    <Pressable
      onPress={() => void open()}
      accessibilityRole="button"
      accessibilityLabel={`${smsBannerLabel(n)}. Review`}
    >
      <Surface radius="lg" padded={tokens.space[4]} style={styles.row}>
        <View style={[styles.icon, { backgroundColor: c.accent }]}>
          <MessageSquareText size={18} color={c.onAccent} />
        </View>
        <View style={styles.flex}>
          <Text variant="body" weight="600">
            {smsBannerLabel(n)}
          </Text>
          <Text variant="caption" tone="muted">
            Tap to check them before they're saved
          </Text>
        </View>
        <Text variant="label" weight="600">
          Review
        </Text>
      </Surface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  flex: { flex: 1 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: tokens.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
