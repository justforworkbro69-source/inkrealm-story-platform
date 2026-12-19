# INKREALM — Schema synchronisation runbook

## Current state

- `zite.schema.json` declares **53 tables**: the original 47 plus 6 new tables (`Guilds`, `Guild Members`, `Guild Moderators`, `Guild Post Reactions`, `Genre Catalogue`, `InkDrops Transactions`) and additive fields on existing tables (`Reader Profiles`, `Platform Announcements`, `Guild Hall Posts`, `Platform Reports`, `Stories`).
- `.zite/db.ts` and each app's `.zite/` typings are regenerated from that schema (`npx zitejs generate`).
- **Sync status is per-environment and changes over time.** At the time this runbook was written, `zitejs sync` had not been run against the live database (it requires the schema sync token). Do not rely on this line as current state — the authoritative check is the runtime probe `hasCapability('<name>')` in `apps/inkrealm-read-create/src/lib/platform-core.server.ts`, and every dependent UI reports an honest "Schema sync required" state until the tables exist. No JSON-document fallback is written into existing tables.

## How the code behaves before sync

Every server handler that touches a new table or field first checks `hasCapability('<name>')` (in `apps/inkrealm-read-create/src/lib/platform-core.server.ts`), which probes the table once per process and caches the result. When the table is missing the handler returns a precise, honest "not synced yet" state — either `{ synced: false, message: … }` for list endpoints or a typed `ZiteError('CONFLICT', …)` carrying `SCHEMA_SYNC_REQUIRED` for writes. No partial writes happen.

UI surfaces that depend on unsynced tables (Guild Hall, Guilds and Supervision, Genre catalogue editing, announcement scheduling fields) render a "Schema sync required" notice instead of failing silently.

## Running the sync (when the token is available)

```bash
# 1. Confirm the schema file is the reviewed version
git log -1 -- zite.schema.json

# 2. Sync the workspace schema to the remote database (needs the sync token)
npx zitejs sync

# 3. Regenerate local typings for every app and automation
npx zitejs generate

# 4. Re-verify
npx tsc -p apps/inkrealm-read-create/tsconfig.app.json --noEmit
npx tsc -p apps/inkrealm-writer-s-studio/tsconfig.app.json --noEmit
cd apps/inkrealm-read-create && npx vite build
node scripts/verify-platform-upgrade-logic.mjs
```

## What becomes active after sync

| Table | Feature it unlocks |
| --- | --- |
| `Guilds`, `Guild Members`, `Guild Moderators`, `Guild Post Reactions` | Guild Hall (discovery, membership, preferences, feed, reactions, reports), Guilds and Supervision admin page, create-your-guild (10 InkDrops). |
| `Genre Catalogue` | Database-backed genre catalogue: admin add / rename / deactivate / merge; seeded from the built-in map via "Seed defaults". |
| `InkDrops Transactions` | InkDrops ledger view (debit entries written when a guild is created). |
| Additive fields on `Reader Profiles` | Member ID, cover image, privacy settings, `lastActiveAt`, extended profile save. |
| Additive fields on `Platform Announcements` | Category, priority, image, action button, start time, pinned, audience targets, scheduled lifecycle. |
| Additive fields on `Guild Hall Posts` / `Platform Reports` | Guild-scoped posts, post images/pin/category; Guild / Guild Post / Guild Reply report targets. |
| `Stories.primaryGenre` | Explicit primary genre on story submission. |

## Features that work **without** the sync

- The built-in genre catalogue (drives submission picker, Reader discovery filters, search and Studio — the DB table is optional).
- Reader Night default, reader settings, Member Profile (existing fields), Member ID issuance on existing `Reader Profiles` once its field is synced — until then Member IDs are reported as "pending sync".
- Publishing workflow (story + first chapter approval, auto-publish, Recommend) — unchanged and independent of the new schema.
- Announcements using existing fields.
- Writer's Studio redesign.
