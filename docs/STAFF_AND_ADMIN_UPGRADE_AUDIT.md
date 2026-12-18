# INKREALM — Admin Dashboard, Analytics & Staff Authority Upgrade

Audit + implementation record for the two requirement sets:

- **A. Admin Dashboard restructure, advanced analytics, chart design system, Story ID surfacing, platform design tokens.**
- **B. Staff Management, delegated authority, five role dashboards, granular permissions, staff tasks / notifications / audit trail.**

Constraints honoured throughout: **Zite DB only**, **schema sync is blocked** (`zitejs sync` cannot run in this environment), **the existing story publishing/approval workflow is preserved**, and every honesty note is stated in the UI rather than estimated.

---

## 1. What was audited first

| Surface | Finding | Decision |
| --- | --- | --- |
| `routes/admin.tsx` | Single page with 19 flat sidebar items mixing ownership transfer, policy, placement, staff, support and analytics | Split into 8 areas + dedicated **Staff Management** page; legacy labels kept routable through `LEGACY_LABELS` |
| Staff roles | Only `Owner / Co-owner / Admin / Moderator / Editor / Author / Reader` existed; role name was the only gate | Added a pure permission engine (`packages/components/platform/permissions.ts`) resolving roles → granular permissions, with least-privilege defaults |
| `Platform Roles` table | No designation/permission/status columns | Forward-declared `staffDesignation`, `permissions`, `department`, `assignedGuildIds`, `contentCategories`, `staffStatus`; pre-sync values are also encoded as `[staff:…] [perms:…] [status:…]` tokens in `grantNotes` so delegation works **before** the schema sync |
| Staff tasks | None existed (`Author Tasks` is author-facing and untouched) | New forward-declared `Staff Tasks` table (`staffTasks`) with an honest "needs the schema sync" fallback when absent |
| Platform settings | None existed | New forward-declared `Platform Settings` table (`platformSettings`) backing the Platform Configuration tabs |
| Analytics | `getOwnerPlatformAnalytics` reports opens/sessions/completions from real records; no unique-reader metric is derivable from `Chapter Open Events` | New `getAdminAnalyticsSuite` + CSV export, `getStudioAnalyticsInsights` (author) and `getMyReaderAnalytics` (reader). Opens are **never** labelled unique readers |
| Charts | `StudioAnalyticsPanel` uses recharts; other panels hand-rolled | Shared `ChartKit` (recharts, already a dependency) with a common palette, unit/range labels, data-table alternative, and loading / empty / error states |
| Story ID | Permanent `storyId` was returned by `listStudioNovels` but not surfaced in the Studio card grid or anywhere reader-facing | Shown in Studio novel cards, the Studio story workspace header, the public story page and the in-app story detail |
| Design tokens | Colour/theme variables existed; spacing/radius/type/focus scale did not | Added `--ds-*` tokens + `.inkrealm-ds` scope in the reader app and matching tokens in Studio |

---

## 2. Role model (least privilege)

| Role | Dashboard route | Default capabilities |
| --- | --- | --- |
| Owner | `/admin` (shared Owner Control Center) | Every permission. Ownership transfer is Owner-only; the Owner role cannot be changed by staff management |
| Co-owner | `/admin` | Every permission except ownership transfer and changing/removing the Owner |
| Secondary Admin (`Admin` alias) | `/administrator` | Platform overview, user management, announcements, analytics, moderation oversight (view reports, review posts, warnings, limited suspension, escalate), guild review. **No** `platform.manage_staff` by default |
| Chief Editor | `/chief-editor` | All editorial permissions incl. `editorial.assign_editors`, editorial analytics, announcements |
| Editor | `/editor` | Review stories/chapters, request revisions, **recommend** approval. Cannot finalize approval unless explicitly granted |
| Supermoderator | `/supermoderator` | Moderation queue, guild management, assign moderators, assign reports, analytics (moderation/guild) |
| Moderator | `/moderator` | Reports, posts, warnings, limited suspensions, escalations, assigned guilds |

Sensitive permissions (`platform.manage_staff` and other Owner/Co-owner-only keys) are declared in `SENSITIVE_PERMISSIONS`; `checkExtraPermissions()` rejects granting them to non-leadership actors. Role changes go through `checkRoleAssignment()`: no self-change, no promotion to peer/higher rank by delegated managers, Owner/Co-owner protected, Co-owner cannot appoint at or above Co-owner rank.

**Publishing workflow preserved.** `EditorialRecommendApproval` only records a recommendation and notifies finalizers; revision requests write a revision note and notify the author. Final approval still runs through the existing `reviewSubmission` path (Chief Editor / Owner / Co-owner as before).

---

## 3. What shipped

### A — Admin control centre, analytics, charts, tokens

