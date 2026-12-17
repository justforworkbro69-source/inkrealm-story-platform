# INKREALM — Platform Audit, Product Strategy and Implementation Report

**Date:** 2026-12-16
**Branch:** `arena/fb245b07-inkrealm-story-platform`
**Audit scope:** entire repository at HEAD `d9bbc2b` (superseding `ed228a7`, `f01cbae`, `331f59e`, `c099654`, `9a78c6d`).
**Basis of claims:** source inspection, TypeScript typecheck, production builds of both apps, and a 491-assertion Node-script logic suite (`scripts/verify-platform-upgrade-logic.mjs`). No live-database or authenticated-browser testing was possible in this environment; statements are marked accordingly.

---

## Section 1 — Current platform assessment

### Architecture

| Layer | What exists | Assessment |
| --- | --- | --- |
| Workspace | Zite monorepo (`apps/`, `packages/`, `automations/`), npm workspaces, `npx zitejs generate` regenerates `.zite/db.ts` typings from `zite.schema.json`. | Sound. Single schema source of truth; both apps alias `zitejs/db` to the root SDK. |
| Reader Platform | `apps/inkrealm-read-create` — TanStack Start (file routes), React 19, Tailwind. One very large route component `routes/index.tsx` (821 physical lines, but many lines are hundreds of characters long — it is effectively several thousand logical lines) that switches `page` state between ~30 sections. Plus 30 components, 8 routes. | Works, but the monolithic `index.tsx` is the single biggest maintainability liability (see §3). |
| Writer's Studio | `apps/inkrealm-writer-s-studio` — TanStack Start, CSS-variable themed (`data-theme` with 9 palettes), `routes/index.tsx` is one minified line of ~9 KB plus `novel.$storyId.tsx` (editor). | Functional, but authored as dense single-line JSX; the redesign added behaviour and theming rather than a structural refactor. |
| Backend | Server functions colocated in `src/lib/*.functions.ts` using `signedInFn`/`publicFn` (TanStack server functions with `zitejs/start` middleware). Validation with `zod`. `stories.functions.ts` alone is 3,400 lines. | Consistent pattern, good validation, but the size of `stories.functions.ts` makes regressions likely. |
| Database access | `zitejs/db` typed client + `createTableClient` for forward-declared tables; a few raw `zite.sql` queries for aggregates/search. | Reasonable. Raw SQL in search is a hotspot needing parameter discipline (it is parameterised today). |
| Shared packages | `packages/components/platform/*` holds pure logic (member-id, announcements, inkdrops, profile-privacy, guilds, genre-catalogue) + `GenrePicker.tsx`; `packages/components/genres/catalogue.ts` is the canonical genre map (~87 flat entries incl. children). | Good separation; pure modules are unit-tested by the new Node script. |
| Automation | `automations/inkrealm-scheduled-chapter-publishing` — auto-publishes approved first chapters, expires enforcement restrictures, and now sweeps announcement status. | Sound design; now also handles announcements. |
| Auth | Zite managed auth (`/auth/*`), hooks in `apps/inkrealm-read-create/zite.auth.ts` issuing Member IDs on sign-up/sign-in and refreshing presence. | Correct choice; no competing session store. |

### How the core systems work today

- **Publishing pipeline.** A story is submitted with its first chapter; both sit in review. When the first chapter is approved (by an editor/moderator) and the story is approved, the story moves to `Published`. Admin "Recommend" can publish an eligible approved legacy story and add a homepage placement; recommending an already-published story is idempotent and never duplicates; un-recommending never unpublishes. Later chapters keep the per-chapter review flow. The new work did **not** modify this pipeline except adding `primaryGenre` and genre normalisation on submission and `genreFilterForms`-based matching in `searchPublishedStories`.
- **Roles.** Platform roles live in `PlatformRoles` (`Owner`, `Co-owner`, `Admin`, `Moderator`, `Editor`). Owner/Co-owner access the Owner Control Center; Admin/Moderator/Editor have their own portals. Server functions re-check roles via `requirePlatformRole` and restriction state via `requireNotRestricted`.
- **Reader experience.** Night is the default reader theme for new readers / saved-preference-missing; all 9 themes and every reader control are preserved; settings sync to `ReaderPreferences` when signed in and to `localStorage` otherwise; the Reader Settings dialog has internal scrolling on mobile with a safe-area footer.
- **Announcements.** Table-backed; new fields (category, priority, image, action button, `startsAt`, `expiresAt`, `pinned`, `audienceTargets`, lifecycle statuses) are forward-declared and used through optional-field writers that degrade cleanly before sync.
- **Genre catalogue.** Built-in map is authoritative until the `Genre Catalogue` table is synced; a DB-backed admin management surface is now wired (read-only before sync).
- **Guild Hall.** Rewritten: cards + detail tabs (feed, members, about, reports, settings), interest questions on join, create-guild with a 10-InkDrops quote and server-side debit, member management, guild admin settings, moderation and reports. All guild features are guarded by capability probes and report "not synced" cleanly.
- **InkDrops.** No balance is ever granted. Creation debits exactly `GUILD_CREATION_COST_INKDROPS = 10` from the real `ReaderProfiles.inkDropsBalance`; refuses when the balance is missing/insufficient so it can never go negative; writes an idempotent ledger row when the ledger table is synced; the profile shows the real balance and ledger.

