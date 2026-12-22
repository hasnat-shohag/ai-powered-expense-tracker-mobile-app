# Premium Redesign, Admin, Filters & Ask-Your-Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Expense Tracker mobile app into a premium, dark/light, fast-feeling product with a simpler expense schema, rich period/category filtering, an in-app admin area (models, API keys, app settings), and an "Ask" chat that analyzes the user's own data over a chosen time range.

**Architecture:** Six phases, each shippable on its own. Phase 1 simplifies the shared expense schema (merchant + description become one optional `note`) across Postgres, SQLite, sync, and the LLM prompt. Phase 2 adds a pure, tested filter engine that Activity, Insights and Ask all share. Phase 3 replaces the old "Calm Ledger" theme and hand-rolled router with a new token system, primitives and React Navigation tabs. Phase 4 rebuilds every screen on top of it. Phase 5 moves LLM config out of env into an admin-managed, encrypted settings store with in-app admin screens. Phase 6 adds `/api/chat`, where the LLM can only call fixed, owner-scoped query tools.

**Tech Stack:** Expo SDK 52 / React Native 0.76 / TypeScript, pnpm + Turborepo, Clerk, Vercel functions, Drizzle + Neon Postgres, expo-sqlite, Zod, Vitest. New mobile deps: `@react-navigation/native@^7`, `@react-navigation/bottom-tabs@^7`, `@react-navigation/native-stack@^7`, `react-native-screens@~4.4`, `react-native-reanimated@~3.16`, `react-native-gesture-handler@~2.20`, `@gorhom/bottom-sheet@^5`, `expo-haptics@~14.0`, `@expo-google-fonts/inter`, `lucide-react-native`. Install all with `npx expo install` so versions match SDK 52.

**Spec:** This document's "Product Decisions" and "Design Direction" sections (decisions confirmed by the user on 2026-12-22). `PRODUCT.md` stays the product brief; update its "Expense fields" and "Auth" bullets in Task 1.4.

---

## Product Decisions (confirmed)

1. **Admin lives in the app**, under Profile → Admin, visible only when `/api/me` says `isAdmin: true` (driven by existing `ADMIN_CLERK_USER_IDS`). No separate web app.
2. **Expense fields:** `amount`, `currency` (default BDT), `category`, `note` (optional, replaces `merchant` + `description`), `paymentMethod` (optional, never rendered when null), `spentAt`, `source`. `rawInput` and `receiptKey` stay but are never shown as fields.
3. **Ask chat** runs on the server. The LLM gets the user's question, the chosen date range and a fixed set of tools. Every tool is an owner-scoped Drizzle query clamped to that range. The model never writes SQL.
4. **Nothing from the old design system is kept.** `src/theme/*`, `src/ui/*`, and the Home components get deleted and replaced.

## Design Direction — "Quiet Money"

Researched with the ui-ux-pro-max skill. Its fintech result picked dark surfaces, trust blue and a profit-green accent, and an Inter single-family type system for "fintech / high-end productivity". It also suggested a handwritten font and glassmorphism; those are rejected as off-brand for a calm personal-finance tool. What it looks like:

- **Feel:** Editorial fintech. Big confident numbers, lots of air, hairline dividers, one accent. Think bento-grid cards and floating pill tab bars (the patterns trending on uiarc.dev-style galleries), without the usual AI-generated look: no purple→blue gradients, no glass everywhere, no emoji icons, no centered-everything hero cards, no "✨ AI" badges.
- **Modes:** Dark first, light equally finished. Follows the system setting, with a manual override in Profile.
- **Color tokens** (in `src/design/tokens.ts`):

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg` | `#0A0A0B` | `#F6F6F3` | screen |
| `surface` | `#141416` | `#FFFFFF` | cards, sheets |
| `surfaceRaised` | `#1C1C1F` | `#FFFFFF` | tab bar, popovers (light uses shadow) |
| `line` | `#26262A` | `#E7E6E1` | hairlines |
| `text` | `#F4F4F2` | `#111111` | primary text |
| `textMuted` | `#8E8E93` | `#6B6B66` | secondary (≥4.5:1 on its bg) |
| `accent` | `#C8F169` | `#C8F169` | primary action fill, selected chip, chart highlight |
| `onAccent` | `#0A0A0B` | `#0A0A0B` | text/icons on accent |
| `positive` | `#5BD69A` | `#1F8A55` | under-budget / down vs last period |
| `negative` | `#FF7A6B` | `#C4372A` | over / up vs last period, destructive |

