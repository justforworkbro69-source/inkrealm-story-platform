# INKREALM — Story Platform

INKREALM is a shared reading and publishing platform: one account, one canonical
Stories/Chapters database, a public reader experience, an author workspace, and
protected Owner/Admin/Moderator staff portals. It runs on the Zite runtime
(`zitejs`) with TanStack Start/React on Cloudflare.

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/inkrealm-read-create` | The main app: reader catalogue, chapter reading, Inkwells (story-circle community), Writer's Studio bridge, admin/staff portals, invites, support, announcements. |
| `apps/inkrealm-writer-s-studio` | Writer's Studio app: novel workspace, chapter publishing/scheduling, manuscript upload, EPUB export, studio analytics. |
| `automations/inkrealm-scheduled-chapter-publishing` | Scheduled automation: publishes due scheduled chapters, expires account restrictions and announcements. |
| `packages/components` | Shared UI kit, theme, charts, markdown renderer, and the pure platform logic modules (`platform/permissions.ts`, `platform/guilds.ts`, `platform/inkdrops.ts`, `platform/member-id.ts`, `genres/catalogue.ts`, …). |
| `scripts/verify-*.mjs` | Regression checks run by CI (see Verification). |
| `zite.schema.json` | The database schema (53 tables). See `docs/schema-sync-runbook.md` before editing. |
| `docs/` | Runbooks and audits (auth/sign-in, schema sync, staff/admin upgrades). |
| `FEATURE_COVERAGE.md` | Product checklist and feature roadmap. |

## Prerequisites

- Node.js 22 and npm
- A Zite workspace with the database schema synced (`docs/schema-sync-runbook.md`)

## Setup and common commands

```bash
npm ci --legacy-peer-deps        # install the locked dependency tree

npm run dev --workspace=@project/inkrealm-read-create        # run the main app
npm run dev --workspace=@project/inkrealm-writer-s-studio     # run Writer's Studio

npm run build --workspace=@project/inkrealm-read-create       # production build
npm run build --workspace=@project/inkrealm-writer-s-studio

npm run typecheck --workspace=@project/inkrealm-read-create   # zitejs check (needs: npm i -g @typescript/native-preview)
```

## Verification (what CI runs)

CI (`.github/workflows/ci.yml`) runs every step below on each PR, and so should you
before pushing changes to server functions, permissions or shared platform logic:

```bash
node scripts/verify-owner-dashboard-pages.mjs       # Owner/Co-owner dashboard wiring
node scripts/verify-platform-authority.mjs          # role hierarchy, invites, staff-directory privacy
node scripts/verify-phase-2-author-workflow.mjs      # author submission workflow
node scripts/verify-publish-review-controls.mjs      # publish/schedule buttons + submit-before-publish notice
node scripts/verify-reader-and-profiles.mjs          # professional reader shell + readable profile pages
node scripts/verify-platform-upgrade-logic.mjs       # pure-logic suite (permissions, guilds, InkDrops, member IDs, genres, announcements) — run this after changing packages/components/platform
node scripts/verify-server-imports.mjs               # guards *.functions.ts against server-only imports leaking into client bundles
node scripts/verify-critical-handlers.mjs             # regression locks for the security/scaling fixes (URL safety, pagination, claim races, invite handling)
node scripts/verify-zite-sync.mjs                     # Zite sync invariants (schema integrity, generated accessors, env vars, unique RPC names)
npx zitejs generate && git diff --exit-code -- zite.schema.json .zite/   # generated files must match the schema exactly
npm run lint                                          # ESLint: errors fail CI; warnings ratchet existing style debt
```

plus the three type-checks and the two production builds. Application
tsconfig files enable `strict: true` (`noImplicitAny: false` against the dynamic
SDK). There is no unit-test framework in this workspace yet;
`verify-platform-upgrade-logic.mjs` is the de-facto test suite for the pure logic
modules and asserts real behaviour (transpiled with esbuild and executed).

## Environment variables

Declared in `zite.config.json` (`envVars`); configure them as workspace Secrets:

| Variable | Purpose |
| --- | --- |
| `ZITE_APP_URL` | Public base URL used in emails, notifications and invite links. |
| `ZITE_INKREALM_OWNER_EMAILS` | Allowlist (comma/semicolon/newline-separated) of emails that may claim the bootstrap Platform Owner role. |
| `ZITE_INKREALM_OWNER_EMAIL` | Single owner email for role verification. |
| `ZITE_INKREALM_COOWNER_EMAIL` | Configured Co-owner sign-in email. |
| `ZITE_INKREALM_COONWER_EMAIL` | Legacy misspelled fallback for the Co-owner secret (kept for compatibility; prefer the correctly spelled one). |
| `ZITE_INKREALM_OWNER_TRANSFER_SECRET` | Confirmation secret required to transfer Platform Ownership. |

## Authentication

INKREALM uses Zite managed authentication (`/auth/*`) as the single sign-in
authority for both apps. Server functions re-check every privileged role from
the database; nothing trusts client state. See `docs/auth-signin-runbook.md`
for the session model and its known limitations (no cross-device session
revocation).

## Schema changes

`zite.schema.json` is the source of truth; `.zite/db.ts` and each app's `.zite/`
typings are regenerated with `npx zitejs generate`, and the remote database is
updated with `npx zitejs sync` (needs the sync token). Handlers that touch
tables which may not be synced yet probe with `hasCapability()` and return an
honest "schema sync required" state instead of failing partially. Full
procedure and current-state caveats: `docs/schema-sync-runbook.md`.

## Documentation index

- [Release readiness checklist](docs/RELEASE_READINESS.md) - what is verified, how, and the zite sync posture

- `FEATURE_COVERAGE.md` — product checklist and roadmap
- `docs/auth-signin-runbook.md` — sign-in, Remember Me, session behaviour
- `docs/schema-sync-runbook.md` — schema sync procedure
- `docs/INKREALM_PLATFORM_AUDIT_AND_STRATEGY.md` — platform assessment and roadmap
- `docs/STAFF_AND_ADMIN_UPGRADE_AUDIT.md`, `docs/DELIVERY_REPORT_ADMIN_STAFF.md` — staff management and delegated authority