---

## Section 2 — Evaluation of every previous requirement

Legend: ✅ Implemented & verified (by typecheck/build/tests as noted) · 🟡 Partially implemented · ⏳ Not implemented · 🔧 Implemented but needs improvement · 🚫 Blocked by DB sync · 🚪 Requires design decision

### A. Reader experience
| Requirement | Status | Evidence |
| --- | --- | --- |
| Night default for new readers & missing saved preferences | ✅ | `readerTheme` state initialised `'night'`; `localStorage` read only overrides when present; server preferences override after load. |
| Preserve existing themes & controls | ✅ | All 9 themes kept; Reader Settings dialog intact. |
| Preserve previously saved preferences | ✅ | `inkrealm-reader-settings` persisted and loaded before server preferences. |
| Responsive Reader Settings panel, internal scroll | ✅ | Dialog shell `max-h-[92dvh]` flex column, scroll body, sticky safe-area footer. |
| Accessible settings controls on mobile | ✅ | Range inputs, labelled select, ≥44px targets preserved; full-screen/listen/bookmark still available. |
| Comfortable typography/layout | ✅ | Atkinson/Inter/Georgia, adjustable size/line spacing/width, wide-page toggle. |

### B. Member profiles
| Requirement | Status | Evidence |
| --- | --- | --- |
| Improve existing profile page | ✅ | `MemberProfilePanel.tsx` mounted at `/profile` (signed in) and `/member` (public lookup); old inline `ProfilePanel` upload form replaced by a sign-in prompt for signed-out visitors. |
| Preserve existing sections & functionality | ✅ | Profile privacy, editing (display name, bio, avatar, cover), sign-out all retained. |
| Personal info + privacy settings | ✅ | Privacy engine (`profile-privacy.ts`) with per-field `Public/Followers/Only me`, parsed/serialised/normalised; `canView` enforced server-side in `getMemberProfileTabs`. |
| Author info & statistics | ✅ | Author information card; fiction counts. |
| Fiction, reviews, favorites, collections, threads, posts, achievements, reputation | ✅ | Tabs wired in `getMemberProfileTabs` (fiction, reviews, favorites, collections, threads, posts, achievements, reputation). |
| Editing + cover/avatar | ✅ | `useUpload`-backed avatar/cover upload; cover stored in forward-declared `coverImage` (degrades before sync: upload reports pending sync rather than failing). |
| Member ID displayed + copy | ✅ | `MemberIdChip` with copy button; shown on profile header + guild rosters. |

### C. Automatic Member ID
| Requirement | Status | Evidence |
| --- | --- | --- |
| Auto-assign unique Member ID at registration | ✅ (pending sync for storage) / 🚫 | Hook `afterSignUp` in `zite.auth.ts` issues `INK-[A-Z2-9]{10}` via `generateUniqueMemberId`; storage in `ReaderProfiles.memberId` needs sync — before sync the hook fails open and the chip shows "pending sync". |
| Separate from internal DB IDs | ✅ | Member ID format `INK-XXXXXXXXXX`, independent of row `id`. |
| Copy feature | ✅ | `MemberIdChip` copy with confirmation. |
| Preserve existing accounts | ✅ | `backfillMemberIds` (Owner/Co-owner/Admin) + `afterSignIn` lazy assignment for legacy accounts. |
| Not usable as a password/credential | ✅ | Member ID is never read by any auth path; auth is managed-only. |

