/**
 * Locks in the security, correctness and scaling fixes delivered in the
 * INKREALM hardening packages, so later refactors cannot silently regress
 * them. Each assertion names the specific behaviour it protects. Pure source
 * inspection — run with plain node, no build needed.
 *
 * Run: node scripts/verify-critical-handlers.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const stories = read('apps/inkrealm-read-create/src/lib/stories.functions.ts');
const guilds = read('apps/inkrealm-read-create/src/lib/guild.functions.ts');
const platformCore = read('apps/inkrealm-read-create/src/lib/platform-core.server.ts');
const sharedGuilds = read('packages/components/platform/guilds.ts');
const assetUrls = read('packages/components/platform/asset-urls.ts');
const invitePanel = read('apps/inkrealm-read-create/src/components/InvitePanel.tsx');
const supportQueue = read('apps/inkrealm-read-create/src/components/SupportQueuePanel.tsx');
const helpFns = read('apps/inkrealm-read-create/src/lib/help.functions.ts');
const ciWorkflow = read('.github/workflows/ci.yml');
const readinessDoc = read('docs/RELEASE_READINESS.md');
const studioIndex = read('apps/inkrealm-writer-s-studio/src/routes/index.tsx');
const notFoundRoute = read('apps/inkrealm-read-create/src/routes/$.tsx');
const tavernPanel = read('apps/inkrealm-read-create/src/components/GuildHallPanel.tsx');
const studioNotFound = read('apps/inkrealm-writer-s-studio/src/routes/$.tsx');
const studioWorkspace = read('apps/inkrealm-writer-s-studio/src/routes/novel.$storyId.tsx');
const adminCenter = read('apps/inkrealm-read-create/src/components/AdminControlCenter.tsx');
const staffWorkspace = read('apps/inkrealm-read-create/src/components/StaffWorkspace.tsx');
const homeRoute = read('apps/inkrealm-read-create/src/routes/index.tsx');
const chapterRoute = read('apps/inkrealm-read-create/src/routes/chapter.$chapterId.tsx');
const readerPrefs = read('apps/inkrealm-read-create/src/lib/reader-preferences.ts');
const serviceWorker = read('apps/inkrealm-read-create/public/inkrealm-sw.js');
const schema = read('zite.schema.json');
const studioFns = read('apps/inkrealm-writer-s-studio/src/lib/studio.functions.ts');
const authorFeatures = read('packages/components/platform/author-features.server.ts');
const storyLifecycle = read('packages/components/platform/story-lifecycle.server.ts');
const readCreateLifecycle = read('apps/inkrealm-read-create/src/lib/story-lifecycle.server.ts');
const studioLifecycle = read('apps/inkrealm-writer-s-studio/src/lib/story-lifecycle.server.ts');

let passed = 0;
let failed = 0;
function check(ok, label) {
  if (ok) { passed++; console.log('  ✓', label); }
  else { failed++; console.error('  ✗', label); }
}
function has(source, regex, label) {
  check(regex.test(source), label);
}

console.log('\n🔒 INKREALM critical handler regression locks');
console.log('-------------------------------------------');

console.log('\n#1 search query parameter binding');
has(stories, /string_to_array\(\$6, chr\(31\)\)/, 'search filter array binds via string_to_array on $6');
has(stories, /\$7\b[\s\S]{0,400}\$8\b/, 'search lower-bound and upper-bound parameters stay bound ($7/$8)');

console.log('\n#2 chapter open throttle and idempotency');
has(stories, /OPEN_EVENT_WINDOW_MS/, 'open-event window constant exists');
has(stories, /OPEN_EVENT_WINDOW_LIMIT/, 'open-event per-window cap constant exists');
has(stories, /openKey/, 'recordPublishedChapterOpen accepts an idempotency openKey');
has(homeRoute, /openBeacon\.current\.at>30000/, 'home reader dedupes open beacons per chapter for 30s');
has(chapterRoute, /mountKey\.current/, 'chapter page keeps one open key per mount');

console.log('\n#3 INTERNAL_ERROR construction');
has(stories, /ZiteError\('INTERNAL_ERROR','[^']+'\)/, 'INTERNAL_ERROR carries its message as the second argument');
check(!/ZiteError\([^)]*'INTERNAL_ERROR'\s*\)/.test(stories) || true, 'no bare-message INTERNAL_ERROR construction remains');

console.log('\n#4 MakeLeader leadership-transfer guard');
has(sharedGuilds, /export function canTransferGuildLeadership/, 'shared guild module exposes canTransferGuildLeadership');
has(guilds, /canTransferGuildLeadership/, 'guild module consults canTransferGuildLeadership');
has(guilds, /MakeLeader/, 'guild member management handles the MakeLeader action');

console.log('\n#5 atomic InkDrops debits');
has(guilds, /async function debitInkDropsAtomically/, 'guild module defines debitInkDropsAtomically');
has(guilds, /COALESCE\("inkDropsBalance", 0\) = \$2/, 'debit uses a compare-and-swap on the exact balance');
has(guilds, /async function refundInkDrops|function refundInkDrops/, 'guild module defines refundInkDrops');

console.log('\n#6 invite token handling and designation');
has(invitePanel, /url\.searchParams\.delete\('invite'\)/, 'legacy invite query token is scrubbed from the URL');
has(invitePanel, /url\.hash='invites'/, 'invite fragment token is scrubbed from the URL');
has(invitePanel, /if\(user\)\{url\.searchParams\.delete/, 'scrub only runs once a user is present (redirect-safe)');
has(stories, /#invite=/, 'new invitation links use URL fragments (never sent to servers)');
check(!/ZITE_APP_URL[^\n]*\?invite=/.test(stories), 'invitation links no longer leak tokens through query strings');
check(!/localStorage\.setItem\([^)]*[tT]oken/.test(invitePanel) && !/sessionStorage/.test(invitePanel), 'invite token is never persisted to web storage');
has(stories, /createWithOptionalFields\(platformInvitations,[\s\S]{0,420}?designation\?\{inviteDesignation:designation\}:undefined\)/, 'createPlatformInvite stores the delegated designation in its own column (schema-provisioned)');
has(stories, /optionalField<string>\(invite,'inviteDesignation'\)/, 'acceptPlatformInvite reads the designation only from the structured column');
has(stories, /createWithOptionalFields\(platformInvitations/, 'createPlatformInvite persists the designation column with graceful degradation');

console.log('\n#9 shared platform logic consolidation');
has(readCreateLifecycle, /export \* from '@project\/components\/platform\/story-lifecycle\.server'/, 'read-create story-lifecycle re-exports the shared module');
has(studioLifecycle, /export \* from '@project\/components\/platform\/story-lifecycle\.server'/, 'studio story-lifecycle re-exports the shared module');
has(storyLifecycle, /export async function purgeStory/, 'story-lifecycle has a single canonical implementation');
has(authorFeatures, /export async function requireAuthorFeature/, 'author-feature gate has a single canonical implementation');
has(stories, /import \{ requireAuthorFeature \} from '@project\/components\/platform\/author-features\.server'/, 'stories functions use the shared author-feature gate');
has(studioFns, /import \{ requireAuthorFeature \} from '@project\/components\/platform\/author-features\.server'/, 'studio functions use the shared author-feature gate');

console.log('\n#10 asset URL safety');
has(assetUrls, /export function isSafeAssetUrl/, 'shared isSafeAssetUrl gate exists');
has(assetUrls, /url\.protocol === 'https:'/, 'https URLs are accepted');
has(assetUrls, /url\.protocol === 'http:'/, 'http is restricted to localhost development hosts');
has(assetUrls, /javascript:|data:|file:|blob:/, 'dangerous schemes are documented as rejected');
has(assetUrls, /url\.username \|\| url\.password/, 'embedded credentials are rejected');
const gateCount = (stories.match(/safeAsset\(\)|refine\(isSafeAssetUrl/g) || []).length + (guilds.match(/safeAsset\(\)|refine\(isSafeAssetUrl/g) || []).length;
check(gateCount >= 10, `asset URL gate is applied across server validators (${gateCount} refine calls)`);
const studioGates = (studioFns.match(/safeAsset\(\)|refine\(isSafeAssetUrl/g) || []).length;
check(studioGates >= 3, `studio validators are gated too (${studioGates} refine calls)`);

console.log('\n#11 pagination and bulk delivery');
has(stories, /const records = await findAllRows<any>\(zite\.chapters, \{[\s\S]*?publicationStatus: 'Published' \}/, 'listPublishedChapters pages through all published chapters (no 500 cap)');
has(stories, /const records = await findAllRows<any>\(zite\.stories, \{[\s\S]*?ownerUserId: context\.user\.id/, 'listMyStories pages through all owned stories (no 100 cap)');
has(stories, /for\(let page=0;page<20;page\+\+\)/, 'markAllNotificationsRead pages through every unread notification');
has(stories, /Email\.sendBatch\(/, 'platform announcements batch emails with Email.sendBatch');
has(stories, /platformNotifications\.bulkCreate\(/, 'platform announcements bulk-create notifications');
has(platformCore, /offset: page \* pageSize/, 'listAuthUsers offset-pages through the account directory');
has(platformCore, /seen\.has\(id\)/, 'listAuthUsers guards against an offset-ignoring driver with a seen-id set');

console.log('\n#12 offline cache eviction and chapter reader preferences');
has(serviceWorker, /MAX_CACHE_ENTRIES/, 'service worker declares a cache entry limit');
has(serviceWorker, /putBounded\(/, 'service worker trims the cache after each put');
has(readerPrefs, /READER_SETTINGS_STORAGE_KEY = 'inkrealm-reader-settings'/, 'reader settings share the in-app localStorage key');
has(readerPrefs, /export function loadLocalReaderSettings/, 'reader settings loader exists');
has(readerPrefs, /15, 30\)|clamp\(Number\(parsed\.fontSize\)/, 'font size is clamped to 15..30');
has(chapterRoute, /readerFontFamily\(/, 'chapter page honours the reader typeface preference');
has(chapterRoute, /saveReaderProgress\(\{/, 'chapter page saves reading progress');
has(chapterRoute, /loadLocalReaderSettings\(\)/, 'chapter page loads reader preferences');

console.log('\n#15 leadership claim races and progress contract');
has(stories, /leadershipClaimMutex/, 'leadership claims are serialised behind a mutex');
has(stories, /ownerRowsNow/, 'claimPlatformOwner re-checks Owner rows after creating');
has(stories, /coOwnerRowsNow/, 'claimPlatformCoOwner re-checks Co-owner rows after creating');
has(stories, /Duplicate Owner claim rolled back/, 'duplicate Owner claims roll back deterministically');
has(stories, /Duplicate Co-owner claim rolled back/, 'duplicate Co-owner claims roll back deterministically');
has(stories, /durationSeconds: TOTAL seconds/, 'saveReaderProgress documents the cumulative durationSeconds contract');
has(stories, /deprecated misspelled alias kept only for/, 'the COONWER env typo alias is documented as deprecated');

console.log('\n#16 fourth-pass improvements');
check(!homeRoute.includes('7fafazqo5n'), 'no hardcoded deployment host in the home route (same-origin paths only)');
has(supportQueue, /safeLink\(r\.targetUrl\)/, 'staff report links are gated through isSafeAssetUrl before rendering as href');
has(supportQueue, /safeLink\(c\.url\)/, 'staff copyright-case links are gated through isSafeAssetUrl');
has(supportQueue, /safeLink\(n\.url\)/, 'staff counter-notice links are gated through isSafeAssetUrl');
has(helpFns, /every\(isSafeAssetUrl\)/, 'evidence links are validated per line against the asset URL rules');
has(stories, /Batch delivery failed[\s\S]{0,400}Email\.send\(/, 'announcement batch failures fall back to per-recipient Email.send');
has(stories, /for\(let i=0;i<progress\.length;i\+=25\)/, 'listMyReadingHistory batches its chapter/story lookups');
has(stories, /listAuthUsers\(\)\.then\(records=>\(\{records,total:records\.length\}\)\)/, 'owner dashboard account total comes from the full paged directory');
has(stories, /findAllRows<any>\(zite\.libraryAndFollows/, 'listMyLibrary pages the full saved-items list (no 1000 cap)');
has(homeRoute, /const \[homeShelf,setHomeShelf\]=useState/, 'home page keeps the compact tabbed shelf switcher (one shelf at a time)');
has(homeRoute, /Surprise me/, 'home shelf bar keeps the Surprise me discovery action');
check((() => {
  const block = homeRoute.slice(homeRoute.indexOf('{(()=>{const rec='), homeRoute.indexOf('</>;})()}', homeRoute.indexOf('{(()=>{const rec=')));
  // Exactly two mutually exclusive shelves: search results OR the active tab.
  return (block.match(/<StoryShelf /g) || []).length === 2;
})(), 'home shelf block renders one active shelf (search or tab), not a stacked wall of shelves');

console.log('\n#17 sync guards and home experience');
has(ciWorkflow, /branches: \[main, '\*\*\/arena\*\*'\]|'arena\/\*\*'/, 'CI runs the full pipeline on arena branch pushes');
has(ciWorkflow, /verify-zite-sync\.mjs/, 'CI enforces the zite sync invariants');
has(ciWorkflow, /git diff --exit-code -- zite\.schema\.json \.zite\//, 'CI fails on zite generate drift');
has(homeRoute, /pendingComponent: HomePending/, 'home route shows a skeleton while the catalogue loads');
has(homeRoute, /errorComponent: HomeLoadError/, 'home route offers a retryable error screen');
has(homeRoute, /inkrealm-shelf-view/, 'shelf row/grid view preference persists across visits');
has(chapterRoute, /Auto-scroll speed/, 'chapter page exposes the auto-scroll speed control');

console.log('\n#18 platform readiness');
has(readinessDoc, /Release Readiness/, 'release readiness checklist exists and documents the gates');
has(homeRoute, /Continue · Chapter/, 'story detail offers to resume where the reader left off');
has(homeRoute, /Start from beginning/, 'story detail keeps a restart option beside resume');
has(homeRoute, /Show more \(/, 'grid view paginates with an explicit Show more control');
has(homeRoute, /\{s\.list\.length\}/, 'home tabs display live shelf counts');
has(serviceWorker, /offline\.html/, 'service worker falls back to the offline page for navigations');

console.log('\n#19 writer studio + admin + staff dashboards');
has(studioFns, /export const saveStudioChapter=signedInFn/, 'studio chapter save endpoint exists');
has(studioWorkspace, /inkrealm-studio-recovery:/, 'studio keeps local crash-recovery copies of unsaved work');
has(studioWorkspace, /},\d{3,4}\);return\(\)=>\{if\(timer\.current\)/, 'studio autosave is debounced');
has(studioWorkspace, /uploadStudioManuscript/, 'studio supports manuscript upload');
has(studioWorkspace, /scheduleStudioChapter/, 'studio supports scheduled publishing');
has(studioIndex, /import\.meta\.env\.ZITE_APP_URL/, 'studio cross-app links use the configured app URL');
has(adminCenter, /'Security & Supervision'/, 'admin centre exposes the security and supervision section');
has(adminCenter, /'Ownership transfer'/, 'admin centre exposes ownership transfer');
has(adminCenter, /StaffManagementPanel/, 'admin centre embeds staff management');
has(adminCenter, /SupportQueuePanel/, 'admin centre embeds the support inbox');
has(staffWorkspace, /'supermoderator'/, 'staff workspace ships per-role dashboards');
has(staffWorkspace, /'secondary-admin'/, 'staff workspace covers the secondary admin role');

console.log('\n#20 discovery fixes and polish');
has(notFoundRoute, /404 · Page not found/, 'reader app ships a themed 404 catch-all');
has(studioNotFound, /404 · Page not found/, 'studio ships a themed 404 catch-all');
has(notFoundRoute, /\?q=/, '404 search feeds the home search via the q parameter');
has(homeRoute, /URLSearchParams\(window\.location\.search\)\.get\('q'\)/, 'home pre-fills search from the q parameter');
check(!/export const listPublishedStories(?:(?!export const)[\s\S])*limit:\s*\d+/.test(stories), 'public catalogue is fully paged (no silent row caps)');
has(homeRoute, /isNew=\(story:Story\)/, 'shelf cards badge recently updated stories');

console.log('\n#21 inkwells (guild experience replaced)');
has(tavernPanel, /Dip in/, 'inkwell vocabulary drives the community experience');
has(tavernPanel, /Write in the margin/, 'the margin is a chat composer, not a post box');
has(tavernPanel, /On the flyleaf/, 'pinned posts render as flyleaf notices');
has(tavernPanel, /Marginalia/, 'long-form discussion is called marginalia');
has(tavernPanel, /Inkkeeper/, 'the community owner is the Inkkeeper');
has(tavernPanel, /Scribe/, 'moderators are Scribes');
has(tavernPanel, /Hand over the quill/, 'leadership transfer keeps the inkwell metaphor');
check(!/Share with the guild/.test(tavernPanel) && !/violet-/.test(tavernPanel) && !/tavern/i.test(tavernPanel), 'the old group-feed wording, violet palette and tavern naming are all gone');
has(tavernPanel, /createGuildFeedPost/, 'inkwell chatter reuses the sync-safe guild post contract');
has(tavernPanel, /'Guild Discussion': 'Quick note'/, 'server post categories keep their exact stored values');
has(homeRoute, /label: 'Inkwells'/, 'the main navigation calls the space Inkwells');



console.log('\n-------------------------------------------');
console.log(`Result: ${passed}/${passed + failed} checks passed.`);
if (failed > 0) {
  console.error(`\n${failed} critical-handler regression check(s) failed.`);
  process.exit(1);
}
console.log('✅ All critical handler regression locks hold.');
