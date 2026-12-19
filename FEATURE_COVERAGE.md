# INKREALM — Feature Coverage & Build Roadmap

This is the durable product checklist extracted from the supplied INKREALM notes and the two duplicate NOVARA reference documents. INKREALM remains the product name, brand, app, authentication system, and database. The NOVARA documents are feature inspiration/specification only; no NOVARA branding or separate app is being introduced.

## Product principles
- Reader and creator experiences share one account and one canonical story/chapter database.
- Reader journeys: discover → read → bookmark/follow → discuss/review → return.
- Creator journeys: plan → draft → revise → submit → publish → measure → engage.
- Every visible action must be connected to a real operation or clearly disabled/marked unavailable.
- No fabricated books, engagement metrics, wallet balances, earnings, payouts, contracts, or provider confirmations.
- Keep the existing INKREALM hero artwork, parchment/purple/gold brand, responsive layout, and Light/Dark/System themes.
- Monetization stays disabled until verified payment, legal, tax, and payout setup is complete.

## Current INKREALM foundation (already present in app/database)
- Public approved/published story catalogue and chapter reading.
- Search across story title, author, synopsis, genres, and tags; reader ratings and reviews.
- Story follows/library shelves; chapter reading progress and continue-reading.
- Writer Studio, novel submissions, chapter drafts, review/approval/publishing workflow, series management.
- Chapter revision snapshots and restore, author analytics, tasks and writing goals.
- INKREALM Writer Studio and public publishing are native to the INKREALM app and use its shared account and canonical Stories/Chapters tables. The separately connected StoryVault writing/AI workspace remains an external integration destination; it does not replace native publishing.
- Guild Hall discussions/replies, notifications, invitations, help/support queue.
- Protected Owner/Admin/Moderator roles, submission moderation, platform feature switches, branding controls and audit trail.
- Existing database tables are reused; no parallel story engine or duplicate authentication was created.

## Implemented in this update — validate before release
- Manuscript editor upgraded from a plain textarea to the shared structured Markdown editor with an always-visible formatting toolbar: paragraph reset, heading levels, bold, italic, underline, strike-through, lists, blockquote, horizontal rule, text alignment, insertable tables, undo and redo.
- Added Clean Paste to normalize excess blank lines when pasting plain text; the preference is remembered on the current device. Chapter imports and exports remain available, and the editor continues saving the manuscript as Markdown.
- Explicit Sign out action in the account menu.
- Chapter-level bookmarks stored in the existing Library and Follows table; private bookmark shelf and remove/read actions.
- Published-chapter conversation using the existing Reviews and Comments table, with server-side published-content checks.
- Reader settings expanded to text size, line spacing, reading width, three reading palettes, full-screen mode and optional adjustable auto-scroll. Settings sync to the `ReaderPreferences` entity when signed in (`getMyReaderPreferences`/`saveMyReaderPreferences`) and persist in device-local storage otherwise.
- Catalogue filters combine text search, actual genres, story status and sort order.
- Reader can follow an author, add a novel to Following/Favorites/Want to Read, and browse followed authors’ published works.
- Homepage shelves for most-read, top-rated, newest published stories, latest published-chapter activity and Continue Reading.
- Book cards expose real synopsis, tags, rating, chapter count and recorded opens.
- Claims such as “trending this hour” were replaced with accurate “most read” wording because the current data does not contain a real hourly trend window.

## Feature roadmap — build progressively on the same app

### Reader discovery and reading
- Personalised For You recommendations based on reader-selected genres and actual reading/follow behavior.
- Weekly trending and rising-author rankings only after time-windowed view/follow events exist.
- Genre hubs, fantasy-focused discovery, editor picks/featured stories backed by editorial fields, new releases and recently updated shelves.
- Advanced filters: tags, language, completion, pacing, POV, protagonist traits and content notices where authors provide those fields.
- Detailed story page: synopsis, author note, content notices, ratings/reviews, schedule, announcements, chapter list, similar stories.
- Reader settings: typeface, size, line spacing, reading width, themes, full screen, optional auto-scroll and saved preferences.
- Progress/history, chapter bookmarks, following/favorites/collections, offline reading after PWA/cache design and content rights review.
- Chapter comments, replies, spoiler controls, reports, reviews and post-chapter feedback.

### Creator and publishing
- Author profile, creator-mode access, complete book workspace and cover/metadata editor.
- Drafts, autosave status, word/character count, preview, revision history, chapter reorder, submission status and revision feedback.
- Chapter scheduling now stores an author-selected publication timestamp on approved chapters and a published UTC automation checks every 5 minutes; live execution still requires Zite Business-plan schedule support and must be verified from its first production run.
- Moderation queue displays the 48-hour review target as a service goal, never automatic approval or a guaranteed deadline.
- Announcements, author Q&A, follower messages, comments/review response and reader engagement.
- Writing helper is the existing StoryVault/INKREALM AI integration; do not rebuild it. AI assistance requires the connected provider and remains private until the author saves/chooses to use output.
- Manuscript import with file validation, size limits, preview, encoding checks and explicit author confirmation.

