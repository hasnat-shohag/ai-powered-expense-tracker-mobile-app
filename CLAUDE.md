# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An offline-first Android expense tracker, side-loaded as an APK. Users sign in with Google (Clerk) and see only their own expenses. You capture an expense by text, receipt photo or voice; an LLM turns it into structured rows; you review an editable draft; rows are saved to local SQLite (the UI's source of truth) and synced to Neon Postgres. Admins manage LLM provider keys, models and app settings inside the app. `README.md` holds the data model, API table, env vars and operator steps.

## Commands

Run from the repo root.

```bash
pnpm build       # build shared, typecheck the rest
pnpm typecheck   # tsc everywhere, the primary correctness gate
pnpm test        # vitest in every package
pnpm lint        # no-op stub, no linter configured
```

- Packages are `@expense/shared`, `@expense/api`, `@expense/mobile`.
- One test file: `cd apps/api && pnpm exec vitest run llm.test.ts`.
- `@expense/shared` is consumed from its built `dist/` (gitignored). After changing it, or on a fresh clone, run `pnpm --filter @expense/shared build` before any filtered typecheck or test. The root commands do this through Turborepo.
- Mobile bundle check (no device needed): `cd apps/mobile && pnpm exec expo export --platform android`.
- APK: `pnpm --filter @expense/mobile apk:preview` (EAS). The app uses native modules, so use a dev build, not Expo Go.

## Deploying

- **A push to `main` deploys the API to production** on Vercel (project root `apps/api`). Ask before pushing to `main`.
- The mobile app is not deployed by a push. It needs an EAS build and a reinstall. The `production` profile raises `versionCode` in `app.json` by itself, so do not bump it by hand; commit the change after the build starts.
- Database migrations are hand-written SQL in `apps/api/migrations/`, numbered and idempotent, applied manually to Neon before the API that needs them is deployed. Back up (a Neon branch) first.
- Installed APKs can lag behind the API, so keep request and response changes backward compatible (see `noteProvided` in `api/sync.ts` and `allowPartial` in `api/parse.ts`).
- Vercel Hobby allows 12 functions; `apps/api/api/` has 9 files. Admin routes share `api/admin/[resource].ts` for this reason.

## Architecture

- **`packages/shared`**: the contract. Zod schemas and types (`schema.ts`) and Drizzle tables (`drizzle.ts`, exported as the `db` namespace). Changing a field starts here.
- **`apps/api`**: Vercel Node functions holding every secret. `api/` has `parse`, `sync`, `chat` (Ask), `me`, `subscription`, `expenses`, `health` and the admin router. `lib/` has the logic: `auth` (Clerk JWT on every request), `settings` (admin settings and provider keys, cached 60s, `OPENAI_*` env as fallback), `secrets` (AES-256-GCM for stored keys), `llm` (OpenAI-compatible), `chatAgent` and `analytics` (Ask answers through fixed query tools, never model-written SQL).
- **`apps/mobile`**: Expo React Native.
  - `src/features/<area>/`: screens (home, activity, ask, profile, capture, review, expense, insights, admin, auth). Pure logic lives beside them in `*Model.ts` files.
  - `src/navigation/`: React Navigation, a native stack over bottom tabs with a floating tab bar.
  - `src/design/` and `src/ui/`: tokens, light and dark theme, and UI primitives. Take colors from `useTheme()`, not hex literals.
  - `src/db/`: SQLite mirror plus `pending_captures` and `outbox`.
  - `src/capture/`, `src/drain/`, `src/sync/`: queue raw input, parse it through `/parse`, push and pull changes.

Data flow: capture, `pending_captures`, `/parse`, editable draft, local SQLite plus `outbox`, `/sync`.

SMS capture (Android only):
- `apps/mobile/modules/sms-capture/` is a local Expo module (Kotlin): an `SMS_RECEIVED` receiver, a phone-side filter (`SmsGate.kt`) that drops anything that isn't a money message before it is stored, an inbox reader, and the Android share sheet. Its `app.plugin.js` adds the permissions, receiver and share intent filters; a build with `SMS_CAPTURE=off` (EAS profile `production-nosms`) ships without the SMS permissions.
- `packages/shared/src/sms/` reads one SMS: per-bank and wallet rules (ported from bd-trx-parser, MIT), OTP and promo filtering, masking, dedupe keys. Keep its patterns in step with `SmsGate.kt`.
- `apps/mobile/src/sms/` stores money messages in `sms_inbox` (SQLite v3), sends rule-read expenses to Review from the Home banner, and queues unreadable ones for `/parse` when the user allows the AI fallback.
- Sources `sms` and `notification` are new. `/sync` sends them to older apps as `text` unless the request has `extendedSources`. Deploy the API before shipping an APK that saves SMS expenses, or that APK's sync is refused.

## Conventions and gotchas

- ESM everywhere with `.js` specifiers on relative imports, even for `.ts` files.
- Every expense read and write is filtered by the server-derived `owner_id`. Never accept it from the client.
- IDs are client-generated uuidv7. Sync is last-write-wins by `updated_at`; deletes are soft.
- Timestamps are stored in UTC and shown in Asia/Dhaka by default.
- SQLite migrations in `src/db/migrations.ts` are append-only.
- Mobile vitest runs only framework-free logic, listed one by one in `apps/mobile/vitest.config.ts`. Add each new pure test to that list; do not add tests that import React Native or Expo modules.
- Screens and native behavior are checked by typecheck and bundle only. Say so when reporting mobile work.
- APK size: import each icon from `lucide-react-native/icons/<name>` and each font weight from its own folder, never from the package root. Leave `enableShrinkResourcesInReleaseBuilds` off: it deletes the fonts, which are loaded by name.
- The app holds no secrets. It reads the public API URL and Clerk publishable key from `app.json` `expo.extra`, overridable with `EXPO_PUBLIC_API_BASE_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.

## Stale material

- `apps/mobile/.maestro/` still describes the old bearer-token Settings screen.
- The Design, Repo Layout and Roadmap sections of `README.md` describe the old app.
- `turbo.json` `globalEnv` lists `EXPO_PUBLIC_API_URL`, which the code does not read, and lacks the Clerk and settings variables.

Deferred minor issues from the redesign are listed in `docs/superpowers/plans/2026-12-22-premium-redesign-decisions.md`.

## Custom Rule
- dont read or write .env file insted use .env.example file
