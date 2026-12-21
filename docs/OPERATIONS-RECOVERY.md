# ChestCo. After Dark — operations and recovery runbook

Last reviewed: 2026-12-21. This document describes repository procedures, not a claim that live Firebase accounts have been tested.

## Production baseline

- GitHub repository: `ZillasDaVinci/Chestco-After-Dark`; release branch: `main`.
- Static host: GitHub Pages, `https://zillasdavinci.github.io/Chestco-After-Dark/`.
- Public domain: `chestcoafterdark.com` (domain forwarding; verify forwarding separately).
- Keep Firebase authentication, Firestore rules, Cloudflare Worker, PWA, podcasts and archive assets intact.
- Do not commit API tokens, service-account keys, user profiles, chat transcripts or Firebase exports.
- Preserve the zero-additional-cost deployment architecture.

## Daily launch check

1. Review the most recent **Deploy to GitHub Pages** GitHub Actions run. Confirm build, deploy and browser-certification jobs passed, including exact revision identity on the published release and public smoke tests. Check the `release-certification.json` artifact for build gate evidence.
2. Open the public homepage, a case page, the podcast feed, and the installed PWA. Check images and navigation.
3. In a verified administrator session, confirm the admin dashboard loads. In a separate ordinary verified account, confirm chat cannot perform admin actions.
4. Check Cloudflare Worker availability and analytics in the authorized dashboard. A static GitHub Pages check cannot prove these integrations are operational.
5. If an incident occurs, capture the run URL, commit SHA, affected route, time, and redacted browser error.

## Incident triage

- **Build failed:** inspect the first failing step; fix the underlying source or test and push a new commit. Do not bypass security checks to obtain a green run.
- **Build passed, deploy failed:** inspect the Pages deploy step and post-deploy smoke-test output separately. A failed smoke test does not necessarily mean the Pages upload failed.
- **Chat access denied:** verify the account's email verification, Firebase project/database configuration, Firestore rules deployment, profile username and room permissions. Never weaken rules to hide an authorization error.
- **Admin access denied:** verify the administrator's email verification and trusted admin registry. Do not grant admin rights from a browser-side flag.
- **Images appear stale:** check the current PWA service worker and versioned caches. Prefer the app's update/refresh control; do not wipe user storage or sign-in sessions.
- **Podcast or SEO page missing:** inspect generated `dist` artifacts and the production validation report before changing source data.

## Recovery and rollback

1. Identify the last known good commit and successful Pages workflow run.
2. Preserve the current failing run logs and validation artifacts before changing code.
3. Prefer a corrective commit. For urgent rollback, revert only the offending commit(s) through a reviewed GitHub change, then wait for the normal CI and Pages deployment to pass.
4. Recheck the homepage, PWA, case pages, chat and admin permissions after recovery.
5. Never restore private Firebase data from the public archive backup. Public archive snapshots and Firestore database backups are different systems.

## Backups and data handling

- The deploy workflow retains a public archive artifact when generated; check that the artifact exists and is usable rather than assuming retention equals successful backup.
- Git history preserves tracked source files; GitHub Actions artifacts are temporary and are not a substitute for durable private database backups.
- Firebase Auth accounts, user profiles, moderation records and chat messages are **not** backed up by the GitHub Pages archive artifact.
- Any private Firebase export requires an explicitly approved, access-controlled destination and a documented retention policy. Do not create public exports or silently enable paid services.
- Restrict access to logs and avoid collecting personal information in analytics.

## Launch exit criteria

- Latest build, deployment and browser-certification jobs pass.
- Public health checks confirm the published commit matches the checked-out revision.
- Review the production-validation artifact and [Batch 18 certification checklist](BATCH-18-CERTIFICATION.md).
- Real administrator and ordinary-user sessions are tested without privilege leakage.
- PWA installation/update and offline behavior are tested on an actual phone.
- Recovery procedure and responsible owner are identified.