- **Category palette:** 8 muted hues that are readable on both modes (`slate, sand, sage, sky, plum, rose, ochre, teal`). Each category key is hashed with a stable hash to one hue, so a new LLM category always gets a color. Canonical categories set in admin (Task 5.2) are listed first in the hash map so they stay put.
- **Type:** Inter (400/500/600/700) for Latin, with `NotoSansBengali` as the fallback family for Bangla. All amounts use `fontVariant: ["tabular-nums"]`. Ramp: `display 44/48 -1.5`, `title 24/30 -0.5`, `heading 17/22 600`, `body 15/22`, `label 13/16 500`, `caption 12/16`. Nothing smaller than 12.
- **Shape & space:** 4pt grid, radii `sm 10 / md 16 / lg 24 / pill 999`. Screen inset 20.
- **Motion:** Reanimated springs (`damping 18, stiffness 220`) for sheets and the tab-bar pill. 160ms fades for content swaps. Exits are faster than entrances. All of it is turned off when `AccessibilityInfo.isReduceMotionEnabled()` is on. Light haptics on save, delete and tab change.
- **Icons:** `lucide-react-native`, stroke 1.75, 20/24px. Every icon-only button gets an `accessibilityLabel`. Touch targets are at least 44×44.
- **Navigation:** Floating pill tab bar with **Home · Activity · [＋] · Ask · Profile**. The center ＋ opens Capture as a full-screen modal. Edit/Review open as bottom sheets.

## Global Constraints

- Expo SDK stays `~52.0.0`. Add every native dep with `npx expo install <pkg>`, and do a new EAS build after Phase 3 (native modules added).
- Asia/Dhaka (+06:00, no DST) is the default timezone. Timestamps are stored as UTC ISO.
- The mobile app never holds a provider API key. Keys live only in Postgres, encrypted with AES-256-GCM using env `SETTINGS_ENCRYPTION_KEY` (32 bytes, base64).
- Offline-first stays: capture, list, filter, edit and Insights all work from local SQLite. Only parse, sync and Ask need network.
- The UI never renders the strings `undefined`, `null`, or an empty label row. Optional fields that are empty are omitted.
- Copy is calm and short. No exclamation marks, no emoji.
- `pnpm typecheck && pnpm test` must be green at the end of every task.

## Review Focus

1. **Old APK still syncing after the schema change.** It sends `merchant`/`description` and no `note`. Expected: the server accepts the request, defaults `note` to `""` and does not wipe an existing note. → test in Task 1.2.
2. **Period edges in Dhaka time.** An expense at 23:30 Dhaka on the last day of a month belongs to that month, not the next. Expected: `resolvePeriod` puts it in the right month. → test in Task 2.1.
3. **The admin deletes or rotates the only active API key.** Expected: parse/chat fall back to the env `OPENAI_*` config if it is present. Otherwise they return a clear `503 {error:"llm_not_configured"}`, which the app shows as "AI is not set up yet". → test in Task 5.1.
4. **Ask with an empty range or no data.** Expected: the reply says there is no spending in that range. Tools return zero totals, not errors, and the model is not called with an empty tool loop forever (max 4 tool rounds). → test in Task 6.1.
5. **A non-admin calls `/api/admin/*` directly.** Expected: `403 {error:"forbidden"}`, and secrets never appear in any response (only `last4`). → test in Task 5.1.

---

## File Structure

```
packages/shared/src/
  schema.ts            MODIFY  note replaces merchant/description; isAdmin on /me; admin + chat schemas
  drizzle.ts           MODIFY  expenses.note; new app_settings, provider_keys tables
apps/api/
  lib/secrets.ts       CREATE  encryptSecret / decryptSecret (AES-256-GCM)
  lib/settings.ts      CREATE  getAppSettings / getLlmConfig (DB → env fallback, 60s cache)
  lib/llm.ts           MODIFY  read config from getLlmConfig; prompt emits `note`; export chatCompletion
  lib/auth.ts          MODIFY  requireAdmin
  lib/analytics.ts     CREATE  owner-scoped tool queries for Ask
  lib/chatAgent.ts     CREATE  tool-calling loop
  api/admin/settings.ts, api/admin/keys.ts, api/admin/test.ts, api/admin/users.ts  CREATE
  api/chat.ts          CREATE
  api/me.ts            MODIFY  isAdmin
  migrations/0002_note_and_settings.sql  CREATE  hand-written, run once against Neon
apps/mobile/src/
  db/migrations.ts     MODIFY  v2: note column, drop merchant/description
  db/mappers.ts, db/searchSql.ts, db/expenses.ts  MODIFY
  filters/period.ts    CREATE  Period type + resolvePeriod + labels
  filters/filters.ts   CREATE  FilterState, toSql, isActive, describe
  design/tokens.ts     CREATE  colors (dark/light), type ramp, radii, space, motion
  design/theme.tsx     CREATE  ThemeProvider, useTheme, mode override
  design/categoryColor.ts CREATE stable hash → palette
  ui/                  REPLACE Text, Amount, Surface, Button, IconButton, Chip, Sheet, ListRow, EmptyState, Skeleton, SegmentedControl
  navigation/          CREATE  RootNavigator, Tabs, FloatingTabBar, types
  features/home/ features/activity/ features/capture/ features/review/ features/expense/ features/insights/ features/ask/ features/profile/ features/admin/   CREATE (screens move here)
  screens/, theme/     DELETE  after Phase 4
```

---

## Phase 1 — Simplify the expense schema

### Task 1.1: Shared schema uses `note`