- `components/AdminControlCenter.tsx` — 8 areas (`Overview`, `Content Management`, `User Management`, `Guilds & Community`, `Announcements & Communication`, `Analytics & Reports`, `Platform Configuration`, `Security & Supervision`), plus the Owner-only `Ownership transfer` and the dedicated **Staff Management** page. Global search spans stories (title, author, Story ID) and users (name, email, id).
  - Overview: KPI tiles (registered/active accounts, authors, published stories & chapters, pending queue, pending appeals, scheduled chapters, tracked opens), trend chart, recent admin activity, alert list.
  - Content Management tabs: Moderation queue, Approved stories, Story placement, Story performance.
  - User Management tabs: All accounts / Readers / Writers / Staff / Restrictions & activity, plus `UserManagementTable` and the users-hierarchy panel.
  - Platform Configuration tabs: General, Reading, Genre catalogue, Homepage, Recommendation sections, Appearance, Notifications — backed by `getPlatformConfiguration` / `savePlatformSetting` with an honest unsynced notice.
  - Security & Supervision: Staff Management shortcut, invitations, enforcement, appeals, enforcement history, audit log, policy management.
- `routes/admin.tsx` — rewritten shell: sticky collapsible dark sidebar (`#171717`, `#303030`), gold brand, header card, account-restriction gate and `loginWithRedirect()` sign-in retained. Non-authorized users get a restricted screen linking to the delegated dashboards.
- `components/AdminAnalyticsSuite.tsx` + `lib/analytics.functions.ts` — KPI cards, time series, distributions, filters, CSV export (`exportAdminAnalytics`), explicit timezone/date-range labels and tracking-start notes.
- `components/ReaderPersonalAnalytics.tsx` — reader-side personal analytics (history, reading minutes, streaks, favourite genres, goal) with `saveMyReadingGoal`; lives on the existing reading-stats page alongside `ReadingStatisticsPanel`.
- `apps/inkrealm-writer-s-studio/src/components/StudioInsightsPanel.tsx` + `getStudioAnalyticsInsights` — chapter retention, weekday pattern, cadence, feedback themes and recent comments for author-owned stories, with instrumentation gaps spelled out (§ "How these numbers are measured").
- `packages/components/charts/ChartKit.tsx` — recharts kit: `LineTrendChart`, `BarCompareChart`, `DonutChart`, `PieShareChart`, `HeatmapCalendar`, `StatCard`, `ProgressMeter`, `ChartCard`, `ChartLegend`, `ChartDataTable` (accessible table alternative), and `ChartLoadingState` / `ChartEmptyState` / `ChartErrorState`. Existing Studio recharts panel retained.
- Design tokens in `apps/inkrealm-read-create/src/index.css` (`--ds-space-*`, `--ds-radius-*`, `--ds-text-*`, focus ring, chart series palette, `.inkrealm-ds` scope) and matching tokens in `apps/inkrealm-writer-s-studio/src/index.css`.

### B — Staff management & delegated authority

- `packages/components/platform/permissions.ts` — pure engine: permission catalogue & groups, role defaults, token parsing/composition, effective role/status resolution, permission resolution/overrides, task status flow/overdue/sorting, staff audit records, permission matrix, role-assignment checks.
- `apps/inkrealm-read-create/src/lib/staff.functions.ts` — server functions: `getMyStaffContext`, `getStaffDashboard`, `listStaffMembers`, `saveStaffMember`, `setStaffStatus`, `listStaffAuditLog`, `listStaffDirectory`, staff tasks (`listStaffTasks` / `createStaffTask` / `updateStaffTask`), `assignReport`, editorial recommendation / revision, platform configuration get/save, staff notifications.
- `components/StaffManagementPanel.tsx` — directory with search/filter, appoint from registered accounts, change role, suspend/reinstate, remove, effective permissions, permission matrix, confirmation with reason, every change audited (`Moderation and Audit`, `targetType: 'Staff Authority'`).
- `components/StaffWorkspace.tsx` + routes `administrator.tsx`, `chief-editor.tsx`, `editor.tsx`, `supermoderator.tsx`, `moderator.tsx` — one shell, per-role panels, tabs overview / role work / my tasks / notifications. Secondary Admins delegated `platform.manage_staff` see the staff panel inside their workspace.
- `components/StaffPortalLinks.tsx` — rewritten to list all six portals (Owner Control Center, Secondary Admin, Chief Editor, Editor, Supermoderator, Moderator) based on resolved roles.
- `lib/stories.functions.ts` / `lib/help.functions.ts` — role gates now resolve **effective** roles (designation-aware), so delegated staff pass server guards too. `listOwnerStoryPerformance` returns `storyId`; `getOwnerDashboardOverview` returns `pendingAppeals` and `scheduledChapters`.
- `zite.schema.json` + `.zite/db.ts` — forward-declared `Staff Tasks` and `Platform Settings`, extended `Platform Roles` and `Reader Profiles` (`readingDailyGoalMinutes`), 55 tables total.

---

## 4. Verification

