import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { useTheme } from "../../design/theme";
import { tokens } from "../../design/tokens";
import { currentMonthKey, type MonthKey, type Period } from "../../filters/period";
import { Button, Chip, Sheet, Text } from "../../ui";
import { parseCustomRange, periodToYmdRange, samePeriod } from "./customRange";
import { SheetField } from "./SheetField";

export type PeriodSheetProps = {
  open: boolean;
  value: Period;
  onChange: (p: Period) => void;
  onClose: () => void;
  monthsWithData: MonthKey[];
};

const PRESETS: { label: string; period: Period }[] = [
  { label: "This month", period: { kind: "thisMonth" } },
  { label: "Last month", period: { kind: "lastMonth" } },
  { label: "Last 7 days", period: { kind: "last7" } },
  { label: "Last 30 days", period: { kind: "last30" } },
  { label: "Last 90 days", period: { kind: "last90" } },
  { label: "This year", period: { kind: "thisYear" } },
  { label: "All time", period: { kind: "all" } },
];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function OptionTile({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: selected ? c.accent : c.bg,
          borderColor: selected ? c.accent : c.line,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text variant="label" color={selected ? c.onAccent : c.text} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Period picker: preset grid, a strip of months that hold data, and a custom
 * date range. Picking anything calls onChange then onClose. Reused by
 * Activity, Insights and Ask.
 */
export function PeriodSheet({ open, value, onChange, onClose, monthsWithData }: PeriodSheetProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({});
  const thisYear = currentMonthKey().year;

  // Prefill the custom range from the current period each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    const r = periodToYmdRange(value);
    setFrom(r?.from ?? "");
    setTo(r?.to ?? "");
    setErrors({});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p: Period) => {
    onChange(p);
    onClose();
  };

  const applyCustom = () => {
    const r = parseCustomRange(from, to);
    if (!r.ok) {
      setErrors({ [r.field]: r.error });
      return;
    }
    setErrors({});
    pick(r.period);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Period">
      <View style={styles.section}>
        <View style={styles.grid}>
          {PRESETS.map((p) => (
            <OptionTile
              key={p.label}
              label={p.label}
              selected={samePeriod(value, p.period)}
              onPress={() => pick(p.period)}
            />
          ))}
        </View>
      </View>

      {monthsWithData.length > 0 ? (
        <View style={styles.section}>
          <Text variant="label" tone="muted">
            Months
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
            style={styles.stripScroll}
          >
            {monthsWithData.map((m) => {
              const period: Period = { kind: "month", year: m.year, month: m.month };
              const short = MONTH_SHORT[m.month - 1]!;
              const label = m.year === thisYear ? short : `${short} ${m.year}`;
              return (
                <Chip
                  key={`${m.year}-${m.month}`}
                  label={label}
                  selected={samePeriod(value, period)}
                  onPress={() => pick(period)}
                />
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text variant="label" tone="muted">
          Custom range
        </Text>
        <View style={styles.fields}>
          <SheetField
            label="From"
            value={from}
            onChangeText={(t) => {
              setFrom(t);
              if (errors.from) setErrors((e) => ({ ...e, from: undefined }));
            }}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            error={errors.from}
          />
          <SheetField
            label="To"
            value={to}
            onChangeText={(t) => {
              setTo(t);
              if (errors.to) setErrors((e) => ({ ...e, to: undefined }));
            }}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            error={errors.to}
          />
        </View>
        <Button label="Use this range" variant="secondary" onPress={applyCustom} fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space[3], paddingBottom: tokens.space[5] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  tile: {
    // Two columns: half the row minus half the gap.
    flexBasis: "48%",
    flexGrow: 1,
    minHeight: 48,
    paddingHorizontal: tokens.space[3],
    borderRadius: tokens.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
  },
  stripScroll: { marginHorizontal: -tokens.space.inset },
  strip: { gap: tokens.space[2], paddingHorizontal: tokens.space.inset },
  fields: { flexDirection: "row", gap: tokens.space[3] },
});