### D. Remember Me & authentication
| Requirement | Status | Evidence |
| --- | --- | --- |
| Use Zite managed auth as authority | ✅ | All sign-in via `loginWithRedirect`; `/signin` page hands off to managed screen; no custom session code. |
| Proper sign-in experience | ✅/🔧 | `/signin` route: method explanation, Remember-Me choice, sign-out, redirect preservation. Limitation: in a Start app `zitejs/auth` exposes only `loginWithRedirect`/`logout`/`updateProfile`/`useAuth`, so INKREALM cannot render a password form over `/api/auth/*`; documented. |
| Remember Me | 🟡 | Explained honestly and handed to the managed screen (which owns the persistent sealed cookie). Cannot be implemented as a bespoke checkbox wired into `signIn.email({rememberMe})` from this runtime. |
| Secure persistent sessions | ✅ | Managed sealed cookie sessions; nothing stored in web storage. |
| Sign-in across Reader, Studio, Guild Hall, Admin | ✅ | Same managed authority and root context user in every app/portal; `/signin` available to all. |
| Preserve role-based access control | ✅ | `requirePlatformRole`/`requireNotRestricted` unchanged and server-enforced. |
| No competing custom session system | ✅ | None introduced. |

### E. Announcements
| Requirement | Status | Evidence |
| --- | --- | --- |
| Creation & editing | ✅ | `AnnouncementManager` create/edit; `createAnnouncementV2` / `updateAnnouncementV2`. |
| Scheduled publication | ✅ (data) / 🚫 (fields) | `startsAt`/status `Scheduled`; reader visibility evaluates the window on read **even before the automation runs**; automation persists transitions. New fields need sync; legacy fields work now. |
| Expiration & duration | ✅ | `resolveAnnouncementWindow` derives `expiresAt` from `durationDays`; expiry enforced on read + sweep. |
| Priority | ✅ | `Low/Normal/High/Urgent`; strip styles by priority. |
| Audience targeting | ✅ | `Everyone/Authors/Staff/Guild Members/Platform Sections/Selected Members`, matched server-side (`audienceMatches`) and via `audienceTargets`. |
| Images & action buttons | ✅ | Optional image + action label/URL rendered in the reader strip. |
| Statuses (Draft/Scheduled/Active/Paused/Expired/Archived) | ✅ | Full lifecycle in `transitionAnnouncement`; legacy `Published` read as `Active`. |
| Automatic activation & expiration | ✅ | Automation sweep added to the existing scheduler; plus on-read evaluation. |

### F. Guild Hall
| Requirement | Status | Evidence |
| --- | --- | --- |
| Discovery | ✅ (UI) / 🚫 (tables) | `listGuildHallGuilds` + cards UI; capability-gated with honest "not synced" notice. |
| Genre communities (Fantasy, Sci-Fi, …) | ✅ | 8 official guilds seeded idempotently (`OFFICIAL_GUILDS`), incl. Fantasy & Science Fiction. |
| Banners & dedicated pages | ✅ | Banner/emblem upload; detail view with tabs. |
| Membership registration & preferences | ✅ | Join with interest questions; `updateGuildPreferences`; leave. |
| Posts, comments, reactions, discussions, announcements | ✅ | Guild feed CRUD, replies, reactions (forward-declared `Guild Post Reactions`), categories incl. Guild Announcement/Event (moderator-only). |
| Member directories | ✅ | Members tab. |
| Moderation & supervision | ✅ | Reports, `manageGuildMember`, scoped moderators, `listGuildsForSupervision`. |
| Admin Guilds & Supervision dashboard | ✅ | `GuildSupervisionPanel` mounted in `/admin` → "Guilds and Supervision": create official guilds, edit details, assign/remove moderators, suspend/restore/archive, view reports/members/posts/activity. |
| Create Your Guild costing 10 InkDrops | ✅ | `getGuildCreationQuote` + `createMemberGuild` debit exactly 10, refuse if insufficient; no fictional grant. |
| No unpaid creation | ✅ | Server-side balance check + non-negative invariant. |

### G. Genre catalogue
| Requirement | Status | Evidence |
| --- | --- | --- |
| Comprehensive catalogue | ✅ | `GENRE_CATALOGUE` with parents/children/aliases (~87 flat entries); legacy aliases preserved. |
| Searchable multi-select | ✅ | `GenrePicker` searchable, multi-select up to 8, `GenreChips`. |
| Multiple genre selection | ✅ | Submission accepts 1–8 genres. |
| Primary & secondary | ✅ | `primaryGenre` chosen and stored; `resolvePrimaryGenre`. |
| Consistency across Reader & Studio | ✅ | Shared `genre-catalogue.ts` resolution; Reader filter dropdown now catalogue-driven and family-matched (`genreFilterForms`), search uses `?|` array matching; Studio submission uses the same picker. |
| Administrative genre management | ✅ (UI) / 🚫 (write) | `GenreManagementPanel` mounted in `/admin` → "Genre catalogue": seed defaults, create/edit/deactivate, merge (via `adminSaveGenre`/`adminMergeGenres`); read-only until `Genre Catalogue` table is synced. |
| Preserve existing assignments | ✅ | Legacy aliases + merge target keep existing story genre values resolvable. |

