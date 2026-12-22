import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetSpringConfigs,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Text } from "./Text";

export type SheetProps = {
  /** Controlled visibility. */
  open: boolean;
  /** Called after the sheet is dismissed (swipe, backdrop tap, or open=false). */
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Fixed snap points; omit to size the sheet to its content. */
  snapPoints?: (string | number)[];
  /** Wrap content in a BottomSheetScrollView (for long content). */
  scrollable?: boolean;
};

/**
 * Themed bottom sheet over @gorhom/bottom-sheet's BottomSheetModal. Requires
 * GestureHandlerRootView + BottomSheetModalProvider at the app root. Springs
 * use the Quiet Money motion token; the library honours reduce motion
 * (ReduceMotion.System) by default.
 */
export function Sheet({ open, onClose, title, children, snapPoints, scrollable = false }: SheetProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const ref = useRef<BottomSheetModal>(null);
  const animationConfigs = useBottomSheetSpringConfigs(tokens.motion.spring);

  useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        opacity={0.5}
      />
    ),
    [],
  );

  const body = (
    <>
      {title ? (
        <View style={styles.header}>
          <Text variant="heading">{title}</Text>
        </View>
      ) : null}
      {children}
    </>
  );
  const contentStyle = {
    paddingHorizontal: tokens.space.inset,
    paddingBottom: insets.bottom + tokens.space[5],
  };

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={onClose}
      snapPoints={snapPoints}
      enableDynamicSizing={!snapPoints}
      animationConfigs={animationConfigs}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: c.surface, borderRadius: tokens.radius.lg }}
      handleIndicatorStyle={{ backgroundColor: c.line, width: 36 }}
    >
      {scrollable ? (
        <BottomSheetScrollView contentContainerStyle={contentStyle}>{body}</BottomSheetScrollView>
      ) : (
        <BottomSheetView style={contentStyle}>{body}</BottomSheetView>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: tokens.space[1], paddingBottom: tokens.space[4] },
});