### Analytics and discovery ranking
- Verified, deduplicated view events and defined unique-reader/retention methodology.
- Daily/weekly/monthly story and chapter charts, completion/retention/drop-off, follower/favorite/review totals, posting-time insights.
- Rising authors, genre/tag performance and ranking snapshots only from collected data; no fabricated analytics or inferred demographics.

### Community and editorial
- Reader clubs/guilds, contests with real rules and prize funding, polls/votes, Q&A/lives only when a suitable real-time service is connected.
- Editorial submissions, revision requests, approvals, featured placement, genre management, reports, moderation action history and user safety tools.
- Fiction news, adaptations with official/rumoured labels and sources, release calendar, announcements and editorial content.

### Contracts and monetization (remain gated)
- Versioned contract applications, editorial review, acceptance, change history and immutable accepted terms.
- Wallet/credit ledger, free promotional credit rules, chapter unlocks, author earning calculations, refunds and withdrawal review.
- Coin purchases, paid unlocks, ads, premium subscriptions, creator payouts, Stripe/PayPal and weekly payouts are OFF until provider credentials, Uganda/regional eligibility, tax/legal arrangements, fraud controls and end-to-end reconciliation are confirmed. Never represent promotional credits as cash earnings.

### Platform operations and safety
- Owner registry and first-owner claim using the configured owner secret; strict role hierarchy: Owner → Admin → Moderator → Editor → Author → Reader.
- Email sign-in, password recovery, MFA and transactional email verification in the actual account/provider configuration.
- Copyright procedures, takedown/appeal flow, terms/privacy/community rules; independent age verification before any mature-content launch.
- Account deletion execution, export/privacy controls, backup restoration drills, accessibility review, mobile/desktop QA, load/performance checks and security review.
- Advanced catalogue search and import tools; audit all privileged changes.

## Implemented in the responsive discovery + administration checkpoint
- Public story catalogue increased from a small first-page cap and is refreshed as the reader searches, so recently published stories are discoverable without a full browser restart.
- Homepage search now displays live matching catalogue results directly instead of leaving readers on unchanged shelves.
- Homepage shelves use horizontal swipe/scroll rows on desktop and phones. Added Fresh Stories and Upcoming Releases, with upcoming items derived only from approved scheduled chapter timestamps on published novels.
- Mobile gets a dedicated horizontal quick-navigation strip; desktop retains the full collapsible navigation.
- Added a separate `/admin` full-width administration route with live story-performance bars/table, public catalogue shortcuts, hierarchy-sorted account management, role appointment/removal controls, announcements, enforcement and appeals sections.
- Added Platform Announcements, Account Enforcement and Account Appeals database tables; Editor role support and staff invitation roles. Owner/Admin-only announcement publishing appears in the public or role-filtered in-app announcement strip.
- Added warning/suspension/temporary/permanent enforcement records, role-target safeguards, reason/category/audit logging, restricted-account notice with live expiry display and appeal form, administrator appeal review/reinstatement, and server-side account restriction checks across signed-in app endpoints (appeal submission and restriction lookup remain accessible).
- Existing five-minute publishing automation now also expires time-limited enforcement records, notifies affected accounts and records expiry in the audit log. Zite scheduled automation entitlement must be active for the background expiry notification/audit job; the API guard checks the timestamp directly so access becomes eligible at expiry even if the job is delayed.
- Metrics are based on recorded story/chapter opens and stored ratings; no unique-reader, hourly-trending, or fabricated chart data is presented.

## Release/testing status
- This checklist is a plan, not a claim that every item is live.
- Before publishing each checkpoint: run the Zite type/build check, inspect endpoint errors, test Reader/Author/Moderator/Admin/Owner access separately, and click through on desktop and mobile.
- External services, background scheduling, age verification, payments, payouts, live audio/video, offline/PWA caching and legal review require their own real setup and tests.


