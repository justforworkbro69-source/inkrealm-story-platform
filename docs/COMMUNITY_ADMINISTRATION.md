# INKREALM Community Administration (Inkwells · Guild Hall Community · Admin Control Center)

One community system, three interfaces, one set of records.

| Interface | Audience | Where |
|---|---|---|
| Inkwells | Readers | Read & Create → Guild (`/?inkwell=<id>`) |
| Guild Hall Community | Staff | Admin Control Center → Guilds & Community → *Guild Hall* tab |
| Community administration | Owner, Co-owner, permitted staff | `/admin` → Guilds & Community; also `/administrator` and `/supermoderator` |

## Tables (live Zite database)

No schema changes were needed in batch 2. Tables used:

- **Guilds** — name, slug, category, description, rules, banner (+ focal X/Y), emblem, status (`Active` / `Suspended` / `Archived`), official, featured, creatorUserId, memberCount, postCount, introQuestions, lastActivityAt.
- **Guild Members** — membershipKey (`<guildId>:<userId>`, unique by upsert), role (`Leader` / `Moderator` / `Member`), status (`Active` / `Suspended` / `Removed`).
- **Guild Moderators** — per-Inkwell moderator assignments (moderatorActive).
- **Guild Hall Posts / Guild Hall Replies / Guild Post Reactions** — discussions, announcements, events.
- **Platform Reports** — targetType `Guild` / `Guild Post` / `Guild Reply`; `targetUrl` carries `inkwell=<guildId>`; status `New` → `Under Investigation` → `Escalated` → `Resolved` / `Dismissed`.
- **Moderation and Audit** — community audit trail: `targetType = 'Guild'`, `targetId = guildId`, `reasonAndEvidence = action`, `decisionNotes = JSON {notes, actorId, at, reportId?, changes?, affectedUserId?}`, `reviewedBy = actor`. Community code only ever creates these rows.
- **InkDrops Transactions** — founding debits (10 InkDrops) keyed by `idempotencyKey`, linked by `referenceGuildId`.

## Permissions (existing Platform Roles + permission catalogue)

Two permissions were added to the shared catalogue (`packages/components/platform/permissions.ts`):

- `guild.manage_communities` (sensitive) — edit any Inkwell, images, leaders, featured/official, suspend/restore/archive.
- `guild.view_audit` (sensitive) — read the community audit log.

| Capability | Owner | Co-owner | Secondary Admin | Supermoderator | Moderator | Community Leader |
|---|---|---|---|---|---|---|
| Dashboard & directory | all | all | assigned Inkwells (all with grant) | all | assigned | own Inkwell (in Inkwells) |
| Edit details, banner, emblem | ✓ | ✓ | with `guild.manage_communities` | – | – | own Inkwell |
| Official status | ✓ | ✓ | – | – | – | – |
| Suspend / restore | ✓ | ✓ | with grant | ✓ | – | – |
| Archive / un-archive | ✓ | ✓ | with grant | – | – | – |
| Leaders | ✓ | ✓ | with grant | – | – | own Inkwell |
| Assign moderators | ✓ | ✓ | with grant | ✓ | – | own Inkwell |
| Reports | ✓ | ✓ | assigned scope | all | assigned scope | own Inkwell |
| Escalate | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Audit log | ✓ | ✓ | with `guild.view_audit` | with grant | – | – |
| InkDrops monitoring | ✓ | ✓ | – | – | – | – |

Secondary Admins no longer receive blanket supervision of every Inkwell through the Admin role family; they get what they are granted.
Self-promotion is blocked (no one but Owner/Co-owner can change their own moderator or leader role), and a founder's leadership cannot be revoked.

## Server functions

`apps/inkrealm-read-create/src/lib/community-admin.functions.ts`: `getCommunityAdminAccess`, `getCommunityAdminOverview`, `listCommunitiesAdmin`, `getCommunityAdminDetail`, `adminUpdateCommunity`, `adminSetCommunityLeader`, `adminModerateCommunityPost`, `listCommunityReports`, `getCommunityReportDetail`, `decideCommunityReport`, `listCommunityAudit`, `listCommunityInkDrops`.

Existing functions re-gated in `guild.functions.ts`: `listGuildsForSupervision`, `adminCreateOfficialGuild`, `adminSetGuildStatus`, `adminSetGuildFeatured`, `adminAssignGuildModerator`, `getGuildModerationContext`.

## Verification

- `node scripts/verify-community-admin.mjs` — static guard checks.
- `node scripts/verify-platform-upgrade-logic.mjs` — permission unit checks.
