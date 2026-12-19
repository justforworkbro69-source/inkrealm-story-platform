# INKREALM Arena upgrade review

**Updated:** 2026-12-18  
**Scope:** Reader homepage information hierarchy and initial client payload, on branch `arena/a6c877bd-inkrealm-story-platform`.

## Work completed

- Reordered the homepage around the reader's primary loop: **Continue Reading** first, then **Discover Stories**, **New Voices**, and **Trending Now**. The existing full catalogues remain accessible through the home browse links and sidebar; this is a prioritisation change, not a feature removal.
- Limited each homepage shelf to eight cards to reduce page length and make the homepage easier to scan.
- Lazy-loaded the manuscript editor and Markdown renderer in both Reader and Writer Studio. Writer Studio's analytics panels are also deferred until the dashboard loads them. Their dependencies are split into separate browser chunks and are requested when the corresponding feature UI is mounted.
- Extracted the story carousel into a typed reusable `StoryShelf` component and added lazy loading to carousel cover images.
- Lazy-loaded reader feature panels and workflows (account tools, discovery, achievements, profile, guild, offline/collections, chapter discussions, safety/support, and staff operations) behind a shared loading boundary. They now build as separate feature chunks rather than bloating the Reader route bundle.
- Made the homepage loader fail-soft when the Zite local preview cannot dispatch platform requests: the UI renders successfully, displays a clear live-catalogue-unavailable notice, and never fabricates story records.
- Added a CI regression check for homepage hierarchy and feature-level code splitting.
- Added mobile navigation drawers to Writer Studio and the Owner Control Center, with explicit open/close actions, close-on-section-selection behavior, and backdrop scrims. The admin drawer uses a scrim so the compressed horizontal navigation is no longer the phone experience.
- Marked Writer Studio save state as a polite live region for screen readers.
- Improved the Owner Control Center mobile navigation with a full drawer and scrim, added accessible open/close state, and show a role-verification loading state before any restricted-access message to prevent a false denial flash.
- Kept author draft recovery and online retry behavior intact while splitting the writing route; published chapter immutability and existing submit/publish safeguards remain unchanged.
- Kept the existing server-backed data, ranking, author-recommendation and reader progress behavior intact.

## Verification

- Production builds succeed for Reader, Writer Studio, and scheduled publishing.
- Reader's route-specific client chunk decreased from **1,143 kB** in the baseline build to **267 kB** after feature splitting; other shared vendor chunks remain separate, and Markdown/editor dependencies plus secondary workspace features are on-demand chunks.
- Writer Studio's novel editor route decreased from **1,030 kB** to **97 kB** by deferring the editor and preview modules.
- TypeScript native checks pass for Reader, Writer Studio, and scheduled publishing.
- All repository `scripts/verify-*.mjs` checks pass, including 568 platform logic checks; `git diff --check` passes.
- Dependency audit findings were addressed with compatible updates to Vite, Cloudflare's Vite plugin, Wrangler, and jsforce, plus a PostCSS selector-parser override. `npm audit --audit-level=moderate` now reports **0 vulnerabilities**.
- CI now checks the dependency audit and production-builds all three apps after the existing checks.

## Remaining follow-up

- `routes/index.tsx` remains a large page/controller. Split page sections into feature modules/routes as a separate, behavior-preserving refactor, with dedicated browser interaction tests.
- The build still warns about other large chunks (including charts/admin-related code). Continue route/feature-level lazy loading and verify with bundle reports.
- The connected live database and authenticated journeys were not available for end-to-end verification here. Confirm these on the published Zite workspace before release.
- The production build still warns about oversized feature chunks (notably charts/admin and the rich-text editor itself). Keep splitting noncritical feature dependencies and inspect route-level loading performance.
- The connected live database and authenticated journeys were not available for end-to-end verification here. Confirm these on the published Zite workspace before release.
- `routes/index.tsx` remains a large page/controller. Its behavior-preserving modular split and dedicated browser interaction tests are still follow-up work.
