# Security Specification — Chestco. After Dark

## Data Invariants
1. **Default Deny**: All unmatched paths are denied read and write access.
2. **Public Archive Integrity**: Only `caseFiles` with `workflowStage == 'Published'` are publicly readable; unpublished drafts and `researchDrafts` require verified admin identity.
3. **Moderation Queue Gate**: Community `submissions` can only be created with `status == 'Pending'` and `submitterUid == request.auth.uid` by a verified signed-in user. No non-admin can approve, publish, or read another user's submission.
4. **PII Isolation**: User profiles (`/users/{userId}`) and subcollections (`savedCases`, `history`) are readable and writable only by the owning UID or verified admin.
5. **No Self-Assigned Admin**: `/admins/{uid}` is strictly read-only to the owner/admin; clients cannot grant themselves admin access.
6. **Temporal & ID Integrity**: Document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars), every string has a length bound, and `createdAt`/`updatedAt` must equal `request.time`.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/caseFiles/cada-9999`
2. Authenticated non-admin creating a published case file (`workflowStage: 'Published'`)
3. User creating a submission with `status: 'Approved'` to bypass moderation
4. User creating a submission with another user's `submitterUid`
5. User spoofing admin email with `email_verified: false`
6. Non-owner reading `/users/other-uid` profile email
7. User injecting shadow field `isVerified: true` on submission update
8. User injecting oversized 50KB description into `submissions`
9. User mutating `submitterUid` or `createdAt` during an update
10. Non-admin listing `/researchDrafts`
11. Client attempting to write `/admins/my-uid`
12. Invalid path variable ID containing spaces/symbols (`/submissions/bad$id!!`)
