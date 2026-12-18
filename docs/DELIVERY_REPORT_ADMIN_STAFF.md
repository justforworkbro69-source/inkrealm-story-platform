# Delivery Report — Admin Dashboard & Staff Management Upgrade

Branch: `arena/fb245b07-inkrealm-story-platform`
Audit + implementation record: `docs/STAFF_AND_ADMIN_UPGRADE_AUDIT.md`

## Summary

Both requirement sets are implemented on the current branch:

**A. Admin Dashboard, analytics, charts, Story ID, design tokens**
- Admin centre restructured from one 19-item list into 8 areas (Overview, Content Management, User Management, Guilds & Community, Announcements & Communication, Analytics & Reports, Platform Configuration, Security & Supervision) plus an Owner/Co-owner **Staff Management** page and the Owner-only **Ownership transfer** page. Existing story-placement, policy-management, support inbox and ownership-transfer functionality is preserved; the approval workflow is untouched.
- Advanced analytics for Admin (`getAdminAnalyticsSuite` + CSV export), Author (`getStudioAnalyticsInsights` + `StudioInsightsPanel`) and Reader (`getMyReaderAnalytics` + `ReaderPersonalAnalytics`, with reading goal).
- Shared chart kit `packages/components/charts/ChartKit.tsx` — consistent palette, unit/range labels, data-table alternatives and loading/empty/error states. Existing Studio recharts panel retained.
- Permanent Story ID surfaced in Studio novel cards, Studio story workspace header, public story page and in-app story detail.
- Platform design tokens (`--ds-*`, focus ring, chart series palette, `.inkrealm-ds` scope) added to both apps.

**B. Staff Management & delegated authority**
- Permission engine `packages/components/platform/permissions.ts` with least-privilege role defaults, sensitive-permission protection, rank checks and Owner/Co-owner protection.
- Staff Management UI: directory, appoint from registered accounts, change role, suspend/reinstate, remove, effective permissions, permission matrix, reason-confirmed changes, full audit trail.
- Five role dashboards: `/administrator` (Secondary Admin), `/chief-editor`, `/editor`, `/supermoderator`, `/moderator` — all sharing `StaffWorkspace` with role-appropriate panels, plus `StaffPortalLinks` listing every portal.
- Staff tasks (New → … → Completed status flow, priority, deadlines, overdue flags, my-tasks view) with an honest "needs the schema sync" fallback when `Staff Tasks` is not yet synced.
- Staff notifications reuse `Platform Notifications`; every staff action writes to `Moderation and Audit` with `targetType: 'Staff Authority'`.

## Verification run

| Command | Result |
| --- | --- |
| `npx tsc -p apps/inkrealm-read-create/tsconfig.app.json --noEmit` | clean |
| `npx tsc -p apps/inkrealm-writer-s-studio/tsconfig.app.json --noEmit` | clean |
| `npx tsc -p automations/inkrealm-scheduled-chapter-publishing/tsconfig.json --noEmit` | clean |
| `cd apps/inkrealm-read-create && npx vite build` | built |
| `cd apps/inkrealm-writer-s-studio && npx vite build` | built |
| `node scripts/verify-owner-dashboard-pages.mjs` | pass |
| `node scripts/verify-platform-authority.mjs` | pass |
| `node scripts/verify-phase-2-author-workflow.mjs` | pass |
| `node scripts/verify-platform-upgrade-logic.mjs` | 568/568 across 8 modules |
| `node scripts/verify-server-imports.mjs` | pass |

## PR-review security corrections (commit `f454a15`)

- **Invited staff get no access until they explicitly accept.** `Invited` appointments are stored inactive; `effectiveRoles`/`resolvePermissions` skip pending rows (`isPendingStaffRow`); `resolveStaffStatus` still reports `Invited` for an inactive invited row so the directory listing is honest. The only activation path is the new `acceptStaffInvitation` endpoint (signed-in invited account only, audited), exposed on the Staff Access page (`StaffPortalLinks`) as an explicit **Accept** button. `Restore` on a pending row leaves it awaiting acceptance. Active appointments are unaffected.
- **Staff directory restricted.** `listStaffMembers` requires `platform.manage_staff` plus leadership via `canManageStaffDirectory()`; the `platform.overview` fallback is removed. `listStaffAuditLog` uses the same policy.
- Regression tests added to `scripts/verify-platform-authority.mjs` (source assertions, including negative assertions against the `platform.overview` fallback) and `scripts/verify-platform-upgrade-logic.mjs` (invited rows → no roles/permissions/dashboard; directory access matrix).

## Privacy corrections (commit `5730906`)

- `listStaffDirectory` no longer returns email addresses — only user id, display name and working role (an email-shaped display name is replaced with `Staff member`).
- Email addresses remain restricted to Owner, Co-owner and explicitly authorized staff managers via `listStaffMembers` (Staff Management).
- `staffPermissionCatalog` requires an authenticated, non-restricted account with an active staff appointment; readers, authors, invited (unaccepted), suspended and retired accounts get `FORBIDDEN`.
- Regression tests added to `scripts/verify-platform-upgrade-logic.mjs` (568/568) and `scripts/verify-platform-authority.mjs`, with negative assertions validated against the pre-fix code.

## Blocker

Screenshots could not be captured in this sandbox: there is no browser binary available here. Take screenshots of `/admin` (each area, including Staff Management), `/administrator`, `/chief-editor`, `/editor`, `/supermoderator`, `/moderator`, the reading-stats page (personal analytics) and Writer's Studio (Story ID + insights) from a deployed preview.

## Known limitations

- `zitejs sync` is blocked in this environment; new tables/columns are forward-declared in `zite.schema.json` and `.zite/db.ts`, and UI degrades honestly where the live database lacks them.
- No true unique-reader metric is derivable from chapter open data; "unique readers recorded" is only reported from reading signals and labelled as such.
- Editorial "turnaround" from the existing overview is age-to-now of open items, labelled honestly and not presented as measured turnaround.