## Implemented in the discovery and reader performance checkpoint
- Added dedicated working catalogue views for Discover Stories, Genres & Tags, Most Read, Top Rated, Fresh Stories, Upcoming Releases, Fantasy Zone and Rankings. These routes now show real published catalogue results and usable search/genre/tag/status filters instead of generic placeholder copy.
- Top Rated now sorts by actual stored ratings; Most Read and Rankings explicitly use recorded chapter opens and do not claim to measure a time-windowed trend.
- Removed the redundant full-catalogue request that was being triggered for every search keystroke. Search now filters the already-loaded published catalogue without repeatedly downloading the same catalogue.
- Added server-side catalogue search across story title, author, synopsis, genres and tags, with genre/tag/status filters, rating/fantasy/upcoming views, stable sorting and 24-story pagination. Search results are counted and paginated in the database rather than relying on a browser-only slice of the first 1,000 stories.
- Added a New Voices discovery lane that puts published stories with fewer recorded opens first, giving less-discovered authors a fairer route into the catalogue without fabricating popularity.
- Added a first transparent For You recommender: it learns genre/tag preferences from the signed-in reader’s reading history and saved library, then ranks unseen published stories using interest overlap, reader ratings and recorded opens. With no history it shows clearly labelled popular starting points; it does not claim to be AI or collaborative filtering.
- Story chapter lists now return chapter metadata without sending every chapter manuscript to the browser. The selected chapter body is fetched only when a reader opens that chapter, with request-race protection and a visible loading state.
- Bookmark-based chapter opening now uses the same verified chapter-loading path as normal chapter navigation.
- Added baseline site title, description, theme colour and Open Graph/Twitter site metadata to the public reader document.
- Added stable public `/story/:storyId` and `/chapter/:chapterId` pages with published-content checks, chapter navigation and story/chapter-specific title, description and social preview metadata. Story detail now links to its shareable public page. These routes provide crawlable page URLs; sitemap and canonical URL generation remain outstanding.
- Added Atkinson Hyperlegible as a reader typeface option, alongside sans-serif and serif choices. Typeface preference persists on the device and the shareable chapter page uses the accessible typeface by default.
- Reworked author analytics to aggregate at the database rather than loading every chapter in a loop. Added tracked signed-in readers, active tracked readers over the last 30 days, and chapters with saved progress per story. The dashboard labels these as tracked readers—not all visitors, verified completions or read-through.
- Expanded Guild Hall with Genre Club, Reading Challenge and Book Recommendations categories, plus category filtering so readers can find the kind of discussion they want.
- Added browser-native chapter text-to-speech with listen, pause/resume and stop controls.
- Added a shared Reader Preferences table and signed-in save/load endpoints so theme, typeface, text size, line spacing, reading width, wide-page choice and auto-scroll speed sync across devices; local-device preferences remain available for guests.
- Added installable-app detection and a dismissible install prompt with platform-specific instructions. INKREALM’s owner must still enable Progressive Web App under the app’s Settings → Mobile and upload the app icon before the platform serves its manifest.
- Added an author-facing Editorial Feedback page that shows the signed-in author only the review notes attached to their own story and chapter submissions, with a clear distinction between moderation notes and a full developmental edit.
- Added full-story EPUB 3 export in Writer’s Studio. It saves the current draft first, packages all retained chapters with a table of contents and basic reading styles, and keeps the existing Markdown chapter export.

## Still required before INKREALM can claim feature parity with major platforms
- Stable, shareable story/chapter pages and public author profiles are implemented with per-page metadata. Sitemap generation, canonical URL generation and richer author social/collection features remain outstanding. Hash-based in-app navigation remains for the app shell, while dedicated public URLs provide crawlable entry points.
- More advanced personalized recommendations and recommendation-quality measurement. The current For You feature is a transparent genre/tag baseline, and New Voices is an exposure lane—not collaborative filtering.
- Verified reader/session deduplication, rate-limited view accounting, time-windowed trending and unique-reader/read-through analytics. Current open counts are raw recorded events and must not be presented as unique readers.
- Retention, chapter completion/drop-off and cohort analytics based on reliable event definitions and sufficient real usage data. Tracked progress is now available for signed-in readers, but it is not a substitute for completion/read-through measurement.
- A full accessibility audit, expanded keyboard navigation and offline reading/cache support. The install prompt is implemented, but the owner must enable PWA and upload an icon in app settings; offline chapter caching is still outstanding. Atkinson Hyperlegible, cross-device reading preferences and browser-native text-to-speech are now implemented, but the full accessibility programme remains outstanding.
- Reader collections/recommendation lists, expanded guild/genre communities, editorial features and a public author development programme.
- Dedicated mobile and desktop QA with real accounts, published stories, accessibility checks and load testing.
- Public legal/policy review, reliable account verification and regional payment/payout eligibility before any monetization activation.

These remaining items are explicitly incomplete; they must not be represented as live or proven until implemented and tested.

