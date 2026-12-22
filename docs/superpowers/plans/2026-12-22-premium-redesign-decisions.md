# Premium redesign: decisions and deferred items

Decisions made during the build (subagent-driven, 2026-12-22 to 2026-12-23), each with what it costs if wrong, followed by every deferred minor finding. Source: the build ledger.

## Rulings

## Rulings
- R1: Tasks 1.1 and 1.2 may leave other packages' typecheck red; the touched package must be green; full `pnpm typecheck && pnpm test` green required at end of 1.3. — plan itself says so in 1.1 Step 4 — cost: none.
- R2: toUpsertValues takes the raw (pre-zod) op expense; if raw object lacks `note` key, update set omits note; insert uses "". — only way to tell legacy client — cost: small.
- R3: Task 2.2 updates existing HistoryScreen/Home callers to FilterState so app compiles. — green constraint — cost: throwaway edits, replaced in Phase 4.
- R4: If a token fails a contrast test, adjust that token's lightness minimally and note it. — accessibility constraint outranks exact hex — cost: tiny hue drift.
- R5: Device checks and EAS build in 3.3 are replaced by `npx expo export --platform android` bundle check; device walkthrough + EAS build left to user (external side effect / no device). — cost: native-module runtime issues found later.
- R6: Rate limit implemented via pure `nextAskUsage(usage, dhakaDay, limit)` tested in isolation; handler wiring untested against DB. — cost: low.
- Task 2.1: dispatched (base 0055703, implementer adc4b887549e6aa86, sonnet). Rulings in dispatch: last7=today+6 prior days; previousPeriod rolling→custom; label formats fixed English, no Intl.
- Task 2.2: dispatched (base 7cee2f2, implementer adb56868df2798fe2, sonnet). Rulings: keyset per sort w/ id tiebreak; pure buildSummarySql; daily day = date(spent_at,'+6 hours').
- Task 3.1: dispatched (base 964a628, implementer a2f1bec4ace483d14, sonnet). Ruling R7: keep legacy Roboto loading + old src/theme/index.ts until 4.6; fonts move to design/fonts.ts.
- Task 3.2: dispatched (base cd3d553, implementer a675d7d30d3c396c8, opus). Ruling R8: keep legacy src/ui/controls.tsx + icons.tsx until 4.6 (14 importers); hex grep applies to new files only.
- Task 4.1: dispatched (base b55c0de, implementer a8ae749139b242683, opus). Ruling R9: delete legacy screens/home files only if unimported; else 4.6.
- Task 4.2: dispatched (base 2faf1e8, implementer a1f98f831e4d8d8e2, opus). Rulings: PeriodSheet/FiltersSheet exported props for reuse; Sheet keyboard + onClose-once fixed here; undo = delayed delete 4s; Toast primitive added.
- Task 4.3: Ruling R10: batched parse → progress 'Reading N captures…' instead of 'Reading 2 of 3…' (drain is one request) — cost: less granular feedback.
- Task 4.4: dispatched (base c2b62d5, implementer a0bff3bf3cbcb1726, sonnet). Ruling R11: no receipt thumbnail (no client URL) → 'Receipt attached' row. Shared ExpenseFields with DraftCard.
- Task 4.6: dispatched (base 7759d2b, implementer a2d030412f3f968c2, opus). Ruling R12: SignInScreen restyled too so theme can be deleted. useMe reads isAdmin leniently until 5.1.
- Task 5.1: dispatched (base 7b8f287, implementer a96a51c413795dc03, opus). Ruling R13: all admin routes in one function api/admin/[resource].ts (Vercel Hobby 12-function cap). R14: meResponseSchema.isAdmin default(false); mobile useMe switched to typed.
  - Ruling R15: Minor 3 (decrypt failure skips env fallback) reclassified Important — violates Review Focus 3 contract. Minor 1 (note backfill 280 cap = D1) folded into this round since same file and it blocks sync pulls — cost: slightly bigger fix diff.
- Task 5.2: dispatched (base 5152143, implementer a95d7cc3545073e71, opus). Ruling R16: /me exposes categories + features (public read) so Review/Composer/Ask use them; 503 → 'AI is not set up yet' in classifyParseError; AdminSystem route added.
- Task 6.1: dispatched (base f448077, implementer a523d37abfcd16289, opus). Ruling R17: ask rate limit via atomic conditional UPDATE, counted before LLM call. 9 functions total (under Hobby cap 12).
  - Ruling R18: Minors 1 (clamped window reads as "no spending"), 2 (last-round tools unseen), 3 (case-sensitive category → false zero), 4 (no LLM fetch timeout) folded into round 1 — each yields wrong/false answers or wasted counted requests; same files — cost: bigger fix diff.
- Closing verification: typecheck+test green (shared 19, api 135, mobile 197); expo export android OK; EAS build + device walkthrough = user (R5). Final review base 5f37b92 (plan commit) — Ruling R21: branch predates plan (SaaS work already reviewed), so final review scoped to plan range — cost: pre-plan code not re-reviewed.
- Ruling R22: comparePeriods may look back up to one range-length window before range.from (server) rather than widening the client range — keeps all other tools scoped to the user's selected range — cost: compare can read data just outside the chosen range (own data only).
- Ruling R23: one fix wave covers Important 1-4 plus minors 5-12, SignIn debug strings, stale README lines — all small, in same files — cost: larger single wave.
- User asked (2026-12-23): build + deploy on Expo. Ruling R24: keep fix-wave agent running (fixes note data loss + broken Ask chip), build production APK after it commits and re-review — eas build uploads the working tree, building mid-edit would ship half-applied changes — cost: build delayed by fix wave.
- Final fix wave: committed 39f13cb, 5dfeaa0, c1b5679 (13 items). Concern: R22 window one range length loses day 1 of 31-day prior month (clamped flag) → parked to re-review. EAS build started in parallel with scoped re-review (user asked to build) — Ruling R25: cost if re-review finds a mobile Critical: rebuild.
- Final fix wave re-review: 13/13 addressed; residual R22 one-day/three-day clip. Ruling R26: controller applied one-line max(rangeLen, 31d) fix + test directly (no second fix wave allowed; API-only, not in APK) — cost: controller-authored change reviewed only by tests.