**Files:**
- Modify: `packages/shared/src/schema.ts`, `packages/shared/src/drizzle.ts`
- Test: `packages/shared/schema.test.ts`

**Interfaces:**
- Produces: `parsedExpenseSchema` and `expenseSchema` with `note: z.string().trim().max(280).default("")` and no `merchant`/`description`. Drizzle `expenses.note: text("note").notNull().default("")`. `merchant`/`description` columns removed from Drizzle.

- [ ] **Step 1: Write failing tests** in `schema.test.ts`:
  - `expenseSchema.parse({...valid, note: " Lunch at Star "}).note === "Lunch at Star"`
  - `expenseSchema.parse({...validWithoutNote}).note === ""`
  - `"merchant" in expenseSchema.parse({...valid, merchant: "X"}) === false` (unknown keys are stripped)
  - `parsedExpenseSchema.parse({amount: 120, category: "Food", spentAt: iso}).note === ""`
- [ ] **Step 2:** `pnpm --filter @expense/shared test` → FAIL.
- [ ] **Step 3:** Edit both schemas as described.
- [ ] **Step 4:** `pnpm --filter @expense/shared test` → PASS. `pnpm typecheck` will now fail in api/mobile. Expected; fixed in 1.2–1.3.
- [ ] **Step 5:** Commit `refactor(shared): replace merchant/description with note`.

### Task 1.2: Backend: migration, sync, query, LLM prompt

**Files:**
- Create: `apps/api/migrations/0002_note_and_settings.sql` (the note part only; settings tables are appended in Task 5.1)
- Modify: `apps/api/api/sync.ts`, `apps/api/lib/expenseQuery.ts`, `apps/api/lib/llm.ts`, `apps/api/api/parse.ts`
- Test: `apps/api/expenses.test.ts`, `apps/api/llm.test.ts`, new `apps/api/sync.test.ts`

**Interfaces:**
- Consumes: Task 1.1 schemas.
- Produces: the LLM system prompt asks for `note: string` ("what/where, ≤ 8 words, empty if unknown"). Search matches `note`, `category` and `raw_input`.

- [ ] **Step 1: Failing tests:**
  - `llm.test.ts`: `systemPrompt(...)` contains `note:string` and does not contain `merchant`.
  - `expenses.test.ts`: `expenseConditions(owner, {search:"star"}, tz)` renders SQL containing `"note"` and not `"merchant"`.
  - `sync.test.ts`: an upsert built from a legacy op `{...expense, merchant:"Star", description:"lunch"}` with no `note` produces an insert/update object where `note` is not set on update (so an existing note survives) and `note === ""` on insert. Extract a pure `toUpsertValues(op, ownerId)` from `sync.ts` to test this.
- [ ] **Step 2:** `pnpm --filter @expense/api test` → FAIL.
- [ ] **Step 3:** Write the migration SQL:
  ```sql
  ALTER TABLE expenses ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
  UPDATE expenses SET note = trim(concat_ws(' · ', nullif(merchant,''), nullif(description,''))) WHERE note = '';
  ALTER TABLE expenses DROP COLUMN merchant, DROP COLUMN description;
  ```
  Then update sync/query/prompt to match the tests.
- [ ] **Step 4:** `pnpm --filter @expense/api test && pnpm --filter @expense/api typecheck` → PASS.
- [ ] **Step 5:** Commit `refactor(api): note field in sync, search and parse prompt`.

### Task 1.3: Mobile SQLite + forms use `note`

**Files:**
- Modify: `apps/mobile/src/db/migrations.ts`, `db/mappers.ts`, `db/searchSql.ts`, `db/expenses.ts`, `screens/edit/ExpenseForm.tsx`, `screens/edit/EditExpenseScreen.tsx`, `screens/draft/DraftScreen.tsx`, `screens/home/ExpenseRow.tsx`
- Test: `apps/mobile/src/db/searchSql.test.ts`, new `apps/mobile/src/db/migrations.test.ts`

**Interfaces:**
- Produces: `migrations[1]` (v2) and `TARGET_VERSION === 2`. `expenseTitle(e: Expense): string` in `src/format.ts` returns `e.note || e.category`. This is the only title rule in the app.

- [ ] **Step 1: Failing tests:** `TARGET_VERSION === 2`; `migrations[1]` contains `ADD COLUMN note` and `DROP COLUMN merchant`. `buildSearchSql({search:"x"},10).sql` contains `note LIKE` and not `merchant`. `expenseTitle({...e, note:""}) === e.category`.
- [ ] **Step 2:** `pnpm --filter @expense/mobile test` → FAIL.
- [ ] **Step 3:** Append the v2 migration (same SQL shape as 1.2, SQLite syntax; `DROP COLUMN` needs SQLite ≥ 3.35, which expo-sqlite 15 bundles). Update mappers/search/forms. The form shows a single "Note (optional)" field, and Payment as optional chips (Cash, bKash, Card, Bank, Other).
- [ ] **Step 4:** `pnpm typecheck && pnpm test` → PASS.
- [ ] **Step 5:** Commit `refactor(mobile): note field, sqlite v2 migration`.

