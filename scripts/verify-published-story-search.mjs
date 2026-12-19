#!/usr/bin/env node
/**
 * Regression guard for the published-story search SQL bindings and author
 * writing-assist error mapping. These checks protect the exact regressions
 * that previously passed a mismatched parameter list to PostgreSQL.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../apps/inkrealm-read-create/src/lib/stories.functions.ts', import.meta.url),
  'utf8',
);
const start = source.indexOf('export const searchPublishedStories');
const end = source.indexOf('export const listPublishedSeries', start);
assert.ok(start >= 0 && end > start, 'searchPublishedStories handler must exist');
const search = source.slice(start, end);

assert.match(
  search,
  /const params = \[data\.query, data\.genre, data\.tag, data\.status, data\.view, genreForms\];/,
  'count query must receive exactly the six filter parameters used by its WHERE clause',
);
assert.match(
  search,
  /string_to_array\(\$6, chr\(31\)\)/,
  'search and genre-form filters must bind as arrays on $6 (no client-side filtering)',
);
assert.match(
  search,
  /LIMIT \$7 OFFSET \$8/,
  'page query must bind LIMIT and OFFSET after the six filter parameters',
);
assert.match(
  search,
  /params: \[\.\.\.params, pageSize, offset\]/,
  'page query must append page size and offset in placeholder order',
);
assert.match(
  search,
  /SELECT COUNT\(\*\) AS total FROM "Stories" s WHERE '\s*\+ where, params/,
  'count query must use the same six filter parameters without pagination values',
);
assert.match(
  source,
  /new ZiteError\('INTERNAL_ERROR','The writing assistant could not complete this request/,
  'author writing-assist failures must use the ZiteError code/message argument order',
);

console.log('INKREALM published-story search and author-assist regression checks passed.');
