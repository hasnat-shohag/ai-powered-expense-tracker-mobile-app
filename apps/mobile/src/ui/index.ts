/**
 * Quiet Money UI primitives. Every primitive reads color from useTheme().
 * Legacy `controls.tsx` / `icons.tsx` stay in this folder until Task 4.6 but
 * are intentionally not exported here.
 */
export { Text, toneColor, type TextProps, type TextTone, type TextVariant, type TextWeight } from "./Text";
export { Amount, type AmountProps } from "./Amount";
export { Surface, type SurfaceProps } from "./Surface";
export { Button, type ButtonProps, type ButtonVariant } from "./Button";
export { IconButton, type IconButtonProps, type IconButtonVariant } from "./IconButton";
export { Chip, type ChipProps } from "./Chip";
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentOption,
} from "./SegmentedControl";
export { Sheet, type SheetProps } from "./Sheet";
export { ListRow, hasText, type ListRowProps } from "./ListRow";
export { EmptyState, type EmptyStateProps } from "./EmptyState";
export { Skeleton, type SkeletonProps } from "./Skeleton";
export { Toast, type ToastProps } from "./Toast";