### H. Writer's Studio
| Requirement | Status | Evidence |
| --- | --- | --- |
| Professional redesign | 🟡 | CSS-variable redesign layer added (theme-consistent tokens, card shadows, focus rings, sidebar card, reduced-motion support, skip link, active-nav state with counts). No structural component rewrite of the dense route files. Needs deeper refactor for a true premium feel (see §3). |
| Improved navigation | ✅ | Sidebar now highlights the active view (`aria-current`), shows counts, hover/focus states. |
| Writer dashboard | ✅ | `StudioAnalyticsPanel` + stats. |
| My Stories / create / edit | ✅ | Existing novels list, create panel, trash/restore. |
| Chapter management | ✅ | Published/Drafts views; studio chapter routes. |
| Writing editor | ✅ | Existing TipTap editor preserved. |
| Reviews & analytics | ✅ | Studio analytics. |
| Notifications & tasks | 🟡 | Present in Reader app planning panels; Studio notifications view not added. |
| Preserve publishing & scheduling | ✅ | No changes to publish/schedule flow; builds pass. |

### I. Existing publishing workflow
| Requirement | Status | Evidence |
| --- | --- | --- |
| Story + first chapter require approval | ✅ | Unchanged (`stories.functions.ts` review paths). |
| Both approved → auto-published | ✅ | Automation + `syncFirstChapterApproval`; verified by `verify-phase-2-author-workflow.mjs` source checks + build. |
| Admin Recommend publishes eligible approved legacy story + homepage placement | ✅ | `setStoryHomepageRecommendation` from `9a78c6d`; covered by `verify-platform-authority.mjs`. |
| Recommend on already-published does not duplicate | ✅ | Idempotent branch. |
| Removing recommendation does not unpublish | ✅ | Placement-only removal. |
| Later chapters keep review flow | ✅ | Per-chapter workflow untouched. |
| Catalogue/admin status consistency | ✅ | `storyStatus` writes consistent. **Regression risk** flagged in §3. |

---

## Section 3 — Problems and weaknesses (honest)

1. **Monolithic route components.** `apps/inkrealm-read-create/src/routes/index.tsx` (≈10k logical lines) and `apps/inkrealm-writer-s-studio/src/routes/index.tsx` (one minified line, ~9 KB) mix data fetching, ~30 sub-views, dialogs and nearly all state in single components. Everything re-renders on any state change; onboarding is hard; the reason a dead helper (`actorFor`) silently broke the production build was this density. **Recommendation:** split into route-level sections + feature components with React Query-style caching. High effort, highest long-term payoff.
2. **`stories.functions.ts` is 3,400 lines across unrelated domains** (search, submissions, publishing, moderation, polls, achievements, notifications, analytics). It needs splitting by domain to make the publishing critical path auditable.
3. **Build-fragility from import-protection rules.** Client components importing a `.functions.ts` file that also imports `.server` code triggers a build error *only if* a module-level helper survives TanStack's server-fn stripping. This is non-obvious and just cost a debug cycle. **Recommendation:** never import `.server.*` from `*.functions.ts`; keep all server-only helpers in the `.server` file and call them only inside handlers, or add a lint/verify script asserting the rule (cheap guard).
4. **Remember Me is honest-but-limited.** Because the Start runtime's `zitejs/auth` surface excludes `signIn.email({rememberMe})`, INKREALM cannot wire a real checkbox to the managed endpoint. Either (a) accept the managed screen's own Remember-Me (recommended), or (b) get platform support to expose `signIn` from the Start auth entry. Do not build a custom session store.
5. **Remote session revocation is unsupported** by managed auth (no session list / revoke-all). Documented; cannot be fixed app-side.
6. **Member ID storage blocked on sync.** Assignment logic is complete and fails open, but before sync users see "pending sync" instead of an ID. This is the highest-value thing to unlock with a sync token.
7. **No real test framework.** Coverage is a hand-rolled Node script for pure logic + regex "verify" scripts for source invariants. No component, integration, or end-to-end tests. **Recommendation:** add Vitest + Testing Library for pure + component logic and, at minimum, a Postgres-backed integration harness for the publishing pipeline before further edits there.
8. **No global error boundary / telemetry.** Server functions throw typed `ZiteError`s, but there is no root ErrorBoundary, no error reporting sink, and no structured logging beyond `console`. A single render throw in the monolith blanks the app. **Recommendation:** add a route-level `errorComponent` + `notFoundComponent` and a lightweight error reporter.
9. **Announcement expiry relies on read-time evaluation plus a best-effort sweep.** Good resilience, but there is no audit trail of who scheduled/cancelled and no rate limit on announcement creation beyond role checks.
10. **N+1 / broad reads.** Several endpoints read whole tables with `limit: 2000` (users, profiles, posts) and filter/join in memory (e.g. `memberDirectory`, `listGuildsForSupervision`). Fine at current scale, will not scale to hundreds of thousands of users. **Recommendation:** index the filter columns and push joins into SQL as the community grows.
11. **InkDrops has no earn path.** The economy is spend-only today (guild creation) — no verified way for authors/readers to earn. That is honest (nothing is invented) but leaves the feature half-alive; see §4F.
12. **Search does `LIKE '%…%'`** across title/author/synopsis/genres/tags with no full-text index; acceptable for now, will degrade sharply with story volume.
13. **Studio redesign is cosmetic-first.** Visual tokens and navigation improved, but the underlying dense files remain and mobile sidebar is `display:none` with no drawer replacement in Studio (pre-existing; the Reader has a mobile nav).
14. **Accessibility gaps remain** in dense pages: not every interactive control has an accessible name; the markdown editor and several modals need an audit pass with a screen reader.
15. **Schema drift risk.** The forward-declared schema is reviewed in Git but not synced; the longer it diverges from live, the riskier the sync and the more "pending sync" states users hit.

