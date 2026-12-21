# Batch 19 — Private messaging deployment and data handling

## User experience
Profile → Investigator Messenger. A verified user with a saved valid username can acknowledge the privacy notice and enable messaging; enabling makes only the chosen username, avatar, cosmetic investigator badges calculated the same way as community chat, and verified Lead Investigator designation discoverable in the messaging directory. Accounts can disable discovery and new messages without losing access to retained records. Inbox and Sent are distinct, with per-user archive, starred and trash state, explicit private drafts, username search, block/unblock, message reporting and replies. The unread count reflects loaded messages, not an unbounded count.

Admin Dashboard → Communications Oversight. Only the existing verified Lead Investigator identity can open a five-minute oversight window by creating an immutable reasoned audit event. The center pages through retained direct messages, existing public chat rooms, reports and the oversight journal. Search and local-date filters operate on loaded records; users can load additional pages. Moderation suspensions, restoration and report resolution are recorded with a reason. Other administrators cannot read private direct messages unless they are actual participants.

## Data model
- `dmDirectory/{uid}`: opt-in directory; cosmetic badges are not authorization claims; never includes an email address, private profile or message body.
- `directMessages/{id}`: immutable sent record, only participant reads or a valid Lead Investigator oversight session; no public read.
- `dmAccounts/{uid}/mail/{id}`: participant-owned metadata and folder/read/star state; written atomically with the sent message.
- `dmAccounts/{uid}/drafts/{id}`: owner-only unsent drafts, inaccessible to oversight.
- `dmAccounts/{uid}/blocks/{peerUid}`: per-user block list; both directions enforced at send.
- `dmRate/{uid}`: three-second backend send rate limit.
- `dmReports/{id}`, `dmSuspensions/{uid}`: participant reports and Lead Investigator moderation.
- `dmOversightSessions/{uid}`, `dmOversightAudit/{id}`: time-limited access windows and immutable reasoned access/moderation evidence.

No message content is included in site analytics, URLs, public backups or public artifacts. Server-side retention/purge and account-deletion policies still need owner review; the interface explicitly discloses that Trash is per-account and does not delete retained sent records. Sent direct messages are not end-to-end encrypted. Oversight audit records are session-level, not a record of every individual document read within a session. Existing community logs can only show retained records; messages already purged cannot be recovered.

## Release and live rules activation
1. The dedicated Private messaging security validation action compiles the app and runs isolated Firestore Emulator security assertions against the actual checked-in `firestore.rules`, using synthetic identities only. It does not connect to or write production data.
2. Deploy the normal GitHub Pages build only after validation passes.
3. Publish the checked-in rules to the exact existing Firebase project and named Firestore database configured in `firebase-applet-config.json`. Preserve unrelated existing rules; do not deploy to a new Firebase project or the wrong database. Confirm current live rules match the intended baseline before publishing. Use an authorized Firebase connection or console session. Never paste service-account credentials into GitHub or the chat. A repository commit or Pages deployment alone does not publish Firebase security rules.
4. Verify with two consenting verified accounts and the Lead Investigator that each participant sees their messages, ordinary third parties cannot read them, drafts stay private, block and suspension deny sends, and admin oversight is logged. Do not use real private messages in test artifacts.
5. The UI fails closed if the new rules are not active; users will see the service is unavailable rather than falsely appearing to send messages. No additional paid service is required by the implementation; Firestore's existing usage quotas still apply.

No change to Firebase authentication, the public archive, Cloudflare Worker, public GitHub Pages hosting, or existing community chat data retention is intended.
