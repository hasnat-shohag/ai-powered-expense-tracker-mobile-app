import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { useTheme } from "../../design/theme";
import { Text } from "../../ui";
import { initials } from "./profileModel";

/** Round avatar: the Clerk image, else (or on load failure) an initials circle. */
export function Avatar({
  uri,
  name,
  email,
  size = 56,
}: {
  uri?: string | null;
  name?: string | null;
  email?: string | null;
  size?: number;
}) {
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: size / 2 };

  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        style={[box, { backgroundColor: c.surfaceRaised }]}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View
      style={[box, styles.fallback, { backgroundColor: c.surfaceRaised, borderColor: c.line }]}
      importantForAccessibility="no-hide-descendants"
    >
      <Text variant={size >= 56 ? "title" : "heading"} tone="muted">
        {initials(name, email)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
});
