#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../apps/inkrealm-read-create/src/index.css');
const readerRoute = read('../apps/inkrealm-read-create/src/routes/chapter.$chapterId.tsx');
const offlineReader = read('../apps/inkrealm-read-create/src/components/OfflineReadingPanel.tsx');
const sw = read('../apps/inkrealm-read-create/public/inkrealm-sw.js');
const stories = read('../apps/inkrealm-read-create/src/lib/stories.functions.ts');

assert.match(css, /\.reader-copy \.prose p[\s\S]*?margin-top: 1\.25em[\s\S]*?margin-bottom: 1\.25em/, 'reader paragraphs must preserve Writer Studio paragraph spacing');
assert.match(readerRoute, /reader-copy/, 'online standalone chapter page must use the reader typography');
assert.match(offlineReader, /reader-copy/, 'offline reading must use the same reader typography');
assert.match(sw, /MAX_CACHE_ENTRIES=150/, 'service-worker cache must have a hard entry cap');
assert.match(sw, /cache\.keys\(\)[\s\S]*?cache\.delete\(key\)/, 'old cached entries must be removed when the cap is exceeded');

for (const name of ['listPublishedChapters', 'listMyLibrary', 'listMyStories']) {
  const start = stories.indexOf('export const ' + name);
  assert.ok(start >= 0, name + ' endpoint must exist');
  const end = stories.indexOf('\n});', start);
  const body = stories.slice(start, end < 0 ? stories.length : end);
  assert.match(body, /findAllRows/, name + ' must use paginated retrieval rather than a fixed small result cap');
}

console.log('INKREALM reader spacing, cache and pagination checks passed.');
