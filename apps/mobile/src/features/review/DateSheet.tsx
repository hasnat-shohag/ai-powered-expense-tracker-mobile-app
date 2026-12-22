import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { tokens } from "../../design/tokens";
import { Button, Chip, Sheet, Text } from "../../ui";
import { SheetField } from "../activity/SheetField";
import { dhakaParts, dhakaYmd, fromDhakaParts } from "./draftModel";

export type DateSheetProps = {
  open: boolean;
  /** Current spentAt (UTC ISO). */
  value: string;
  onPick: (iso: string) => void;
  onClose: () => void;
};

/** Date and time in Dhaka local time: Today / Yesterday shortcuts or typed. */
export function DateSheet({ open, value, onPick, onClose }: DateSheetProps) {
  const [ymd, setYmd] = useState("");
  const [hm, setHm] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = dhakaParts(value);
    setYmd(p.ymd);
    setHm(p.hm);
    setError(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = new Date();
  const today = dhakaYmd(now);
  const yesterday = dhakaYmd(now, 1);

  const apply = () => {
    const iso = fromDhakaParts(ymd, hm);
    if (!iso) {
      setError("Use a real date and time, YYYY-MM-DD and HH:mm");
      return;
    }
    onPick(iso);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Date">
      <View style={styles.chips}>
        <Chip
          label="Today"
          selected={ymd === today}
          onPress={() => {
            setYmd(today);
            setError(null);
          }}
        />
        <Chip
          label="Yesterday"
          selected={ymd === yesterday}
          onPress={() => {
            setYmd(yesterday);
            setError(null);
          }}
        />
      </View>
      <View style={styles.fields}>
        <SheetField
          label="Date"
          value={ymd}
          onChangeText={(t) => {
            setYmd(t);
            setError(null);
          }}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
        />
        <SheetField
          label="Time"
          value={hm}
          onChangeText={(t) => {
            setHm(t);
            setError(null);
          }}
          placeholder="HH:mm"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
        />
      </View>
      {error ? (
        <Text variant="caption" tone="negative" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted" style={styles.hint}>
        Dhaka time
      </Text>
      <Button label="Done" onPress={apply} fullWidth />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", gap: tokens.space[2], marginBottom: tokens.space[4] },
  fields: { flexDirection: "row", gap: tokens.space[3] },
  error: { marginTop: tokens.space[2] },
  hint: { marginTop: tokens.space[2], marginBottom: tokens.space[4] },
});