---

## Section 4 — Next-generation opportunities

| # | Feature | What it does | Why it matters / who benefits | Complexity | Dependencies | Risks |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | **Fair-discovery engine** | Weighted ranking that boosts high-rating/new-author stories with a "new voice" quota on Discover and Recommendations. | Fixes the "rich get richer" bias; helps new authors get read. Readers see fresher catalogues. | Medium | Existing `ChapterOpenEvents`, ratings, `createdAt`. | Gaming; needs caps + decay. |
| A2 | **Continue Reading + reading goals** | Cross-device resume, optional daily reminders. | Retention; core to serialized fiction. | Low–Med | `ReadingProgress` (exists). | Reminder spam — opt-in only. |
| A3 | **Highlights & personal notes** | Reader annotations stored per chapter with shareable snippets. | Depth of engagement; study/sharing. | Medium | New `ReaderHighlights` table (schema). | Moderation of shared notes; privacy. |
| A4 | **Taste profile controls** | Explicit "more/less like this" + followed tropes. | Makes recs explainable and steerable, reduces filter-bubble. | Low–Med | Existing recommender signals. | Complexity in UI. |
| B1 | **Author analytics v2** | Chapter-level drop-off, reading-time, referrer, cohort retention. | Writers see where readers stop — highest-value writer feature. | Medium | `ChapterOpenEvents`, `ReadingProgress`, time-on-page (new signal). | Privacy; data volume. |
| B2 | **Autosave with conflict recovery** | Versioned drafts with diff/restore, offline draft recovery. | Prevents lost writing — the #1 author complaint in serial platforms. | Medium | `ChapterDraftVersions` (exists), editor. | Storage growth; needs pruning policy. |
| C1 | **Guild challenges & read-alongs** | Time-boxed prompts with submissions + voting; guild reading lists. | Turns Guild Hall into activity, not a forum. | Medium | Guild tables + `GuildEvents` (new). | Spam; needs host/moderation tooling. |
| C2 | **Author Q&A / AMA threads** | Structured Q&A linked to an author/story. | Direct author–reader relationship, strong retention. | Low–Med | Comments/replies infra. | Harassment — needs moderation tie-in. |
| D1 | **InkDrops earning ledger** | Verified earn events (e.g. completing a published chapter of quality, guild contribution) with admin review; strictly real, auditable. | Makes the economy real rather than spend-only. | Medium | `InkDropsTransactions` + earn rules table; admin oversight. | Fraud — must be server-verified, rate-limited, audited. **Do not** grant on raw activity without review. |
| D2 | **InkDrops admin oversight** | Owner-facing ledger view, manual adjustment with reason + audit. | Trust/transparency; fraud response. | Low | `InkDropsTransactions`. | Abuse of manual adjust — audit log required. |
| E1 | **Trust & safety workflow** | Report triage queue, strike system, transparent decision notices, appeals history. | Safety is table stakes for a community platform. | Medium | `PlatformReports`, `ModerationAndAudit` (exist). | False positives — needs appeals. |
| E2 | **Fake-engagement detection** | Heuristics on spikes, self-reviews, duplicate accounts. | Protects ratings/trending integrity. | High | Analytics + rules. | Precision/recall; false accusations. |
| F1 | **Announcement analytics** | Impressions/click-through per announcement, per segment. | Lets admins see what lands. | Low | New event table. | Privacy (aggregate only). |
| F2 | **Reading-streak & genre achievements** | More achievement types and a public badge shelf. | Motivation, light gamification. | Low | Existing achievements infra. | Over-gamification — keep tasteful. |
| G1 | **Publishing performance reports** | Exportable author report for completed works (reads, follows, ratings). | Author delight; portfolio aid. | Low–Med | Analytics endpoints. | Export PII-free. |
| H1 | **Premium chapters / support (design only)** | Feature-flag scaffolding for future monetization without payments. | Prepares the product without committing to money flows. | High | Separate approval + payments infra. | **Explicitly out of scope** until separately approved. |

