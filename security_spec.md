# Vayonex Owner View Security Specification

## 1. Data Invariants
1. **Owner/Admin Authority**: Only verified `shambhukumarsingh682@gmail.com` (`email_verified == true`) or UIDs present in `/admins/{uid}` have Owner/Admin privileges.
2. **PII Isolation**: `/locationCheckins/{userId}` contains `email`, `displayName`, and exact GPS coordinates. A signed-in user can ONLY read/write their own `{userId}` document (`userId == request.auth.uid`). Listing all check-ins is strictly restricted to verified Owners/Admins.
3. **Master Gate on Subcollections**: `/locationCheckins/{userId}/history/{entryId}` cannot be created unless the parent `/locationCheckins/{userId}` document exists.
4. **Immutability & Server Timestamps**: `userId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Strict Schema & Bounds**: No extra shadow keys allowed; all strings enforce `.size()` bounds matching `firebase-blueprint.json`; coordinates enforce `-90 <= latitude <= 90` and `-180 <= longitude <= 180`.
6. **Admin-Only Global Config**: Only verified Owners/Admins can create/update/delete `/appSettings/ownerConfig` or `/admins/{adminId}`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read of check-ins**: `GET /locationCheckins/user123` with `auth: null`.
2. **Cross-user PII peek**: `GET /locationCheckins/victimUid` as regular user `attackerUid`.
3. **Unauthorized collection scrape**: `LIST /locationCheckins` as regular user without owner filter.
4. **Identity spoofing on create**: `CREATE /locationCheckins/victimUid` as `attackerUid` with `userId: "victimUid"`.
5. **Email spoofing for admin**: `LIST /locationCheckins` with `token.email: "shambhukumarsingh682@gmail.com"` and `email_verified: false`.
6. **Shadow field injection**: `CREATE /locationCheckins/attackerUid` with extra field `isAdmin: true`.
7. **Coordinate poisoning**: `CREATE /locationCheckins/attackerUid` with `latitude: 999`.
8. **String resource exhaustion**: `UPDATE /locationCheckins/attackerUid` with `label` > 160 chars.
9. **Immutable timestamp tampering**: `UPDATE /locationCheckins/attackerUid` modifying `createdAt` or setting fake client `updatedAt`.
10. **Orphaned history write**: `CREATE /locationCheckins/attackerUid/history/h1` when parent `/locationCheckins/attackerUid` does not exist.
11. **Non-owner global settings tamper**: `UPDATE /appSettings/ownerConfig` as regular user.
12. **Self-promotion to admin**: `CREATE /admins/attackerUid` as regular user.
