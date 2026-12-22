# ChestCo. After Dark — External Handoff Notes

This file lists the external Cloudflare, CI/CD, and emulator items that cannot be verified or changed from the frontend app workspace alone, so they can be checked and completed on the Worker / GitHub / backend side.

## 1. Dual Administrator Emails (`ADMIN_EMAILS`)

Both accounts are now configured as full verified admins in the web app and Firestore rules:
- `zillaswheelsndeals@gmail.com`
- `thewhisperafterdark@gmail.com`

**Updated in this repo:**
- `src/lib/firebase.ts` — kept `INITIAL_ADMIN_EMAIL = 'zillaswheelsndeals@gmail.com'`, added `ADMIN_EMAILS` with both emails, and updated `isVerifiedAdminEmail()` to accept either verified email.
- `firestore.rules` — `isAdmin()` already allowed both emails; updated `chatLead()` (used for Live Chat moderation and DM oversight / `dmAdminSession()`) to allow both verified emails.

**Action needed on Cloudflare Worker (`chestco-ai-archivist`):**
- Verify the Worker environment variable `ADMIN_EMAILS` contains **both** emails, comma-separated:
  ```text
  zillaswheelsndeals@gmail.com,thewhisperafterdark@gmail.com
  ```
- Without both listed in `ADMIN_EMAILS`, whichever email is missing will get `403` from `/api/analytics`, `/api/visitor-intelligence?admin=1`, broadcast kill-switch POST actions, and install/platform intelligence endpoints.
- Keep `email_verified` enforcement enabled in Worker token verification (already implemented in `cloudflare/worker.js`).

## 2. Cloudflare Worker CORS Allowlist (Preview vs Production)

**Current behavior:**
- `cloudflare/worker.js` allows:
  - `https://chestcoafterdark.com`
  - `https://www.chestcoafterdark.com`
  - `https://zillasdavinci.github.io`
  - Plus optional comma-separated `https://` entries in Worker env var `EXTRA_ALLOWED_ORIGINS`.
- `visitor-intelligence/handler.mjs` line 1 hardcodes:
  ```js
  const origins = new Set([
    'https://chestcoafterdark.com',
    'https://www.chestcoafterdark.com',
    'https://zillasdavinci.github.io',
  ]);
  ```
  It rejects any other `Origin` header with HTTP `403 Origin not allowed` (including AI Studio dev/shared preview domains and `localhost`).

**Action needed:**
- Do **not** open CORS to `*`.
- Decide whether you want preview/staging origins allowed for testing:
  - If **yes**, add the exact `https://` origin(s) to `EXTRA_ALLOWED_ORIGINS` on the Worker **and** mirror that support into `visitor-intelligence/handler.mjs` (currently `handler.mjs` ignores `EXTRA_ALLOWED_ORIGINS`).
  - If **no**, leave CORS production-only and run live analytics / broadcast kill-switch verification directly on `https://chestcoafterdark.com` or `https://zillasdavinci.github.io`.

## 3. Cloudflare Web Analytics (`GET /api/analytics`) Configuration

Verify these exist on the live `chestco-ai-archivist` Worker (do **not** commit secret values to GitHub):
- Secret: `CLOUDFLARE_ANALYTICS_TOKEN` (valid API token with Account Analytics read permission)
- Env var: `CLOUDFLARE_ACCOUNT_ID`
- Env var: `CLOUDFLARE_WEB_ANALYTICS_SITE_TAG` — confirm this is the real Web Analytics `siteTag` accepted by Cloudflare GraphQL `rumPageloadEventsAdaptiveGroups` (not assumed blindly).
- Also confirm which Worker script is actually deployed in production: `cloudflare/worker.js` (analytics + AI Archivist) vs the modular handler merged with `visitor-intelligence/handler.mjs`. Make sure both `/api/analytics` and `/api/visitor-intelligence` routes are present on the deployed Worker.