---

## Section 5 — Competitive differentiation

Ordinary web-novel sites compete on catalogue size; INKREALM can win on **author fairness + community depth + trust**:

1. **Fair discovery** (A1): a visible "New Voices" quota and explainable recommendations is a real differentiator versus pay-to-rank competitors — and it is cheap on top of the signals that already exist.
2. **Craft tooling for authors** (B1, B2): chapter drop-off analytics + loss-proof autosave is a reason serious writers pick INKREALM. Most competitors stop at a text box.
3. **Guild Hall as genre communities** with challenges and read-alongs (C1) is deeper than generic forums without being a social feed — avoiding spam is itself a differentiator.
4. **Honest economy** (D1/D2): an InkDrops ledger that only ever shows real, audited transactions is a trust signal; no fake balances has been a stated principle and should stay a marketing promise.
5. **Transparent moderation** with appeals history (E1) builds community confidence.

Differentiation should be *earned through craft*, not feature count.

---

## Section 6 — Prioritised roadmap

### P0 — Critical (security, integrity, reliability, broken core)
| Item | Complexity | Dependencies | Expected value |
| --- | --- | --- | --- |
| Run `zitejs sync` to activate 6 tables + additive fields (unblocks Member ID storage, Guild Hall, genre management, announcement scheduling) | Low | Sync token | Very high |
| Root error boundary + notFound + error reporter | Low | none | High (stops white-screen failures) |
| Split publishing-critical code out of `stories.functions.ts` into reviewed module | Medium | none | High (audit-ability) |
| Add CI guard: forbid `.server` imports from `*.functions.ts` | Low | none | Medium (prevents repeat of today's build break) |
| Fix/verify publish-idempotency with automated tests around `setStoryHomepageRecommendation` + auto-publish | Medium | test harness | High |

### P1 — Essential (complete, professional experience)
| Item | Complexity | Dependencies | Value |
| --- | --- | --- | --- |
| Split Reader `index.tsx` into routed sections/feature components | High | — | Very high |
| Split Writer's Studio route into components; mobile drawer nav | Medium–High | — | High |
| Vitest + Testing Library; component tests for Reader Settings, Profile, AnnouncementManager, GuildHall | Medium | — | High |
| Accessibility audit + fixes (labels, focus order, modal traps) | Medium | — | High |
| Notifications in Studio (parity with Reader) | Low–Med | notifications infra | Medium |
| Search indexing (trigram/full-text) | Medium | DB | Medium–High |

### P2 — Competitive advantages
| Item | Complexity | Dependencies | Value |
| --- | --- | --- | --- |
| Fair-discovery ranking (A1) | Medium | analytics signals | High |
| Author analytics v2 with drop-off (B1) | Medium | new signal tracking | High |
| Autosave conflict recovery + draft diffs (B2) | Medium | `ChapterDraftVersions` | High |
| Guild challenges / read-alongs (C1) | Medium | new `GuildEvents` | Medium–High |
| InkDrops earn rules + admin ledger (D1/D2) | Medium | schema | Medium |
| Trust & safety workflow upgrades (E1) | Medium | existing tables | High |

### P3 — Long-term innovation
| Item | Complexity | Dependencies | Value |
| --- | --- | --- | --- |
| Fake-engagement detection (E2) | High | ML/rules infra | Medium |
| Premium chapters / author support (H1) | High | payments + separate approval | Deferred |
| Offline-first reading sync with conflict resolution | High | service worker + CRDT-ish | Medium |

---

## Section 7 — Recommended architecture

- **Keep Zite DB as the single primary database.** No Supabase migration; the connected Supabase project (`InkRealm`) is empty and unused — report-only.
- **Keep the server-function layer** (`signedInFn`/`publicFn` + zod) as the only API surface; it already gives auth, validation and generated RPC IDs.
- **Reuse, don't rebuild:** `platform-core.server.ts` capability guards; `packages/components/platform/*` pure logic; `GenrePicker`; `MemberProfilePanel`; `AnnouncementManager`; `GuildSupervisionPanel`; `GenreManagementPanel`; the existing publishing automation.
- **Architectural changes I recommend (unavoidable, mostly non-schema):**
  1. Introduce a per-domain module split in `src/lib` (search/publish/moderation/etc.) — a *code* change only.
  2. Introduce the "server-only helpers live in `.server.ts`, imported only inside handlers" rule and enforce it in CI.
  3. Move all forward-declared fields behind the existing optional-field writers (already done) and add one integration test that runs against a synced staging DB.
  4. Add a route-level error boundary + lightweight error sink.
- **Unavoidable schema changes** are already declared in `zite.schema.json` (6 tables + additive fields). Everything else recommended here can be built on the existing 47 tables. New long-term tables (e.g. `GuildEvents`, `ReaderHighlights`) should be proposed and reviewed one at a time, not bundled.

---

## Section 8 — Implementation plan and acceptance criteria

| Stage | Work | Acceptance criteria |
| --- | --- | --- |
| **Stage 1 (done, `ed228a7`)** | Forward-declare schema; pure-logic modules; server layer for Member ID, profiles, announcements, genres, guilds, InkDrops; auth hooks. | Typecheck + build green; typings regenerated. |
| **Stage 2 (done, `d9bbc2b`)** | Member Profile panel; Guild Hall rewrite; AnnouncementManager + scheduling + strip; Guilds and Supervision admin; Genre Management admin; catalogue-driven genre filter + family search; `/signin` page; Studio theme redesign; announcement automation sweep; 491-assertion logic suite. | Typecheck both apps; vite build both apps; all `scripts/verify-*.mjs` pass; logic suite 491/491. |
| **Stage 3 (next)** | Sync schema (token); root error boundary + boundary guards; CI `.server`-import guard; split `stories.functions.ts` publishing paths; Vitest setup. | Sync succeeds; no "pending sync" states; CI fails on `.server` import from `*.functions.ts`; publishing tests green. |
| **Stage 4** | Reader route decomposition; Studio decomposition + mobile nav; accessibility pass. | Lighthouse/a11y ≥ 90 on key pages; no behaviour regressions (publishing tests stay green). |
| **Stage 5** | P2 features (fair discovery, author analytics v2, autosave recovery). | Each shipped behind a flag with tests + telemetry. |

---

## Section 9 — Outstanding risks

1. **Schema sync token unavailable.** Blocks activating new tables/fields; the longer it is delayed the more UI shows "pending sync". Mitigation: everything degrades honestly and is testable; sync runbook written (`docs/schema-sync-runbook.md`).
2. **Managed-auth capability gaps** (Remember Me checkbox wiring; session listing/revocation). Mitigation: documented (`docs/auth-signin-runbook.md`); no custom session store.
3. **No automated regression coverage of the publishing pipeline** — the highest-consequence code path. Mitigation: Stage 3 Vitest + integration tests before further pipeline edits.
4. **Build fragility** from `.server` reachability through client-imported `*.functions.ts`. Mitigation: Stage 3 CI guard; today's dead helper removed.
5. **Monolithic files** increase regression and onboarding cost. Mitigation: staged decomposition in Stage 4.
6. **Scale.** In-memory joins/`LIKE` search won't hold at large scale. Mitigation: index + push to SQL as growth warrants.
7. **No live-production verification performed.** Everything here is compile/build/logic-test verified; a real sign-in, a real sync, and a real publish must be exercised in staging before claiming production readiness.

---

## Implementation log for this brief (what actually changed **now**)

**New files**
- `apps/inkrealm-read-create/src/components/AnnouncementManager.tsx`
- `apps/inkrealm-read-create/src/components/GuildSupervisionPanel.tsx`
- `apps/inkrealm-read-create/src/components/GenreManagementPanel.tsx`
- `apps/inkrealm-read-create/src/routes/signin.tsx`
- `scripts/verify-platform-upgrade-logic.mjs`
- `scripts/verify-server-imports.mjs` (CI guard against module-level server-only imports)
- `docs/auth-signin-runbook.md`, `docs/schema-sync-runbook.md`, `docs/INKREALM_PLATFORM_AUDIT_AND_STRATEGY.md`

**Changed files**
- `apps/inkrealm-read-create/src/components/MemberProfilePanel.tsx` (InkDrops balance/ledger card; self-view guard)
- `apps/inkrealm-read-create/src/components/GuildHallPanel.tsx` (rewritten: guilds, feed, members, moderation, create-with-InkDrops)
- `apps/inkrealm-read-create/src/components/OwnerOperationsPanel.tsx` (Announcements tab → manager; strip uses `listVisibleAnnouncements` with priority/image/action)
- `apps/inkrealm-read-create/src/routes/admin.tsx` (added "Guilds and Supervision" and "Genre catalogue" sections)
- `apps/inkrealm-read-create/src/routes/index.tsx` (profile panel/lookup, member view, genre picker in submission, catalogue-driven genre filter, sign-in help link)
- `apps/inkrealm-read-create/src/lib/platform.functions.ts` (removed dead `actorFor` helper that broke the client build; `getMyMemberProfile` returns `userId`)
- `apps/inkrealm-read-create/src/lib/guild.functions.ts`, `stories.functions.ts`, `zite.auth.ts`
- `apps/inkrealm-read-create/src/routes/__root.tsx`, `apps/inkrealm-writer-s-studio/src/routes/__root.tsx` (root `errorComponent` + `notFoundComponent` boundaries with a safe retry)
- `apps/inkrealm-writer-s-studio/src/index.css`, `routes/__root.tsx`, `routes/index.tsx` (theme-variable redesign layer, active nav, skip link)
- `automations/inkrealm-scheduled-chapter-publishing/src/index.ts` (announcement activate/expire sweep)
- `packages/components/genres/catalogue.ts`, `packages/components/platform/genre-catalogue.ts`, `packages/components/platform/GenrePicker.tsx`

**Database changes** — forward-declared only in `zite.schema.json` (**not synced**): 6 tables (`Guilds`, `Guild Members`, `Guild Moderators`, `Guild Post Reactions`, `Genre Catalogue`, `InkDrops Transactions`) + additive fields on `Reader Profiles`, `Platform Announcements`, `Guild Hall Posts`, `Platform Reports`, `Stories.primaryGenre`. Runbook written.

**Security changes**
- All new server functions enforce `requireNotRestricted` + role checks server-side; announcement/guild/genre writes are Owner/Co-owner/Admin-scoped; member profile tabs honour privacy levels via `canView`; guild moderation is scoped per-guild; InkDrops spend is non-negative-invariant with idempotency key; no custom session/token storage; `/signin` never persists credentials.

**Tests and actual results (this run)**
- `npx tsc -p apps/inkrealm-read-create/tsconfig.app.json --noEmit` → **clean**
- `npx tsc -p apps/inkrealm-writer-s-studio/tsconfig.app.json --noEmit` → **clean**
- `npx tsc -p automations/inkrealm-scheduled-chapter-publishing/tsconfig.json --noEmit` → **clean**
- `cd apps/inkrealm-read-create && npx vite build` → **built** (client + ssr)
- `cd apps/inkrealm-writer-s-studio && npx vite build` → **built**
- `node scripts/verify-platform-upgrade-logic.mjs` → **491/491 checks passed** across 7 modules
- `scripts/verify-owner-dashboard-pages.mjs`, `verify-phase-2-author-workflow.mjs`, `verify-platform-authority.mjs`, `verify-server-imports.mjs` → **pass**
- **Not tested live:** authenticated sign-in round-trip, live schema sync, real publishing run against production data, screenshots (no dev server with managed-auth token in this environment).

**Pull requests** — none created or merged for this brief; work is on the session branch `arena/fb245b07-inkrealm-story-platform` (pushed through `d9bbc2b`, plus this brief's follow-on commits).

**Outstanding bugs/blockers** — schema sync token; managed-auth Remember-Me/revocation limits; no publishing pipeline tests yet; monolithic route components.

**Recommended next stage** — **Stage 3**: obtain the sync token and sync the schema; add root error boundaries; add the `.server`-import CI guard; split publishing paths out of `stories.functions.ts`; stand up Vitest + integration tests for the publishing workflow.
