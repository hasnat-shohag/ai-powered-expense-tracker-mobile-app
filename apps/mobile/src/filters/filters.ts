/**
 * Pure, framework-free filter state shared by Activity, Insights and Ask.
 * Must not import expo-* or react-native.
 */
import type { Source } from "@expense/shared";
import type { Period } from "./period";

export type SortKey = "newest" | "oldest" | "highest" | "lowest";

export interface FilterState {
  period: Period;
  /** Empty = all categories. */
  categories: string[];
  /** Empty = all. The literal "unknown" matches NULL. */
  paymentMethods: string[];
  sources: Source[];
  minAmount?: number;
  maxAmount?: number;
  search: string;
  sort: SortKey;
}

export const DEFAULT_FILTERS: FilterState = {
  period: { kind: "thisMonth" },
  categories: [],
  paymentMethods: [],
  sources: [],
  search: "",
  sort: "newest",
};

/** Number of narrowing filters in effect; excludes period and sort. */
export function activeFilterCount(f: FilterState): number {
  let n = 0;
  if (f.categories.length > 0) n++;
  if (f.paymentMethods.length > 0) n++;
  if (f.sources.length > 0) n++;
  if (f.minAmount !== undefined) n++;
  if (f.maxAmount !== undefined) n++;
  if (f.search.trim() !== "") n++;
  return n;
}