- `npx tsc -p apps/inkrealm-read-create/tsconfig.app.json --noEmit` — clean.
- `npx tsc -p apps/inkrealm-writer-s-studio/tsconfig.app.json --noEmit` — clean.
- `npx tsc -p automations/inkrealm-scheduled-chapter-publishing/tsconfig.json --noEmit` — clean.
- `cd apps/inkrealm-read-create && npx vite build` — built (client + SSR).
- `cd apps/inkrealm-writer-s-studio && npx vite build` — built (client + SSR).
- `node scripts/verify-owner-dashboard-pages.mjs` — passed (updated to assert against `AdminControlCenter.tsx` + rewritten `admin.tsx` / `administrator.tsx`).
- `node scripts/verify-platform-authority.mjs` — passed.
- `node scripts/verify-phase-2-author-workflow.mjs` — passed.
- `node scripts/verify-platform-upgrade-logic.mjs` — **568/568 across 8 modules** (`permissions.ts` registered; includes the invited-staff exclusion checks and the staff-directory access matrix).
- `node scripts/verify-server-imports.mjs` — passed.

---

## 4a. Review corrections — invitation activation and staff directory access

Two security issues raised in PR review were fixed (commit `f454a15`):

1. **Invited staff receive nothing until they accept.**
   - `saveStaffMember` stores any appointment with status `Invited` as **inactive** (`active: false`, `staffStatus: 'Invited'`), so legacy raw-role readers (`listOwnerStaffDirectory`, `listStaffHierarchy`, `listStaffEnforcementTargets`, `grantPlatformRole`/`revokePlatformRole`, `issueAccountEnforcement`, analytics gate) never treat a pending invitee as staff.
   - `permissions.ts`: `isPendingStaffRow(row)` added; `effectiveRoles()` and `resolvePermissions()` skip pending rows; `resolveStaffStatus()` reports `Invited` for an inactive invited row so the directory listing stays accurate. Invited rows yield zero roles, zero permissions and no dashboard.
   - `acceptStaffInvitation` is the **only** path that activates an invited appointment: the signed-in account must match the invited user id, the row must be pending, and the acceptance is written to the staff audit log. `Restore` on a pending row leaves it awaiting acceptance.
   - `StaffPortalLinks` (the Staff Access page) lists the signed-in user's pending appointments with an explicit **Accept** action; the Staff Management panel keeps `Invited` edits pending and shows `Awaiting acceptance` instead of Suspend.
   - Active appointments, suspended rows and all Suspend/Restore/Remove behaviour are unchanged.
2. **Staff directory restricted.** `listStaffMembers` no longer accepts `platform.overview`; it requires `platform.manage_staff` and enforces `canManageStaffDirectory({ roles, permissions })` — `Owner`, `Co-owner`, or an actor explicitly holding `platform.manage_staff`. `listStaffAuditLog` uses the same policy. The directory still lists active and pending appointments (retired rows hidden).

Regression coverage: `verify-platform-authority.mjs` (CI gate) asserts the invitation gate, the acceptance endpoint + audit, the Accept UI and the directory guard (with negative assertions that fail if the `platform.overview` fallback returns); `verify-platform-upgrade-logic.mjs` asserts the pure-logic invariants (invited rows → no roles/permissions/dashboard, status resolution, directory access matrix).

## 4b. Privacy corrections — staff directory email and permission catalogue

1. **No email addresses in the general staff directory.** `listStaffDirectory` returns only `userId`, `name`, `primaryRole`, `roles` (+ non-identifying `department`, `status`), built via `buildStaffDirectoryEntry()`. An email-shaped or missing display name becomes the neutral `Staff member` label. Invited/suspended rows are excluded.
2. **Email access stays in Staff Management.** Emails remain available only through `listStaffMembers`, restricted to Owner, Co-owner or an explicitly authorized staff manager (`canManageStaffDirectory()`).
3. **`staffPermissionCatalog` is for authenticated, active staff only.** It resolves `staffContextFor()` and requires `isActiveStaff(roles)`; readers, authors, invited-but-unaccepted, suspended and retired accounts get `FORBIDDEN`.

Regression coverage: 18 new checks in `verify-platform-upgrade-logic.mjs` (568/568) and source-level assertions in `verify-platform-authority.mjs` (including negative assertions checked against the pre-fix code).

---

## 5. Honest gaps

1. **Screenshots.** No browser binary is available in this sandbox, so screenshots of the new Admin Control Center, staff dashboards, analytics and Studio Story ID cannot be captured here. Everything is verifiable from the build + type-check + logic suite; capture screenshots from a deployed preview.
2. **Schema sync.** `zitejs sync` is blocked. Staff tasks, platform settings, permission/designation columns on `Platform Roles`, and reader reading goals resolve through token-based fallbacks on existing columns; where a new table/column is required the UI shows the schema-sync notice instead of silently dropping data.
3. **Unique readers.** No true unique-reader metric is derivable from `Chapter Open Events`. "Unique readers recorded" is only shown where computed from `Chapter Reading Signals` and is labelled as recorded.
4. **Editorial turnaround.** `getEditorialOverview.averageTurnaroundHours` is age-to-now of open items, not a measured decision turnaround; it is labelled accordingly and never presented as measured turnaround.
5. **Account sign-up timing / revenue.** Not instrumented in the current schema; analytics says so instead of estimating.