- Added device-local offline reading: readers can save a published chapter into IndexedDB, open it from the Offline Reading shelf without a network connection, and remove saved copies. A service worker caches the app shell, static assets, and previously visited public story/chapter/author pages with network-first navigation and an offline fallback; authenticated API endpoints are deliberately excluded.
- Added a web app manifest, INKREALM SVG app icon, install metadata, service-worker registration, and an offline fallback page. Installation availability still depends on the browser and the production host serving the app over HTTPS.
- Added a keyboard skip link, a focusable main-content target, visible focus rings for form controls, improved mobile viewport handling, and explicit accessible labels on key catalogue search inputs.
- Added Reader Collections with public/private visibility, collection creation, story additions/removals, and a public community collections directory. Private collections are filtered to their owner in the signed-in endpoint.
- Expanded author analytics with per-reader/per-chapter progress signals, average progress, tracked chapter reads, 90%-threshold completions, completion rate, and approximate active reading duration. These are explicitly labelled tracked engagement signals, not verified human attention or guaranteed read-through.

## Remaining before a public launch
- Production-origin canonical URLs and a generated sitemap.xml: public story, chapter and author routes already have unique URLs and page-specific Open Graph/Twitter metadata, but the final canonical origin must be confirmed before emitting absolute canonical URLs or a dynamic sitemap.
- Run browser-based accessibility testing with keyboard-only navigation and screen readers, plus a contrast audit across all nine reader palettes and both app appearance modes.
- Verify offline behavior on actual desktop and mobile browsers after deployment over HTTPS. The IndexedDB shelf and service worker are implemented, but real-device offline verification has not been possible in this workspace.
- Run signed-in end-to-end tests with real published stories and chapters. The live catalogue was empty at the last check, so chapter completion metrics and collection interactions still need real-reader data.
- A structured editorial programme with reviewer assignment, developmental critique templates, turnaround targets and author appeals is still future work; the current Editorial Feedback page exposes moderation decision notes only.
- Advanced recommendation quality testing, cross-reader collaborative recommendations and moderation/community health analytics remain future improvements.


## INKREALM administration completion branch — implementation in progress
- Added support for multiple configured Platform Owners through the server-side `ZITE_INKREALM_OWNER_EMAILS` allowlist. The existing singular `ZITE_INKREALM_OWNER_EMAIL` remains accepted for compatibility. The plural secret accepts comma-, semicolon-, or newline-separated email addresses; every intended Owner address must be included.
- Owner claims no longer reject a second configured Owner merely because another Owner already exists. Each allowlisted account can claim its own protected Owner role, and the claim is written to the security audit log.
- Expanded staff directory response data with department grouping, available last-login metadata and account status metadata for the administration table.
- Reworked the Users & hierarchy section into a dark, bordered User Management table matching the supplied reference: search, role filter, Add User invitation action, and Name / Email / Role / Department / Last Login / Status / Actions columns.
- The Administrator Portal now exposes the agreed selected Owner Operations sections alongside the existing staff portal. The full Owner Control Centre remains restricted to Owner accounts; owner-only branding, ownership transfer and platform-wide controls are not included in the Administrator view.
- Co-Owner verification is available from the Administrator route and uses the server-side allowlist. This is not an automatic grant to arbitrary accounts.

### Required configuration and verification for this branch
- Configure `ZITE_INKREALM_OWNER_EMAILS` in workspace Secrets with **both** the original Owner email and the Co-Owner email. Do not put only the new address in the list. Keep the existing singular secret only as a compatibility fallback.
- Confirm the authentication provider supplies a trustworthy account email and that its email-verification policy is enabled. The current server context exposes `context.user.email`; provider-side verified-email guarantees must be checked in the deployed auth configuration before production activation.
- Confirm the actual last-login and account-status property names returned by the deployed auth provider. The UI deliberately displays “Not recorded” when no last-login value is available.
- Run the application type/build check and test the Owner allowlist with both approved accounts, a non-allowlisted account, and a regular Admin account.
- Run server authorization tests for every Owner Operations action as Owner and Admin. In particular, confirm Admin cannot appoint/remove Admin, claim Owner, transfer ownership, change branding or invoke owner-only controls.
- Verify the table and invitation flow with real accounts on desktop and mobile.

### Still requiring implementation or external production verification
- Autosave durability and recovery under network interruption, browser refresh and conflicting edits.
- Chapter reorder and editing edge cases, including concurrent updates and chapter-number consistency.
- End-to-end manuscript import validation and the full cover upload/replace/remove workflow.
- Production scheduled-publication execution, retry/idempotency behavior, timezone handling and delivery monitoring. A stored schedule timestamp and an automation declaration alone do not prove that the deployed scheduler runs.
- Reliable deduplicated reader events, cohort retention and chapter drop-off measurement.
- Advanced recommendation measurement and discovery-quality evaluation.
- Complete role-by-role endpoint authorization tests, including direct API calls and restricted-account edge cases.
- A verified database backup and an actual isolated restore drill.