**Quick live verification (run authenticated against production):**
- `GET https://chestco-ai-archivist.zillaswheelsndeals.workers.dev/api/health` → confirm `analyticsConfigured: true` (or check which config field is missing).
- `GET https://chestco-ai-archivist.zillaswheelsndeals.workers.dev/api/analytics?range=30d` with a valid Firebase ID token from each admin email → expect HTTP `200`, not `401`/`403`/`503`.

## 4. Broadcast Kill Switch & Worker Bindings

The frontend (`src/components/BroadcastCommandCenter.tsx`) now preserves the last confirmed state on transient background poll failures so the **Master Kill Switch** and **Restore All** buttons don't lock out during brief network blips (while still failing closed on `401`/`403`).

**Action needed on Cloudflare side:**
- Verify these bindings are attached to `chestco-ai-archivist`:
  - `INSTALL_DB` (D1 database containing the `broadcast_control` table and intelligence tables)
  - `VISITOR_RATE_LIMITER` (rate limiter binding; missing either `INSTALL_DB` or `VISITOR_RATE_LIMITER` returns `503 Reporting not configured` from `visitor-intelligence/handler.mjs` line 51)
  - `BROADCAST_RELAY` (Durable Object binding, optional — used to push real-time updates to `wss://chestco-broadcast-relay.zillaswheelsndeals.workers.dev/broadcast`)
- Test `GET /api/visitor-intelligence?broadcast=1` (public read) and `GET /api/visitor-intelligence?broadcast=1&admin=1` (with Bearer token from both admin accounts).
- Test a `suspend-camera` / `restore-camera` cycle from the live production domain to confirm D1 persistence + WebSocket relay wake-up.

## 5. Firestore Rules Emulator Review (`security/private-messaging-review.mjs`)

- Running `node security/private-messaging-review.mjs` in the main app workspace fails with `ERR_MODULE_NOT_FOUND: Cannot find package '@firebase/rules-unit-testing'` because that package is not installed in the main `package.json`.
- **Action needed:**
  1. Run the emulator suite in a separate dev/CI environment with `@firebase/rules-unit-testing` and the Firebase Firestore Emulator installed.
  2. Update `security/private-messaging-review.mjs` (around line 7) so it extracts and tests **both** admin emails listed in `chatLead()` (`zillaswheelsndeals@gmail.com` and `thewhisperafterdark@gmail.com`), and confirms a non-admin in `/admins/{uid}` is still denied DM oversight if that remains the intended policy.
  3. Confirm ESLint on `firestore.rules` still shows 0 errors (there is 1 pre-existing warning on `no-open-reads` around line 398 for intentional public reads).

## 6. Summary of Frontend / Rules Changes Already Completed

- Moved **Administrator Research Portal** and **App updates** banners back to the top of the Profile page.
- Switched admin analytics, platform health, capacity, activity, and broadcast controls from relative `apiUrl(...)` to `workerApiUrl(...)` (defaulting to `https://chestco-ai-archivist.zillaswheelsndeals.workers.dev` when `VITE_API_BASE_URL` is unset).
- Surfaced HTTP status codes in admin error messages instead of silently swallowing failures.
- Fixed the Broadcast Command Center so transient poll errors preserve the last confirmed state instead of disabling the Master Kill Switch / Restore All.
- Fixed DM investigator search (`#dm-search`) Enter key submitting the outer send form, and clarified the 3-second cooldown error message.
- Replaced the Community tile heatmap with an interactive dark Leaflet map of Chester County, PA, with radial halos, brass county boundary, clickable popups, and a ranked municipality sidebar.
- Spelled out full country names and U.S. state/territory names in Visitor Intelligence and Admin Analytics views.
- Grouped the 14 Admin Dashboard tabs into **Overview**, **Analytics & Live**, **Editorial**, and **System**, and harmonized dashboard styling with the obsidian/brass/crimson archival palette.
- Updated `src/lib/firebase.ts` and `firestore.rules` (`chatLead()`) so **both** `zillaswheelsndeals@gmail.com` and `thewhisperafterdark@gmail.com` have full verified admin and DM oversight access.