## Deferred minor findings

  - Deferred minor D1: migration note backfill should be left(...,280) (legacy note >280 would throw in rowToExpense); legacy-shaped sync test end-to-end; raw-body noteSent helper untested. → final fix wave.
- Task 1.3: minor (deferred): ExpenseForm hardcoded hex chips; styles.dateLabel reused for payment label; ExpenseRow styles.merchant stale name (all replaced in Phase 4).
- Task 1.3: minor (deferred): mappers test checks counts only, not binding order.
- Task 1.4: minor (deferred): README stale "bearer token"/"single user" lines (README.md:3,144,262,276).
- Task 2.1: minor (deferred): no leap-year/cross-year rolling tests; custom to<from unguarded (PeriodSheet in 4.2 must normalise); single-day custom label "3 – 3 Dec".
- Task 2.2: minor (deferred): LIKE wildcards unescaped (searchSql.ts:516); no placeholder==args invariant test over combined filters; DEFAULT_FILTERS not asserted.
- Task 3.1: minor (deferred): ৳ glyph fallback with Inter unverified (device check); luminance only #RGB/#RRGGBB; >8 canonical categories wrap.
- Task 3.2: minor (deferred, carry to 4.x): Sheet onClose double-fire on parent close; Sheet no keyboardBehavior/adjustResize (needed by 4.3/4.4 inputs); scrollable needs snapPoints; SegmentedControl thumb springs from 0 on mount; Button width jump when loading; Amount width change last frame; headers lack accessibilityRole header; hasText exported from ui barrel; Gallery not mounted (3.3); root providers missing (3.3).
- Task 3.3: minor (deferred): Home double-load on first focus; tab bar no tablist role; TAB_BAR_HEIGHT unused (Phase 4 must reserve space); duplicate react imports RootNavigator; untyped useNavigation in Tabs wrappers.
- Task 3.3: minor (deferred): duplicate load on first focus; refocus shows skeleton (Phase 4 screens should refetch silently); loadRef assigned during render.
- Task 4.1: minor (deferred): month swipe not built; spark caption "Last 30 days" wrong for past months; failed month switch stays dimmed w/o retry; pending count not live while visible; real "Other" category collides with fold; past-month EmptyState no action. Carry to 4.2: Activity must read route.params.filters.
- Task 4.2: minor (deferred): Sheet reopen-during-dismiss race; second delete commits first (only latest undoable); empty-state flicker before spentMonths resolves; redundant load after flush; two 4s timers; no delete/undo tests (device check). Sheet onClose now fires only on user dismissal — callers close via own state.
- Task 4.3: minor (deferred, FINAL-WAVE MUST-FIX): Review save same-frame double-tap → duplicate expenses (add savingRef). Also: 503 llm_not_configured → "AI is not set up yet" in classifyParseError (do with Phase 5); failure panel not cleared on queue change; mixed-currency total labelled BDT; toast host outside native modals; SheetField → ui/ (4.6); Android KAV behaviour unset.
- Task 4.4: minor (deferred): Close enabled while busy (double onClose); iOS double handle/radius in native modal; blank category pill; dangerGhost no haptic doc.
- Task 4.5: minor (deferred, FINAL-WAVE SHOULD-FIX): open-period delta compares partial month vs full previous month (Home + Insights) → compare same elapsed days. Others: filtered-empty drops "Change period"; partial last week bar; chart responder vs scroll (device); category tap resets Activity search.
- Task 4.6: minor (deferred): doSignOut no catch (unhandled rejection); useMe error not surfaced; SignIn debug strings + em dash in user copy; "Admin" title duplicated; setState after unmount on sign-out.
- Task 5.1: minor (deferred): baseUrl allows http/any scheme (refine https|localhost); no DB unique index for single active key; settings PUT not atomic; no test non-admin userId on subscription; drizzle ≥0.44 error params leak note.
- Task 5.1: minor (deferred): decrypt-failure log noisy; left() trailing space.
- Task 5.2: minor (deferred): appConfig no negative cache offline (repeated /me); ApiError message appends raw body (check describeAdminError fallback); features.ask inert until 6.2 (6.2 must apply it); appConfig cache survives sign-out (ok).
- Pre-existing (found in 6.1, FINAL-WAVE CHECK): api/expenses/summary.ts GROUP BY expression with tz bind param may be rejected by Postgres (use GROUP BY 1).
- Task 6.1: minor (deferred): chat message content min(1)/last-must-be-user; non-object usage jsonb append edge.
- Task 6.1: minor (deferred): clampFlags on model-empty window; topExpenses description "Exact category name" stale; flags computed twice.
- Task 6.2: minor (deferred): new question after error leaves failed user turn (two consecutive user turns); period read after sync wait (snapshot at send); error not cleared on period change; tab bar hides on every keyboard (device check); blur-clear via nav state (comment).
- Final minor (deferred): permanently unreadable capture stays queued with "still waiting" copy; orphaned R2 upload on failed capture; 502 detail String(err) in parse body; double-tap guards untested.
