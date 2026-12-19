# INKREALM platform audit — 2026-12-18

## Scope and verification

This pass audited the checked-out Reader/Community/Owner Control Center, Writer Studio, shared platform server functions, responsive navigation and build health. It is a code/build/smoke audit, not an authenticated end-to-end test against production data.

### Passing checks

- Reader production build: passed.
- Writer Studio production build: passed.
- Native TypeScript compiler (`@typescript/native-preview` / `tsgo --noEmit`) for both application tsconfigs: passed.
- `npm audit --audit-level=moderate`: zero vulnerabilities.
- Existing verification scripts: all passed, including the 568/568 platform-logic checks, route code-splitting, data-integrity, owner navigation, author workflow, and server-only import guards.
- Reader preview `/`: HTTP 200. Reader `/admin` and Studio routes were attempted but the preview smoke command timed out while waiting on the Reader server; those routes are not reported as verified in this pass.
- `git diff --check`: passed before the preview request.

## Changes made in this workspace

- Recommendation controls distinguish adding a section from removing only that section. Published Stories is explained as an automatic catalogue, not a manual recommendation stage.
- Reader light-theme surfaces were softened from pure white to reduce glare.
- Prior responsive Reader, Owner dashboard, and Studio navigation/layout improvements remain in the working tree; both builds confirm they compile.

## Findings / limitations not honestly verifiable here

- `npm run typecheck` invokes `zitejs check`, whose environment reports `tsgo` as missing and exits nonzero despite route-tree/loader checks passing. Running the native TypeScript compiler directly for each app passed. Consider adding the native compiler to the repository's standard development setup so the standard command is green in clean checkouts.
- Builds emit external Google-font fetch warnings (offline/host-restricted environment) and large-chunk advisories. Fontsource Atkinson Hyperlegible is bundled in Reader as a fallback; remote font availability is not tested.
- Authenticated data mutations (moderation, purchases, uploads, reader activity, guild membership/posts, staff actions) cannot be fully exercised without valid signed-in Zite runtime data. No fake records were created.
- The local preview can return HTTP 200 while Zite server-function requests and authenticated database calls remain unavailable. Production Zite data/runtime health and successful deployment sync cannot be inferred from local build results.
- No PR number or Zite deployment/sync endpoint was provided by the workspace. Therefore this pass does not claim a merge or production sync; these require an actual PR/deployment operation in the connected platform.

## Responsive layout

Existing styles use adaptive grid/flex layouts, compact navigation drawers, and mobile breakpoints in both applications. Production builds passed. A device/browser matrix and visual inspection at all widths has not been run; treat this as code-level responsive validation, not a guarantee of pixel-perfect rendering on every device.