### Task 1.4: Docs + operator step

- [ ] Update `PRODUCT.md` bullets (fields, Clerk auth, admin). Add an "Operator steps" section to `README.md`: run `psql "$DATABASE_URL" -f apps/api/migrations/0002_note_and_settings.sql` **before** deploying the API, and install the new APK right after (old APKs lose note edits).
- [ ] Commit `docs: note field and migration steps`.

---

## Phase 2 — Filter engine (pure, shared by Activity, Insights, Ask)

### Task 2.1: Periods

**Files:** Create `apps/mobile/src/filters/period.ts`. Test: `apps/mobile/src/filters/period.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Period =
    | { kind: "thisMonth" } | { kind: "lastMonth" }
    | { kind: "month"; year: number; month: number }   // 1–12
    | { kind: "last7" } | { kind: "last30" } | { kind: "last90" }
    | { kind: "thisYear" } | { kind: "year"; year: number }
    | { kind: "all" }
    | { kind: "custom"; from: string; to: string };    // Dhaka-local YYYY-MM-DD, inclusive
  resolvePeriod(p: Period, now?: Date): { from: string | null; to: string | null }  // UTC ISO, [from, to)
  previousPeriod(p: Period, now?: Date): Period | null  // same length, immediately before; null for "all"
  periodLabel(p: Period, now?: Date): string             // "December 2026", "Last 30 days", "3 – 18 Dec"
  monthsWithData(spentAts: string[]): { year: number; month: number }[]  // newest first, for the month strip
  ```
  Reuses `monthRangeUtc` / `DHAKA_OFFSET_MS` from `db/searchSql.ts` (move them into `period.ts` and re-export).

- [ ] **Step 1: Failing tests** (now = `2026-12-22T10:00:00Z`):
  - `resolvePeriod({kind:"thisMonth"})` → `{from:"2026-11-30T18:00:00.000Z", to:"2026-12-31T18:00:00.000Z"}`
  - `resolvePeriod({kind:"last7"})` → `from` = Dhaka midnight 6 days before today, `to` = Dhaka midnight tomorrow
  - `resolvePeriod({kind:"custom",from:"2026-12-03",to:"2026-12-18"}).to === "2026-12-18T18:00:00.000Z"`
  - `resolvePeriod({kind:"all"})` → both null
  - Edge: `"2026-11-30T17:30:00Z"` (23:30 Dhaka, 30 Nov) is `< thisMonth.from` → belongs to November
  - `previousPeriod({kind:"thisMonth"})` deep-equals `{kind:"month",year:2026,month:11}`. `previousPeriod({kind:"last30"})` is a custom range of the 30 days before.
  - `periodLabel({kind:"month",year:2026,month:1})` → `"January 2026"`
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(mobile): period engine`.

### Task 2.2: FilterState → SQL

**Files:** Create `apps/mobile/src/filters/filters.ts`. Modify `db/searchSql.ts`, `db/expenses.ts`. Test: `filters.test.ts`, `searchSql.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface FilterState {
    period: Period;
    categories: string[];          // empty = all
    paymentMethods: string[];      // "unknown" matches NULL
    sources: Source[];
    minAmount?: number; maxAmount?: number;
    search: string;
    sort: "newest" | "oldest" | "highest" | "lowest";
  }
  const DEFAULT_FILTERS: FilterState   // period thisMonth, sort newest, rest empty
  activeFilterCount(f: FilterState): number   // excludes period + sort
  buildSearchSql(f: FilterState, limit: number, cursor?: { spentAt: string; amount: number; id: string })
  summarize(f: FilterState): Promise<{ total: number; count: number; byCategory: {key,total,count}[]; daily: {day,total}[] }>  // in db/expenses.ts
  ```
  The `IN (...)` lists use one `?` per value. The keyset cursor matches `sort` (amount sorts use `(amount, id)`).

- [ ] **Step 1: Failing tests:** two categories → `category IN (?,?)` with both args. `paymentMethods:["unknown","cash"]` → `(payment_method IS NULL OR payment_method IN (?))`. `sort:"highest"` → `ORDER BY amount DESC, id DESC`. `minAmount:100` → `amount >= ?`. `activeFilterCount({...DEFAULT_FILTERS, categories:["Food"], search:"x"}) === 2`.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(mobile): filter state and SQL builder`.

---

## Phase 3 — Design foundation & navigation

### Task 3.1: Deps, tokens, theme provider

**Files:** Create `src/design/tokens.ts`, `src/design/theme.tsx`, `src/design/categoryColor.ts`. Modify `src/theme/fonts.ts` → move to `src/design/fonts.ts` (Inter + NotoSansBengali). Modify `apps/mobile/package.json`, `babel.config.js` (create if missing, using `babel-preset-expo`; add `react-native-reanimated/plugin` as the last plugin). Test: `src/design/categoryColor.test.ts`, `src/design/tokens.test.ts`

