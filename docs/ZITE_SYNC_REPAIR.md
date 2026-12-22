# Zite ↔ GitHub sync repair — audit and plan (issue #41)

Status: **COMPLETE — sync resumed.** History repair executed (owner-approved),
Zite's live-generated schema restored at the tip, and Zite's own sync process
consumed the repaired history and pushed its `Merge GitHub into Zite` commit
(`5727a34`, 2026-12-22). `Zite: Import = success` on the restored content
(`b89dedb`) and `Zite: Build apps = success` on Zite's merged state. Awaiting
only the owner's visual confirmation in the Zite UI before closing #41; the
`ZITE_DB_TOKEN`-driven `npx zitejs sync` re-confirmation remains optional
hardening.

## 1. Commit audit — `9a78c6d..main` (Zite sync base → current main)

Exactly **five** commits in the sync range touch Zite-owned generated files
(`zite.schema.json`, `.zite/`). Everything else in the range is code-only.

| # | Commit | Date | Schema state after | Provenance | Verdict |
|---|--------|------|--------------------|------------|---------|
| 1 | `426173c` Merge PR #40: Admin and staff authority upgrade | 2026-12-18 | **55 tables** (+ .zite/db.ts +313) | hand-authored schema in the PR | ❌ unsupported |
| 2 | `024bccf` Restore Zite-generated database schema after PR #40 | 2026-12-18 | **47 tables** | hand restore (`git checkout` of an older file) | ❌ unsupported (reported blocker) |
| 3 | `a7fb144` Undo unintended Zite schema rewrite; restore PR #40 schema IDs | 2026-12-18 | **55 tables** | hand restore of PR #40 IDs | ❌ unsupported (current reported blocker) |
| 4 | `6fb1e33` Scale pagination … sync invite designation to schema … | 2026-12-19 | 55 tables + `inviteDesignation` field (`fInkDsgnA01`) | +9 schema lines / +2 db.ts lines; attribution unverified | ⚠️ treat as unsupported until proven |
| 5 | `0e67520` Undo the zite.schema.json change so Zite's GitHub sync can resume | 2026-12-19 | **47 tables** + residual options | hand repair (`checkout` + `zitejs generate`) | ❌ unsupported |

## 2. Residual delta at current main vs the sync base `9a78c6d` — RESOLVED

- `zite.schema.json`: **+15 lines** — select-option additions with
  platform-generated-looking IDs (`99rv` "Scifi", `5cej` "romance", `sevG`
  "tragedy" + colour values) on the genre/tag select fields.
- `.zite/db.ts`: **8 lines** — the matching widened union literals (all unions
  already end in `| string`, so removing these literals is type-safe).
- The `inviteDesignation` field that commit 4 introduced is **not** in the
  current schema (commit 5 removed it again).

**Resolution (2026-12-20):** the Zite: Import check validates content against
Zite's generation from the live database. The check passed on `c094e4e`'s
content (base + residual) and failed on the base-only rewrite tip — proving
the residual select options ARE part of Zite's live generation. The residual
was therefore restored at the tip in a `zite-sync-generated` commit, exactly
as the check's remediation prescribed ("Undo the change and push").

## 3. Deferred additive field (required repair #5 documentation)

- **`platformInvitations.inviteDesignation`** (id `fInkDsgnA01`, "Invite
  Designation") — stores the exact staff designation of an invitation.
  Runtime code (`stories.functions.ts`) degrades safely without it:
  writes go through `createWithOptionalFields`, reads through `optionalField`
  with a recorded audit-trail fallback (`Designation: …` in
  `moderationAndAudit.decisionNotes`). **No faked persistence, no table
  created.** If the column is wanted, it needs explicit approval in the Zite
  workspace first; then `npx zitejs sync` + `npx zitejs generate` bring it to
  GitHub in a `zite-sync-generated` commit.

## 4. Repair plan

### Step 0 — try Zite's own sync-point recovery first (zero risk, owner action)
In the Zite UI, look for a "re-sync / reset sync point / accept current
repository state" option for the GitHub connection and run the sync **once**.
If Zite advances past `0e67520`, skip to Step 3 (round-trip verification).
Do not click retry repeatedly.

### Step 1 — live-database verification (`ZITE_DB_TOKEN` required)
Run `npx zitejs sync` + `npx zitejs generate` against the **live** workspace
and record the exact diff:

- Does the live database contain the residual select options of §2?
- Does it contain `inviteDesignation`?
- Are all IDs in `zite.schema.json` identical to live?

This settles whether the residual +15 lines are live-supported content that a
post-repair sync will re-land (legitimately), or stale hand content to drop.

### Step 2 — history repair (PREPARED; executes only on explicit owner approval)
Because Zite replays commits sequentially from `9a78c6d` and rejects every
GitHub-originated change to generated files **regardless of content** (evidence:
it blocked on `024bccf` even though that commit restored the live-matching
47-table content), forward-only fixes cannot work.

Prepared replacement graph ("Variant A", strict):

- Rebuild the range so the five commits of §1 carry the **`9a78c6d` versions of
  `zite.schema.json` / `.zite/db.ts` unchanged** (their code hunks stay
  byte-identical).
- Consequence: the replay range contains **zero** generated-file changes;
  commits at or before `9a78c6d` keep their SHAs, so Zite's "last successful
  sync `9a78c6d`" pointer stays valid and the replay continues cleanly.
- Final tree difference vs today's main: exactly the residual §2 delta
  (15 schema lines / 8 db.ts lines) — app code byte-identical, unions remain
  `| string`-widened so type-checking is unaffected. The §2 options re-land
  afterwards via the Step-1-verified `zite-sync-generated` sync commit if the
  live database has them.
- Verification before any force-push: `git diff old-main new-main` shows only
  `zite.schema.json` + `.zite/db.ts`; the full battery (typecheck, lint, 13
  verify scripts, both builds) runs green on the replacement; the SHA mapping
  and bundle are reviewed here first.

Safety (from issue #41): no reset, no force-push, no database object changes
until the owner has reviewed the replacement graph and approved. The approval
is recorded in issue #41 before execution.

### Step 3 — round-trip verification (required repair #9)
1. Zite → GitHub sync succeeds past the former blocker.
2. A normal code-only GitHub commit syncs back into Zite.
3. A `zite-sync-generated` schema commit round-trips.
4. Live UI confirms; issue #41 closes with links to the verification.

## 5. Recurrence guard (required repair #7) — shipped

- `scripts/verify-generated-file-provenance.mjs` — CI fails any PR that changes
  `zite.schema.json` / `.zite/` without the `zite-sync-generated` marker.
- CI drift gate (`npx zitejs generate` + `git diff --exit-code`) unchanged.
- `CONTRIBUTING.md` documents the ownership rule and the workflow.
