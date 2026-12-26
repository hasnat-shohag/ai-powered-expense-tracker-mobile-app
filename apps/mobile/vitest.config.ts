import { defineConfig } from "vitest/config";

/**
 * Vitest runs only the framework-free logic tests in this package — currency /
 * date formatting and amount parsing. Screen and DB code import React Native /
 * Expo native modules that don't load under Node, so those are covered by the
 * React Native Testing Library + Maestro suites on a device/CI (Phase 12/13),
 * not here. The include list is explicit so a future component test can't
 * silently join this Node run and fail on a native import.
 */
export default defineConfig({
  test: {
    include: [
      "src/format.test.ts",
      "src/lib/amount.test.ts",
      "src/db/searchSql.test.ts",
      "src/db/migrations.test.ts",
      "src/drain/partial.test.ts",
      "src/db/mappers.test.ts",
      "src/features/insights/insightsModel.test.ts",
      "src/features/home/homeModel.test.ts",
      "src/features/activity/groupByDay.test.ts",
      "src/features/activity/customRange.test.ts",
      "src/filters/period.test.ts",
      "src/filters/filters.test.ts",
      "src/design/tokens.test.ts",
      "src/design/categoryColor.test.ts",
      "src/features/review/draftModel.test.ts",
      "src/features/expense/expenseModel.test.ts",
      "src/features/capture/captureModel.test.ts",
      "src/features/profile/profileModel.test.ts",
      "src/features/admin/adminModel.test.ts",
      "src/features/ask/askModel.test.ts",
      "src/sms/smsModel.test.ts",
    ],
    environment: "node",
  },
});
