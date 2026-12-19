# Chestco. After Dark

**Where History Meets the Unknown.**

A source-grounded digital archive of documented historical mysteries, haunted history, and folklore exclusively across **Chester County, Pennsylvania** — built for the `@chestcoafterdark` brand.

## Environment Variables

Configure these in **Settings > Secrets** (or `.env` for local self-hosting):

- `GEMINI_API_KEY` — Server-side API key powering **The Archivist**, automated grounded research drafts, OCR document scan transcription, and TikTok narration scripts. Never exposed to browser code.
- `APP_URL` — Public URL where the app is hosted.
- `PORT` — Optional server port (defaults to `3000`).

## Local Development & Production Build

```bash
npm install
npm run dev      # Starts Express + Vite middleware server on port 3000
npm run lint     # Type-checks TypeScript
npm run build    # Builds Vite frontend into dist/ and bundles server.js
npm start        # Runs production Express server
```

## Firebase Configuration

- Provisioned with **Firebase Authentication** (Google Sign-In) and **Cloud Firestore** (Enterprise edition) configured in `firebase-applet-config.json`.
- Security rules live in `firestore.rules` (validated with `@firebase/eslint-plugin-security-rules`) and enforce:
  - Public read only for published archive records.
  - Private moderation queues for community `submissions` and reader `corrections`.
  - Admin-only `researchDrafts` and editorial controls (`thewhisperafterdark@gmail.com`, verified email required, or UID in `/admins/{uid}`).
  - Strict owner/admin isolation for `/users/{userId}` profiles, saved bookmarks, and reading history.
- Admins can click **Sync Seed Cases to Firestore** inside the Admin Dashboard to mirror the flagship launch records into Cloud Firestore, and export portable **JSON** or **CSV** backups anytime.

## Future Mobile App Packaging (Capacitor — Android & iOS)

This Vite + React SPA is PWA-ready and structured for Capacitor packaging:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Chestco After Dark" "com.chestcoafterdark.archive" --web-dir dist
npm run build
npx cap add android
npx cap add ios
npx cap sync
```

Note: When packaging as a native app, host the `/api/*` backend (`server.js`) separately on HTTPS and point API calls to that origin.

## External Permissions & Cost Notes

- **OpenStreetMap / CartoDB Dark Matter Tiles**: Free map tiles used in Leaflet (no paid Google Maps key required).
- **Firebase Free Tier**: Daily Enterprise free-tier caps apply. Review Firestore usage before heavy traffic scaling.
- **Gemini API**: Server-side calls use `gemini-helium`. No paid services are enabled automatically.
