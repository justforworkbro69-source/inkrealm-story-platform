#!/usr/bin/env node
/**
 * Regression guard for invitation URL token handling.
 * New tokens must be carried in fragments (not sent in HTTP requests or
 * referrer headers), and legacy query tokens must be removed immediately.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const server = read('../apps/inkrealm-read-create/src/lib/stories.functions.ts');
const panel = read('../apps/inkrealm-read-create/src/components/InvitePanel.tsx');
const route = read('../apps/inkrealm-read-create/src/routes/index.tsx');

assert.match(server, /#invite=/, 'new invitation links must use URL fragments');
assert.doesNotMatch(server, /ZITE_APP_URL[^\n]*\?invite=/, 'new invitation links must not put raw tokens in query strings');
assert.match(panel, /url\.searchParams\.get\('invite'\)\?\?fragment\.get\('invite'\)/, 'InvitePanel must support legacy query links and new fragment links');
assert.match(panel, /url\.searchParams\.delete\('invite'\)/, 'legacy invite query tokens must be removed');
assert.match(panel, /url\.hash='invites'/, 'invite fragment tokens must be scrubbed from the address bar');
assert.match(route, /hashParams\.has\('invite'\)/, 'fragment-based invitation links must open the Invite panel');

console.log('INKREALM invitation token URL regression checks passed.');
