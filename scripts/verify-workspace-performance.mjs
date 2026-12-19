import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const reader = readFileSync('apps/inkrealm-read-create/src/routes/index.tsx', 'utf8');
const shelf = readFileSync('apps/inkrealm-read-create/src/components/StoryShelf.tsx', 'utf8');
const studioHome = readFileSync('apps/inkrealm-writer-s-studio/src/routes/index.tsx', 'utf8');
const studioNovel = readFileSync('apps/inkrealm-writer-s-studio/src/routes/novel.$storyId.tsx', 'utf8');
const studioCss = readFileSync('apps/inkrealm-writer-s-studio/src/index.css', 'utf8');
const adminRoute = readFileSync('apps/inkrealm-read-create/src/routes/admin.tsx', 'utf8');
const readerCss = readFileSync('apps/inkrealm-read-create/src/index.css', 'utf8');

assert.match(reader, /<Suspense fallback=/, 'Reader feature routes need a loading boundary');
assert.match(reader, /unavailable: true/, 'Reader preview should degrade gracefully when Zite cannot dispatch server loaders');
assert.match(reader, /Live story catalogue is not connected in this preview/, 'Unavailable live data should be disclosed, never fabricated');
assert.match(reader, /ChapterDiscussion=lazy\(/, 'Chapter discussions should load on demand');
assert.match(reader, /GuildHallPanel=lazy\(/, 'Guild Hall should load on demand');
assert.match(reader, /OwnerOperationsPanel/, 'Owner operations must remain available');
assert.match(reader, /AnnouncementStrip/, 'Announcement strip must remain available in the shell');
assert.match(reader, /const MarkdownEditor = lazy\(/, 'Reader rich-text editing should load on demand');
assert.match(reader, /const Markdown = lazy\(/, 'Reader Markdown renderer should load on demand');
const homeOrder = ['<ContinueReadingPanel', "title:'Discover Stories'", "title:'Trending Now'", "title:'New Voices'"].map(token => reader.indexOf(token));
assert.ok(homeOrder.every(index => index >= 0), 'All priority home sections should be present');
assert.ok(reader.indexOf('<ContinueReadingPanel') < reader.indexOf('key={active.key}'), 'Continue Reading must render before the active shelf');
assert.match(reader, /\.slice\(0,12\)/, 'Homepage shelves should be capped at twelve cards (tabbed shelf design)');
assert.match(shelf, /loading="lazy"/, 'Story cover art should be lazy-loaded');
assert.match(studioHome, /StudioAnalyticsPanel=lazy\(/, 'Studio analytics should be deferred');
assert.match(studioHome, /StudioInsightsPanel=lazy\(/, 'Studio insights should be deferred');
assert.match(studioHome, /mobile-nav-open/, 'Writer Studio should expose a mobile navigation drawer');
assert.match(studioHome, /studio-nav-scrim/, 'Writer Studio drawer should have an outside-click scrim');
assert.match(studioNovel, /MarkdownEditor=lazy\(/, 'Studio manuscript editor should load on demand');
assert.match(studioNovel, /Markdown=lazy\(/, 'Studio Markdown preview should load on demand');
assert.match(studioCss, /\.studio-sidebar\.mobile-nav-open/, 'Mobile navigation drawer should have responsive styling');
assert.match(adminRoute, /mobile-admin-nav-open/, 'Owner Control Center should expose mobile navigation state');
assert.match(adminRoute, /admin-mobile-menu/, 'Owner Control Center should have a mobile menu trigger');
assert.match(readerCss, /aside\.mobile-admin-nav-open/, 'Owner Control Center drawer should have responsive styling');

console.log('INKREALM route-level code-splitting and homepage-priority checks passed.');
