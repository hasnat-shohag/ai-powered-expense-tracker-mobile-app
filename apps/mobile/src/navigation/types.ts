import type { NavigatorScreenParams } from "@react-navigation/native";
import type { Draft } from "../drain";
import type { FilterState } from "../filters/filters";
import type { Period } from "../filters/period";

export type TabParams = {
  Home: undefined;
  Activity: { filters?: Partial<FilterState> } | undefined;
  Ask: { period?: Period } | undefined;
  Profile: undefined;
};

export type RootParams = {
  Tabs: NavigatorScreenParams<TabParams>;
  Capture: undefined;
  Review: { draft: Draft };
  Expense: { id: string };
  Insights: { filters?: Partial<FilterState> };
  Account: undefined;
  Subscription: undefined;
  SmsSetup: undefined;
  Admin: undefined;
  AdminModels: undefined;
  AdminKeys: undefined;
  AdminUsers: undefined;
  AdminApp: undefined;
  AdminSystem: undefined;
  /** Registered only in __DEV__. */
  DevGallery: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootParams {}
  }
}