**Interfaces:**
- Produces: `tokens.color.dark|light` (the table above), `tokens.type`, `tokens.radius`, `tokens.space`, `tokens.motion`. `useTheme(): { c: ColorSet; mode: "dark"|"light"; setOverride(m: "system"|"dark"|"light"): void }` (override persisted in `app_meta` key `theme`). `categoryColor(key: string, mode): { fg: string; bg: string }`.

- [ ] **Step 1:** `npx expo install @react-navigation/native @react-navigation/bottom-tabs @react-navigation/native-stack react-native-screens react-native-reanimated react-native-gesture-handler @gorhom/bottom-sheet expo-haptics @expo-google-fonts/inter lucide-react-native`
- [ ] **Step 2: Failing tests:** `categoryColor("Food","dark")` is stable across calls and among the 8 palette entries. `contrastRatio(tokens.color.dark.textMuted, tokens.color.dark.bg) >= 4.5`, the same for light, and `contrastRatio(onAccent, accent) >= 4.5` (write the small `contrastRatio` helper in `tokens.ts`).
- [ ] **Steps 3–4:** Implement → PASS. `pnpm typecheck`.
- [ ] **Step 5:** Commit `feat(mobile): Quiet Money tokens and theme`.

### Task 3.2: UI primitives

**Files:** Replace `src/ui/` with: `Text.tsx` (variant prop = type ramp), `Amount.tsx` (BDT formatting via `src/lib/amount.ts`, tabular, optional count-up disabled under reduce motion), `Surface.tsx`, `Button.tsx` (`primary|secondary|ghost|danger`, loading state, haptic), `IconButton.tsx` (requires `label`), `Chip.tsx` (selectable, count badge), `SegmentedControl.tsx`, `Sheet.tsx` (wraps `@gorhom/bottom-sheet`), `ListRow.tsx`, `EmptyState.tsx`, `Skeleton.tsx`, `index.ts`. Delete `src/ui/controls.tsx`, `src/ui/icons.tsx`.

- [ ] Each primitive reads colors only from `useTheme()`. Grep check: `grep -rnE "#[0-9A-Fa-f]{6}" apps/mobile/src --include=*.tsx | grep -v design/` returns nothing.
- [ ] `IconButton`'s `label` prop is required in its TypeScript type (`accessibilityLabel` comes from it).
- [ ] Add a dev-only `features/dev/Gallery.tsx` screen (behind `__DEV__`) showing every primitive in both modes, for visual QA.
- [ ] `pnpm typecheck` passes. Commit `feat(mobile): new UI primitives`.

### Task 3.3: Navigation shell

**Files:** Create `src/navigation/types.ts`, `RootNavigator.tsx`, `Tabs.tsx`, `FloatingTabBar.tsx`. Modify `App.tsx` (wrap in `GestureHandlerRootView`, `ThemeProvider`, `BottomSheetModalProvider`; keep Clerk/AuthBridge/reconcile logic unchanged).

**Interfaces:**
- Produces:
  ```ts
  type TabParams = { Home: undefined; Activity: { filters?: Partial<FilterState> } | undefined; Ask: { period?: Period } | undefined; Profile: undefined };
  type RootParams = { Tabs: NavigatorScreenParams<TabParams>; Capture: undefined; Review: { draft: Draft }; Expense: { id: string };
                      Insights: { filters?: Partial<FilterState> }; Account: undefined; Subscription: undefined; Admin: undefined; AdminModels: undefined; AdminKeys: undefined; AdminUsers: undefined; AdminApp: undefined };
  ```
  `Capture` is `presentation: "fullScreenModal"`. `Expense` and `Review` are `presentation: "formSheet"`-style modals rendered with `Sheet`.
- [ ] Old screens are temporarily mounted inside the new routes so the app keeps working; Phase 4 replaces them one by one.
- [ ] Manual check on device/emulator: the tab bar floats above content with safe-area bottom padding, the ＋ opens Capture, Android back closes modals. Commit `feat(mobile): react-navigation shell with floating tab bar`.
- [ ] Trigger a new EAS build (`pnpm --filter @expense/mobile apk:preview`). New native modules require it.

---

## Phase 4 — Screens

Every screen in this phase: loading = `Skeleton`, empty = `EmptyState` with one action, errors inline near the cause, both color modes checked, reduce motion respected. Run `references/pro-rules.md` from ui-ux-pro-max as the pre-delivery checklist per screen.

### Task 4.1: Home

**Files:** Create `src/features/home/HomeScreen.tsx`, `SpendHero.tsx`, `CategoryBars.tsx`, `RecentList.tsx`, `homeModel.ts`. Test: `homeModel.test.ts`. Delete `src/screens/home/*` except `slices.ts` → move to `features/insights/slices.ts` (keep its tests).

**Interfaces:**
- Produces: `buildHomeModel(current: Summary, previous: Summary): { total; deltaPct: number | null; topCategories: {key,total,share}[] /* ≤4 + Other */; dailySpark: number[] }`
- Layout, top to bottom: greeting + month switcher (`‹ December 2026 ›`, swipeable), **SpendHero** (display-size total, `▲ 12% vs Nov` in negative/positive color, 30-day sparkline), a bento row of 2 cards (Top category, Avg per day), **CategoryBars** (horizontal bars instead of the donut), **Recent** (5 rows, "See all" → Activity with the same period). Pending-capture count shows as a pill on the ＋ tab.
- [ ] Tests: `deltaPct` is null when the previous total is 0. Shares sum to 1 ± 0.001. More than 4 categories fold into "Other".
- [ ] Implement, check on device, commit `feat(mobile): new Home`.

