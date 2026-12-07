# Security Specification — Dasbor Media Sosial BRIN

## 1. Data Invariants
1. **Exclusive Owner Write Authority**: Only `adipurwa.muslich@gmail.com` with `request.auth.token.email_verified == true` holds `isOwner()` privileges to write `/dashboardState/shared`, `/passwordMeta/owner`, and `/passwordVault/{hashId}`.
2. **Public Read-Only Access Without Login or Password**: Any visitor (authenticated or anonymous) may `get` the exact non-PII document `/dashboardState/shared` (`allow list: if false`) so they immediately see the owner's latest verified sentiments, crisis dismissals, and edited narratives in read-only mode.
3. **Zero PII in Publicly Readable Documents**: `/dashboardState/shared` stores no email addresses or user PII; `updatedBy` is constrained to a non-PII label (`<= 80` chars, e.g. `'Pemilik Dasbor BRIN'`).
4. **No Non-Owner Writes Anywhere**: Non-owners (whether anonymous or signed in with any other Google account) are strictly denied all `create`, `update`, and `delete` operations across every Firestore path.
5. **Owner Credential Isolation**: `/passwordMeta/owner` and `/passwordVault/{hashId}` are readable and writable exclusively by `isOwner()`.
6. **Strict Schemas & Boundaries**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly`), string length bounds, ID regex (`^[a-zA-Z0-9_\-]+$`), map bounds, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Anonymous Write to `/dashboardState/shared`**: Anonymous request tries `create` or `update` on `/dashboardState/shared`.
2. **Non-Owner Signed-In Write to `/dashboardState/shared`**: Authenticated user (`other@gmail.com`) tries `update` on `/dashboardState/shared`.
3. **Unverified Email Owner Spoof**: `auth.token.email == 'adipurwa.muslich@gmail.com'` with `email_verified == false` tries to write `/dashboardState/shared`.
4. **Unverified Email Admin Spoof on Password Vault**: `auth.token.email == 'adipurwa.muslich@gmail.com'` with `email_verified == false` tries to write `/passwordMeta/owner`.
5. **List Enumeration on `/dashboardState`**: Anonymous or non-owner user attempts `list` on `/dashboardState`.
6. **Read Other Doc ID in `/dashboardState`**: Visitor attempts `get` on `/dashboardState/private` instead of `shared`.
7. **Non-Owner Read of `/passwordMeta/owner`**: Non-owner attempts `get` or `list` on `/passwordMeta`.
8. **Non-Owner Read/List of `/passwordVault`**: Non-owner attempts `get` or `list` on `/passwordVault`.
9. **Legacy Collection Access (`/accessMembers` & `/accessRequests`)**: Any read or write on legacy `/accessMembers/{uid}` or `/accessRequests/{uid}` is denied by default-deny.
10. **Shadow Ghost Field Injection**: Owner payload to `/dashboardState/shared` or `/passwordMeta/owner` includes an extra undeclared field (`ghost: true`).
11. **Timestamp Forgery**: Write payload uses a client-forged `updatedAt` instead of `request.time`.
12. **ID Poisoning**: Write or get targets an invalid doc ID (`bad..id$poison` or `>128` chars).
