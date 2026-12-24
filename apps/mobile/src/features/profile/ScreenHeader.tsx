import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tokens } from "../../design/tokens";
import { IconButton, Text } from "../../ui";

/** Back chevron + screen title, for stack screens pushed from Profile. */
export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { paddingTop: insets.top + tokens.space[2] }]}>
      <IconButton icon={ChevronLeft} label="Back" size={24} onPress={onBack} />
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space[1],
    paddingLeft: tokens.space[2],
    paddingRight: tokens.space.inset,
    paddingBottom: tokens.space[3],
  },
});