### Task 4.2: Activity (list + filters)

**Files:** Create `src/features/activity/ActivityScreen.tsx`, `FilterBar.tsx`, `PeriodSheet.tsx`, `FiltersSheet.tsx`, `ExpenseListItem.tsx`, `groupByDay.ts`. Test: `groupByDay.test.ts`. Delete `src/screens/history/*`.

- Sticky header: search field + period chip (opens `PeriodSheet`: presets in a grid + a horizontal **month strip** built from `monthsWithData`, + custom range with two date fields) + "Filters (n)" chip (opens `FiltersSheet`: category multi-select chips, payment chips, source chips, amount min/max, sort segmented control, "Reset" / "Show N results").
- Applied filters show as removable chips under the header. The list is a `SectionList` grouped by Dhaka day, with each section header showing the day total. Each row shows the category color dot, `expenseTitle`, category · time, and the amount right-aligned. `paymentMethod` shows only if set. Swipe left to delete (with undo toast), tap to open the Expense sheet.
- A footer bar shows the "N expenses · ৳ total" for the current filter.
- [ ] Tests: `groupByDay` splits at Dhaka midnight (`17:59Z` vs `18:00Z`) and computes per-day totals.
- [ ] Implement, commit `feat(mobile): Activity with period and filter sheets`.

### Task 4.3: Capture + Review

**Files:** Create `src/features/capture/CaptureScreen.tsx`, `Composer.tsx`, `QueuedList.tsx`, `src/features/review/ReviewScreen.tsx`, `DraftCard.tsx`. Delete `src/screens/capture/*`, `src/screens/draft/*`. Keep `src/capture/*`, `src/drain/*`, `db/pending.ts` logic unchanged.

- Capture: a big composer at the bottom (text input + mic/camera/gallery icon buttons + send), with a queued-captures list above it (inline edit, swipe delete — the behavior that exists today). While recording, a waveform-style pulsing ring shows (static under reduce motion). "Review N" is the primary button once something is parsed.
- Review: one card per draft row: amount (large, editable), category chip (tap → category picker sheet with canonical categories first), note, date. Payment is hidden behind "+ Payment". The sticky bottom shows "Save N expenses · ৳ total".
- [ ] Commit `feat(mobile): new Capture and Review`.

### Task 4.4: Expense detail/edit sheet

**Files:** Create `src/features/expense/ExpenseSheet.tsx`, `ExpenseFields.tsx`. Delete `src/screens/edit/*`.
- Read view first (amount, category, note, date, payment if set, source icon, receipt thumbnail if `receiptKey`), with an "Edit" toggle that switches to inline fields. Delete is at the bottom and asks for confirmation.
- [ ] Commit `feat(mobile): expense sheet`.

### Task 4.5: Insights

**Files:** Create `src/features/insights/InsightsScreen.tsx`, `TrendChart.tsx`, `CategoryBreakdown.tsx`, `insightsModel.ts`. Test: `insightsModel.test.ts`. Delete `src/screens/insights/*`.

**Interfaces:**
- Produces: `buildInsights(cur: Summary, prev: Summary | null, period: Period): { total; deltaPct; avgPerDay; biggestDay: {day,total} | null; categories: {key,total,share,deltaPct}[]; daily: {day,total}[] }`
- Uses the same `PeriodSheet` + filter chips as Activity. A bar chart for daily/weekly totals (weekly when the range is > 45 days), built with `react-native-svg`. Category rows show their change vs the previous period. "Ask about this" button → Ask tab with the same period.
- [ ] Tests: weekly bucketing above 45 days. `avgPerDay` divides by the days elapsed in the current period, not by the month length.
- [ ] Commit `feat(mobile): Insights`.

### Task 4.6: Profile

**Files:** Create `src/features/profile/ProfileScreen.tsx`. Move `AccountScreen`/`SubscriptionScreen` into `features/profile/` restyled. Delete `src/screens/settings/*`. Delete `src/theme/` once nothing imports it.
- Sections: profile header (avatar, name, email), Preferences (theme: System/Dark/Light; default currency; timezone), Account (Profile, Subscription), **Admin** (only if `me.isAdmin`), About (version, "Sync now" + last sync time). The connection test moves to Admin → System.
- [ ] `grep -rn "screens/\|theme/" apps/mobile/src apps/mobile/App.tsx` → no results. Commit `feat(mobile): Profile; remove legacy screens and theme`.

---

## Phase 5 — Admin: models, API keys, app settings

### Task 5.1: Settings store, secrets, admin API

