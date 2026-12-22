import { StyleSheet, View, type ViewProps, type ViewStyle } from "react-native";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";

export type SurfaceProps = ViewProps & {
  /** Popover / tab-bar level. Light mode adds a soft shadow. */
  raised?: boolean;
  /** Inner padding: `true` = 16, a number = that many points. Default true. */
  padded?: boolean | number;
  radius?: keyof typeof tokens.radius;
  /** Hairline border in `line`. Default true. */
  bordered?: boolean;
};

/** Card container: surface fill, hairline border, rounded corners. */
export function Surface({
  raised = false,
  padded = true,
  radius = "md",
  bordered = true,
  style,
  ...rest
}: SurfaceProps) {
  const { c, mode } = useTheme();
  const pad = padded === true ? tokens.space[4] : padded === false ? 0 : padded;
  const base: ViewStyle = {
    backgroundColor: raised ? c.surfaceRaised : c.surface,
    borderRadius: tokens.radius[radius],
    padding: pad,
    borderWidth: bordered ? StyleSheet.hairlineWidth : 0,
    borderColor: c.line,
  };
  const shadow: ViewStyle | null =
    raised && mode === "light"
      ? {
          shadowColor: c.text,
          shadowOpacity: 0.08,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 4,
        }
      : null;
  return <View {...rest} style={[base, shadow, style]} />;
}
