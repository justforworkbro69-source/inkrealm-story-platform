# INKREALM Release Readiness

_Last verified on branch `arena/e907fdae-inkrealm-story-platform` (see the commit history on that branch for the exact verification run)._

## What "ready" means here

Everything below is enforced by the CI pipeline (`.github/workflows/ci.yml`), which runs on
every push to `main` and `arena/**` branches and on pull requests to `main`. If any check
fails, the platform is not ready by definition — the list is mechanical, not aspirational.

## The readiness gates

| Gate | Command | Scope |
| --- | --- | --- |
| Critical handler locks | `node scripts/verify-critical-handlers.mjs` | 80+ regression locks: URL safety, id predicates, pagination bounds, claim races, invite handling, home experience, CI triggers |
| Zite sync invariants | `node scripts/verify-zite-sync.mjs` | schema ids/sdksName uniqueness, `.zite/db.ts` accessors for every table (incl. optional `inviteDesignation`), env vars declared ↔ used both ways, unique server-function names |
| Generated-code drift | `npx zitejs generate && git diff --exit-code -- zite.schema.json .zite/` | schema and generated clients can never diverge silently |
| Authority/roles coverage | `node scripts/verify-platform-authority.mjs` | Owner/Co-owner registry, role hierarchy, staffing split |
| Owner dashboard | `node scripts/verify-owner-dashboard-pages.mjs` | owner dashboard sections + placement |
| Author workflow | `node scripts/verify-phase-2-author-workflow.mjs` | author/analytics/audit-safety invariants |
| Platform upgrade logic | `node scripts/verify-platform-upgrade-logic.mjs` | 586+ assertions over packages/ (permissions, guilds, inkdrops, lifecycle, genres, features) |
| Server import discipline | `node scripts/verify-server-imports.mjs` | no `.server` module-scope leakage into module scope |
| Types | `npx tsc -b` per workspace | read-create (strict), Writer's Studio, publishing automation |
| Lint | `npx eslint . --quiet` | errors fail; warnings ratchet legacy style debt |
| Builds | `vite build` per app | read-create, Writer's Studio |

## Platform surface (all implemented)

- **Reader app** (`apps/inkrealm-read-create`): home with tabbed shelves + grid/row views,
  discover catalogue with genre/audience filters, For You + author spotlight, search,
  story detail with resume ("Continue · Chapter N"), in-app reader (palettes, typefaces,
  auto-scroll with speed control, arrow-key navigation, text-to-speech, bookmarks,
  offline chapter save, progress + reading-time sync), saved shelves, collections,
  notes, polls, comments, reviews, reading history, achievements, reader analytics,
  author workbench (manuscript, submissions, analytics), personalization + news,
  help & support with FAQ search and evidence-URL validation, Inkwells (story-circle community: the Margin chat, flyleaf notices, marginalia threads, Inkfolk — the group-feed model is gone), InkDrops ledger,
  sign-in/account, invite onboarding (privilege separation), story deep links
  (`/story/{id}`), owner/co-owner dashboard + staffing.
- **Writer's Studio** (`apps/inkrealm-writer-s-studio`): story dashboard, chapter
  management with publish-at scheduling, EPUB export (escaped OPF/nav/containers).
- **Publishing automation** (`automations/inkrealm-scheduled-chapter-publishing`):
  at-least-once publication of due scheduled chapters with double-claim races resolved
  by row lock and audit logging.
- **Shared packages** (`packages/components`): permissions, guilds, InkDrops (CAS),
  member ids, asset URL safety, genre catalogue, author features, story lifecycle.
- **PWA**: webmanifest + icon, service worker with network-first navigation and an
  `/offline.html` fallback; the catalogue cache is bounded to 300 items and never serves
  stale auth pages.
- **CI**: runs the full gate table above on GitHub for every push to this branch.

## Zite sync posture

- Schema changes follow the additive path only: add the column in `zite.schema.json`,
  run `npx zitejs generate`, ship code that probes the column via
  `createWithOptionalFields`/`optionalField` so pre-deploy databases degrade gracefully
  (`inviteDesignation` is the worked example).
- Env vars live only in `zite.config.json`; `verify-zite-sync.mjs` fails if code reads a
  `ZITE_*` variable the config never declares or vice versa (this caught a phantom
  AI-key declaration).
- The AI writing assistant authenticates through the zite `openai` **integration**
  (`integrations.get('openai')`), not an env var.
- The zite-generated application files (`.zite/app/application.generated.ts`,
  `apps/*/.zite/app/application.generated.ts`) target TypeScript's
  `moduleResolution: "bundler"` / `module: "preserve"` family. The hand-written apps use
  classic NodeNext and do not import those files (all calls go through the generated
  client), so no tsconfig change is required; if an app ever imports them directly, it
  must switch to `moduleResolution: "bundler"` first.

## Surface readiness rating

| Surface | Rating | Evidence |
| --- | --- | --- |
| Reader app (home, discover, for-you, reader, shelves, collections, inkwells, help, account) | **READY** | typechecks/build green; 19 lock sections; CI green |
| Writer's Studio | **READY** | 39 server functions; full author lifecycle (create → draft → versions → volumes → polls → schedule → publish → archive/trash with permanent delete + empty trash); autosave with debounce + 7-day local crash recovery; EPUB export; manuscript upload; 9 palette themes; error boundary with retry; analytics + insights panels |
| Admin dashboard (AdminControlCenter) | **READY** | 16 sections: Overview, Content Management (moderation queue with Approve/Reject + notes via `reviewSubmission`, approved stories, placement, performance), User Management (5 tabs + global search across stories/users/emails/Story IDs), Guilds, Announcements, Analytics & Reports, Platform Configuration (7 config areas incl. genre catalogue), Staff Management, Security & Supervision, Ownership transfer, Policy management, Support inbox, Branding, Author feature controls |
| Staff dashboards (StaffWorkspace) | **READY** | per-role workspaces for secondary-admin, chief-editor, editor, supermoderator, moderator with overview + work views and moderation actions |
| Publishing automation | **READY** | at-least-once due-chapter publication; double-claim races resolved by row lock + audit |
| PWA / offline | **READY** | manifest + icon + bounded cache + `/offline.html` navigation fallback, locked by tests |
| Zite sync | **READY** | invariants + drift gate in CI; additive schema posture documented |

The only surface intentionally left unconnected is **author earnings/InkDrops
monetization** (the Studio says so explicitly rather than inventing a balance) and
**account/author data export** — both need product direction, not engineering.

## Known non-blockers

- `readerProfiles.inkDropsBalance` is typed `number` in the schema; the ledger enforces
  non-negative balances with compare-and-swap updates in code.
- Data export (account/author files) is intentionally pending product direction.
- The sandbox preview cannot reach the real zite backend; the app degrades to its
  placeholder catalogue for layout viewing. Production behavior is validated by the
  offline-generated client contract and the regression suites above.