**Files:**
- Modify: `packages/shared/src/drizzle.ts`, `packages/shared/src/schema.ts`, `apps/api/lib/env.ts` (make `OPENAI_*` optional, add `SETTINGS_ENCRYPTION_KEY`), `apps/api/lib/auth.ts`, `apps/api/lib/llm.ts`, `apps/api/api/me.ts`, `apps/api/migrations/0002_note_and_settings.sql` (append)
- Create: `apps/api/lib/secrets.ts`, `apps/api/lib/settings.ts`, `apps/api/api/admin/settings.ts`, `apps/api/api/admin/keys.ts`, `apps/api/api/admin/test.ts`, `apps/api/api/admin/users.ts`
- Test: `apps/api/secrets.test.ts`, `apps/api/settings.test.ts`, `apps/api/admin.test.ts`

**Interfaces:**
- Drizzle:
  - `app_settings(key text pk, value jsonb not null, updated_at timestamptz, updated_by text)`
  - `provider_keys(id uuid pk, label text, base_url text not null, encrypted_key text not null, last4 text not null, is_active boolean default false, created_at timestamptz)`
- Shared:
  ```ts
  appSettingsSchema = z.object({
    llm: z.object({ keyId: z.string().uuid().nullable(), parseModel: z.string(), visionModel: z.string(), chatModel: z.string(), temperature: z.number().min(0).max(1).default(0) }),
    categories: z.array(z.string().trim().min(1)).max(30),          // canonical list fed to the parse prompt
    defaults: z.object({ currency: z.string().default("BDT"), timezone: z.string().default("Asia/Dhaka") }),
    features: z.object({ voice: z.boolean(), receipts: z.boolean(), ask: z.boolean() }),
    promptNotes: z.string().max(1000).default(""),                  // extra parse instructions
  })
  providerKeyPublicSchema = { id, label, baseUrl, last4, isActive, createdAt }   // never the key
  createProviderKeySchema = { label, baseUrl: url, apiKey: string.min(8) }
  meResponseSchema gains isAdmin: z.boolean()
  ```
- API: `requireAdmin(req,res): Promise<AuthContext|null>` (401/403). `encryptSecret(plain): string` / `decryptSecret(blob): string` (format `v1:<iv b64>:<tag b64>:<ct b64>`). `getAppSettings(): Promise<AppSettings>` and `getLlmConfig(purpose: "parse"|"vision"|"chat"): Promise<{ baseUrl; apiKey; model; temperature } | null>`. Both are cached in-module for 60s, and the cache is cleared on admin write. Env `OPENAI_*` is the fallback when no active key exists.
- Routes: `GET/PUT /api/admin/settings`. `GET/POST /api/admin/keys`, plus `DELETE /api/admin/keys?id=` and `POST /api/admin/keys?id=&activate=1`. `POST /api/admin/test {purpose}` → `{ ok, latencyMs, model, error? }` (sends a one-word chat). `GET /api/admin/test?models=1` → proxies `{baseUrl}/models` for a model picker. `GET /api/admin/users` → users + plan. Plan change reuses the existing `POST /api/subscription`.

