import { useState } from "react";
import { Image, Keyboard, StyleSheet, TextInput, View } from "react-native";
import Check from "lucide-react-native/icons/check";
import Mic from "lucide-react-native/icons/mic";
import ReceiptText from "lucide-react-native/icons/receipt-text";
import Trash2 from "lucide-react-native/icons/trash";
import Type from "lucide-react-native/icons/type";
import type { PendingCapture } from "../../db/pending";
import { fontFamily } from "../../design/fonts";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { IconButton, Surface, Text } from "../../ui";
import { waitingLabel } from "./captureModel";

export type QueuedListProps = {
  captures: PendingCapture[];
  onRemove: (c: PendingCapture) => void;
  /** Persist an edited text/voice capture (called on blur). */
  onUpdateText: (id: string, text: string) => void;
};

const TILE = 40;

function SourceTile({ c }: { c: PendingCapture }) {
  const { c: col } = useTheme();
  if (c.source === "image" && c.imagePath) {
    return (
      <Image
        source={{ uri: c.imagePath }}
        style={[styles.tile, { backgroundColor: col.bg, borderColor: col.line }]}
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    );
  }
  const Icon = c.source === "voice" ? Mic : c.source === "image" ? ReceiptText : Type;
  return (
    <View style={[styles.tile, { backgroundColor: col.bg, borderColor: col.line }]}>
      <Icon size={20} color={col.textMuted} strokeWidth={1.75} />
    </View>
  );
}

function QueuedRow({
  c,
  divider,
  onRemove,
  onUpdateText,
}: {
  c: PendingCapture;
  divider: boolean;
  onRemove: (c: PendingCapture) => void;
  onUpdateText: (id: string, text: string) => void;
}) {
  const { c: col } = useTheme();
  const [val, setVal] = useState(c.rawText || "");
  const [focused, setFocused] = useState(false);
  const isImage = c.source === "image";

  const handleBlur = () => {
    setFocused(false);
    if (!val.trim()) {
      // An emptied capture is not saved; show the stored text again.
      setVal(c.rawText || "");
      return;
    }
    if (val.trim() !== c.rawText) onUpdateText(c.id, val);
  };

  return (
    <View
      style={[
        styles.row,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: col.line },
      ]}
    >
      <SourceTile c={c} />
      {isImage ? (
        <Text variant="body" style={styles.main} numberOfLines={1}>
          Receipt photo
        </Text>
      ) : (
        <TextInput
          value={val}
          onChangeText={setVal}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          multiline
          placeholder="Empty capture"
          placeholderTextColor={col.textMuted}
          selectionColor={col.text}
          accessibilityLabel={c.source === "voice" ? "Voice capture text" : "Capture text"}
          style={[
            styles.main,
            styles.input,
            { color: col.text, fontFamily: fontFamily["400"] },
          ]}
        />
      )}
      {focused ? (
        <IconButton icon={Check} label="Save changes" onPress={() => Keyboard.dismiss()} />
      ) : (
        <IconButton
          icon={Trash2}
          label={isImage ? "Delete receipt photo" : "Delete capture"}
          onPress={() => onRemove(c)}
        />
      )}
    </View>
  );
}

/**
 * Captures waiting for Review, oldest first. Text and voice captures are
 * editable in place (saved on blur); any capture can be deleted.
 */
export function QueuedList({ captures, onRemove, onUpdateText }: QueuedListProps) {
  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted" tabular accessibilityRole="header">
        {waitingLabel(captures.length)}
      </Text>
      <Surface padded={false} style={styles.card}>
        {captures.map((c, i) => (
          <QueuedRow
            key={c.id}
            c={c}
            divider={i > 0}
            onRemove={onRemove}
            onUpdateText={onUpdateText}
          />
        ))}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.space[2] },
  card: { paddingHorizontal: tokens.space[3] },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[3],
    paddingVertical: tokens.space[2],
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: tokens.radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  main: { flex: 1 },
  input: {
    fontSize: tokens.type.body.fontSize,
    lineHeight: tokens.type.body.lineHeight,
    paddingVertical: tokens.space[1],
    paddingHorizontal: 0,
    textAlignVertical: "center",
  },
});
