import Inbox from "lucide-react-native/icons/inbox";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import Trash2 from "lucide-react-native/icons/trash";
import Utensils from "lucide-react-native/icons/utensils";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { categoryColor } from "../../design/categoryColor";
import { useTheme, type ThemeOverride } from "../../design/theme";
import { tokens } from "../../design/tokens";
import {
  Amount,
  Button,
  Chip,
  EmptyState,
  IconButton,
  ListRow,
  SegmentedControl,
  Sheet,
  Skeleton,
  Surface,
  Text,
} from "../../ui";

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
] as const;

const PERIODS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;
type PeriodKey = (typeof PERIODS)[number]["value"];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted">
        {title}
      </Text>
      {children}
    </View>
  );
}

/**
 * Dev-only visual QA screen: every UI primitive, with a theme switch so both
 * modes can be checked. Renders nothing in release builds.
 */
export function Gallery() {
  const { c, mode, override, setOverride } = useTheme();
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [food, setFood] = useState(true);
  const [transport, setTransport] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(24850);

  if (!__DEV__) return null;

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + tokens.space[4], paddingBottom: insets.bottom + tokens.space[10] },
        ]}
      >
        <Text variant="title">Primitives</Text>
        <Text variant="caption" tone="muted">
          {`Mode: ${mode}`}
        </Text>

        <Section title="Theme">
          <SegmentedControl<ThemeOverride>
            options={THEME_OPTIONS}
            value={override}
            onChange={setOverride}
            accessibilityLabel="Theme"
          />
        </Section>

        <Section title="Text">
          <Text variant="display">Display</Text>
          <Text variant="title">Title</Text>
          <Text variant="heading">Heading</Text>
          <Text variant="body">Body text for short, calm copy.</Text>
          <Text variant="label">Label</Text>
          <Text variant="caption" tone="muted">
            Caption, muted
          </Text>
          <View style={styles.row}>
            <Text tone="positive">Positive</Text>
            <Text tone="negative">Negative</Text>
            <Text tone="accent">Accent</Text>
          </View>
        </Section>

        <Section title="Amount">
          <Amount value={total} variant="display" countUp />
          <Amount value={1234.5} />
          <Amount value={40} currency="USD" variant="body" tone="muted" />
          <Button label="Change total" variant="secondary" onPress={() => setTotal((t) => t + 1375.25)} />
        </Section>

        <Section title="Surface">
          <Surface>
            <Text variant="heading">Surface</Text>
            <Text tone="muted">Card with a hairline border.</Text>
          </Surface>
          <Surface raised radius="lg">
            <Text variant="heading">Raised</Text>
            <Text tone="muted">Popover level, shadow in light mode.</Text>
          </Surface>
        </Section>

        <Section title="Button">
          <Button label="Save expense" onPress={() => {}} fullWidth />
          <Button label="Secondary" variant="secondary" icon={SlidersHorizontal} onPress={() => {}} />
          <Button label="Ghost" variant="ghost" onPress={() => {}} />
          <Button label="Delete" variant="danger" icon={Trash2} onPress={() => {}} />
          <Button
            label="Loading"
            loading={loading}
            onPress={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1500);
            }}
          />
          <Button label="Disabled" disabled onPress={() => {}} />
        </Section>

        <Section title="IconButton">
          <View style={styles.row}>
            <IconButton icon={Search} label="Search" onPress={() => {}} />
            <IconButton icon={SlidersHorizontal} label="Filters" variant="filled" onPress={() => {}} />
            <IconButton icon={Plus} label="Add expense" variant="accent" size={24} onPress={() => {}} />
            <IconButton icon={Trash2} label="Delete" disabled onPress={() => {}} />
          </View>
        </Section>

        <Section title="Chip">
          <View style={styles.wrap}>
            <Chip label="This month" selected onPress={() => {}} />
            <Chip
              label="Food"
              dot={categoryColor("food", mode).fg}
              count={12}
              selected={food}
              onPress={() => setFood((v) => !v)}
            />
            <Chip
              label="Transport"
              dot={categoryColor("transport", mode).fg}
              count={4}
              selected={transport}
              onPress={() => setTransport((v) => !v)}
            />
            <Chip label="Filters" icon={SlidersHorizontal} onPress={() => {}} />
          </View>
        </Section>

        <Section title="SegmentedControl">
          <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} accessibilityLabel="Period" />
        </Section>

        <Section title="ListRow">
          <Surface padded={false} style={styles.listCard}>
            <ListRow
              title="Lunch"
              subtitle="Food · Cash"
              leading={<Utensils size={20} color={c.textMuted} strokeWidth={1.75} />}
              trailing={<Amount value={320} variant="body" />}
              onPress={() => {}}
              divider
            />
            <ListRow title="No subtitle" subtitle={undefined} value="Today" divider />
            <ListRow title="Theme" value={override} onPress={() => {}} divider />
            <ListRow title="Sign out" destructive onPress={() => {}} chevron={false} />
          </Surface>
        </Section>

        <Section title="EmptyState">
          <EmptyState
            icon={Inbox}
            title="No spending in this range"
            body="Try a wider period or clear a filter."
            action={{ label: "Clear filters", onPress: () => {} }}
          />
        </Section>

        <Section title="Skeleton">
          <Skeleton width="60%" height={24} />
          <Skeleton height={16} />
          <Skeleton width={120} height={48} radius="md" />
        </Section>

        <Section title="Sheet">
          <Button label="Open sheet" variant="secondary" onPress={() => setSheetOpen(true)} />
        </Section>
      </ScrollView>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Edit expense">
        <View style={styles.sheetBody}>
          <Text tone="muted">Sheets size to their content.</Text>
          <Button label="Done" fullWidth onPress={() => setSheetOpen(false)} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: tokens.space.inset, gap: tokens.space[6] },
  section: { gap: tokens.space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: tokens.space[3] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: tokens.space[2] },
  listCard: { paddingHorizontal: tokens.space[4] },
  sheetBody: { gap: tokens.space[4] },
});