- [ ] **Step 1: Failing tests:**
  - `secrets`: a round trip returns the original. Tampering with one ciphertext char throws. Two encryptions of the same input differ (random IV).
  - `settings`: with no DB key and env set → `getLlmConfig("parse")` returns the env values. With neither → returns `null`. `parse.ts` maps `null` to `503 {error:"llm_not_configured"}`.
  - `admin`: a non-admin token → 403 on each admin route. `GET /api/admin/keys` JSON has no `encrypted_key`/`apiKey` anywhere (`JSON.stringify(body)` doesn't include the raw test key). `last4` equals the last 4 chars of the key.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Make `llm.ts` take a config argument instead of calling `env()`. Add the categories list and `promptNotes` to the parse system prompt.
- [ ] **Step 4:** `pnpm --filter @expense/api test` → PASS.
- [ ] **Step 5:** Commit `feat(api): admin settings store with encrypted provider keys`. Operator step (README): generate the key with `openssl rand -base64 32`, set `SETTINGS_ENCRYPTION_KEY` in Vercel, run the appended migration SQL.

### Task 5.2: Admin screens

**Files:** Create `src/features/admin/AdminHome.tsx`, `ModelsScreen.tsx`, `KeysScreen.tsx`, `AppSettingsScreen.tsx`, `UsersScreen.tsx`, `SystemScreen.tsx`, `src/api/admin.ts`. Modify `src/api/client.ts` (typed admin calls), `features/profile/ProfileScreen.tsx`.

- **AdminHome:** status cards (AI configured ✓/✗, active key label, parse/chat models, last test result).
- **Models:** a picker per purpose (parse, vision, chat) fed by `/admin/test?models=1`, with free-text entry as a fallback. A "Test" button per purpose shows latency and the error inline.
- **Keys:** list (label, base URL host, `••••last4`, Active badge). Add-key sheet (label, base URL with presets for OpenAI / OpenRouter / Groq / custom, key in a `secureTextEntry` field that is cleared after submit). Activate and delete both confirm first.
- **App settings:** canonical categories (add, reorder, remove), default currency/timezone, feature toggles, prompt notes.
- **Users:** list with plan, change plan. **System:** API URL, connection test (moved from old Settings), DB status.
- [ ] Non-admin users never see the Profile → Admin row. Verify by toggling `ADMIN_CLERK_USER_IDS`.
- [ ] Commit `feat(mobile): admin screens`.

---

## Phase 6 — Ask your data

### Task 6.1: Analytics tools + chat endpoint

**Files:**
- Create: `apps/api/lib/analytics.ts`, `apps/api/lib/chatAgent.ts`, `apps/api/api/chat.ts`
- Modify: `packages/shared/src/schema.ts`, `apps/api/lib/llm.ts` (export `chatCompletion(config, messages, tools?)` returning `{content, toolCalls}`)
- Test: `apps/api/analytics.test.ts`, `apps/api/chatAgent.test.ts`

**Interfaces:**
- Shared:
  ```ts
  chatRequestSchema = z.object({
    messages: z.array(z.object({ role: z.enum(["user","assistant"]), content: z.string().max(2000) })).min(1).max(20),
    range: z.object({ from: z.string().datetime({offset:true}), to: z.string().datetime({offset:true}) }),
  })
  chatBlockSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("metric"), label: z.string(), value: z.number(), currency: z.string(), deltaPct: z.number().nullable() }),
    z.object({ type: z.literal("bars"), title: z.string(), items: z.array(z.object({ key: z.string(), total: z.number() })) }),
    z.object({ type: z.literal("expenses"), items: z.array(expenseSchema).max(10) }),
  ])
  chatResponseSchema = z.object({ reply: z.string(), blocks: z.array(chatBlockSchema) })
  ```
- `analytics.ts`, all taking `(ownerId, range, args)`, with `args.from/to` clamped into `range`:
  `totalSpend({category?})`, `breakdown({by: "category"|"paymentMethod"|"day"|"week"|"month"})`, `topExpenses({limit≤10, category?})`, `searchExpenses({query, limit≤10})`, `comparePeriods({aFrom,aTo,bFrom,bTo})`.
- `runChatAgent(ctx: {ownerId, tz, range, messages, llm}): Promise<ChatResponse>`: an OpenAI tool-calling loop with **max 4 tool rounds**. Each tool result is also turned into a `chatBlock`. The system prompt has today's date, tz, the range, "answer only from tool results, BDT, short", and "if a question is outside the data, say so".
- `POST /api/chat`: `requireAuth`, the `features.ask` flag, `getLlmConfig("chat")` (null → 503), a rate limit of 30 requests/user/day, stored in a new `users.usage jsonb not null default '{}'` column shaped `{ askDay: "YYYY-MM-DD", askCount: number }` (append it to the migration SQL). Over the limit → `429 {error:"ask_limit"}`. Add a test: the 31st call on the same Dhaka day returns 429, and the first call the next day succeeds.

- [ ] **Step 1: Failing tests:**
  - `analytics`: `clampRange({from: before, to: after}, range)` returns `range`. `breakdown` SQL always contains `owner_id` and `deleted_at IS NULL` (assert on the rendered Drizzle SQL via `.toSQL()`).
  - `chatAgent` with a fake `chatCompletion`: (a) a tool call → the tool runs → a final answer comes back with one `metric` block. (b) A model that keeps calling tools stops after 4 rounds and returns a fallback reply. (c) An unknown tool name returns a tool error message to the model, not a throw. (d) An empty range gives a total of 0 and the reply text comes from the model.
- [ ] **Steps 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(api): ask-your-data chat with owner-scoped tools`.

### Task 6.2: Ask tab

**Files:** Create `src/features/ask/AskScreen.tsx`, `MessageBubble.tsx`, `BlockView.tsx`, `SuggestionChips.tsx`, `src/api/chat.ts`.

- Header: a period chip (the same `PeriodSheet`, default "This month"). An "All time" range is resolved to `from = earliest expense` on the client.
- Empty state: 4 suggestion chips that change with the period ("Where did most money go?", "Compare with last month", "Biggest expenses", "How much on food?").
- Messages: user bubbles right, assistant replies as plain text left, `BlockView` renders `metric` (Amount + delta), `bars` (mini horizontal bars), and `expenses` (tappable rows → Expense sheet).
- Before sending, call `requestSync(0)` and wait up to 3 s so cloud data is fresh. When offline, show an inline "Ask needs a connection" with a retry button. Conversation history lives in memory only (cleared when leaving the tab, with a "New chat" button).
- [ ] Commit `feat(mobile): Ask tab`.

---

## Verification (end of each phase)

- `pnpm typecheck && pnpm test` green.
- `cd apps/mobile && npx expo export --platform android` bundles.
- Phase 3+: a new EAS preview build, installed on the device. Walk through: capture text/voice/photo → review → save → appears on Home and Activity. Change period to last month and a custom range. Filter by 2 categories. Toggle dark/light. Admin: add key → activate → test → parse works. Ask: "how much did I spend on food last month?" matches the Activity total for the same filter.
- Before every API deploy: run that phase's migration SQL against Neon first.
