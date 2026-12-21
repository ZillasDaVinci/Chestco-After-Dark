# Batch 18 — production release certification

Reviewed 2026-12-21. This is a project engineering release checklist, not an external security certification.

## Verified pre-Batch-18 baseline

- Main revision: `cb8248b9e77753eb9ef71205e3c3fd21744d18e2`.
- [Pages workflow #258](https://github.com/ZillasDaVinci/Chestco-After-Dark/actions/runs/50836837651): build, deployment and eight public HTTP checks passed.
- Production validation: 90 sitemap pages, no reported static validation errors.
- Archive: 46 published cases, 27 represented municipalities, 73 in the directory, 361 narrated sections, 722 ready MP3 recordings and 46 assembled podcast episodes.
- Production dependency audit reported zero vulnerabilities at the time of that run.
- Startup JavaScript: 338,733 gzip bytes against an advisory 350,000-byte target (96.8% of target).
- Actions confirmed the production-validation and public-archive-backup artifacts were uploaded.
- A live desktop browser rendered the custom-domain launch screen, entered the archive, opened CADA-0001, and opened After Dark Live as a guest. The guest saw the Google sign-in requirement and no chat send control. This is a limited public UI observation, not a live Firestore authorization test.

## Release evidence added in Batch 18

The deployment workflow now runs a regression suite for release evidence and public response validation; generates `release-certification.json` in its existing production-validation artifact; rejects missing dependency-audit evidence and high or critical production audit findings; verifies that the published release metadata matches the exact checkout; tests canonical destinations, both RSS feeds, archive index, PWA and public landing pages; and runs actual public rendered Chromium desktop and simulated Android checks after deploy. The existing scheduled browser workflow retains the full Chromium and WebKit matrix. The 350 KB gzip target stays advisory; it is measured and flagged rather than becoming a new hard limit.

A green **build** certificate is not a complete production certificate. Verify the **deploy** job, its exact-commit smoke checks, and the **browser-certification** job before calling the automated release checks complete. A failed post-deploy check requires incident triage: it does not necessarily undo the Pages deployment. For rollback use [the operations runbook](OPERATIONS-RECOVERY.md).

## Manual launch sign-off (not implied by static tests)

- [ ] Verified administrator account and independent verified non-admin account: confirm authorized capabilities, chat sends/reads, moderation and access denial.
- [ ] Verify the deployed Firestore rules match the reviewed repository rules; an emulator or static check is not proof of live configuration.
- [ ] Verify the live Cloudflare Worker integration and authorized analytics; do not export tokens or private data.
- [ ] Install, relaunch, update and test offline mode on a physical mobile device. Simulated mobile browser dimensions are not an installed PWA test.
- [ ] Confirm each current live camera provider and device-camera gameplay on a real device; do not turn a third-party camera outage into an automatic public archive deployment failure.
- [ ] Review outstanding privacy/retention/account deletion policy and owner-deferred integrations separately. Never put private profiles or chat transcripts into public artifacts.

No production application design, archive content, authentication rules, Cloudflare configuration or subscription settings were changed by this certification work.
