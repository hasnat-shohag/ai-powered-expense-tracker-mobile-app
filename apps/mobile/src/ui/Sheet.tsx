import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetSpringConfigs,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from "@gorhom/bottom-sheet";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../design/theme";
import { tokens } from "../design/tokens";
import { Text } from "./Text";

export type SheetProps = {
  /** Controlled visibility. */
  open: boolean;
  /**
   * Called once when the user dismisses the sheet (swipe, backdrop tap, back
   * button). Not called when the parent closes it by setting `open=false`;
   * the parent already knows. Set `open=false` here.
   */
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Fixed snap points; omit to size the sheet to its content. */
  snapPoints?: (string | number)[];
  /** Wrap content in a BottomSheetScrollView (for long content; pass snapPoints). */
  scrollable?: boolean;
  /** Pinned footer (e.g. action buttons), kept above the keyboard and content. */
  footer?: ReactNode;
};

/**
 * Themed bottom sheet over @gorhom/bottom-sheet's BottomSheetModal. Requires
 * GestureHandlerRootView + BottomSheetModalProvider at the app root. Springs
 * use the Quiet Money motion token; the library honours reduce motion
 * (ReduceMotion.System) by default. Text inputs inside must be
 * BottomSheetTextInput so the sheet follows the keyboard.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  snapPoints,
  scrollable = false,
  footer,
}: SheetProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const ref = useRef<BottomSheetModal>(null);
  const animationConfigs = useBottomSheetSpringConfigs(tokens.motion.spring);
  const presented = useRef(false);
  const parentClosing = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [footerH, setFooterH] = useState(0);

  useEffect(() => {
    if (open) {
      parentClosing.current = false;
      presented.current = true;
      ref.current?.present();
    } else if (presented.current) {
      // Parent-driven close: dismiss without echoing onClose back.
      parentClosing.current = true;
      ref.current?.dismiss();
    }
  }, [open]);

  const handleDismiss = useCallback(() => {
    presented.current = false;
    if (parentClosing.current) {
      parentClosing.current = false;
      return;
    }
    onCloseRef.current();
  }, []);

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

  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props}>
        <View
          onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}
          style={[
            styles.footer,
            {
              backgroundColor: c.surface,
              borderTopColor: c.line,
              paddingBottom: insets.bottom + tokens.space[3],
            },
          ]}
        >
          {footer}
        </View>
      </BottomSheetFooter>
    ),
    [footer, c.surface, c.line, insets.bottom],
  );

  const body = (
    <>
      {title ? (
        <View style={styles.header}>
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
        </View>
      ) : null}
      {children}
    </>
  );
  const contentStyle = {
    paddingHorizontal: tokens.space.inset,
    paddingBottom: footer ? footerH + tokens.space[4] : insets.bottom + tokens.space[5],
  };

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={handleDismiss}
      snapPoints={snapPoints}
      enableDynamicSizing={!snapPoints}
      animationConfigs={animationConfigs}
      backdropComponent={renderBackdrop}
      footerComponent={footer ? renderFooter : undefined}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={{ backgroundColor: c.surface, borderRadius: tokens.radius.lg }}
      handleIndicatorStyle={{ backgroundColor: c.line, width: 36 }}
    >
      {scrollable ? (
        <BottomSheetScrollView
          contentContainerStyle={contentStyle}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView style={contentStyle}>{body}</BottomSheetView>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: tokens.space[1], paddingBottom: tokens.space[4] },
  footer: {
    paddingHorizontal: tokens.space.inset,
    paddingTop: tokens.space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
