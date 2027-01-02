#!/usr/bin/env node
/**
 * Regression guard for the professional reader surface and the readable,
 * full-featured profile pages.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const prefs = read('apps/inkrealm-read-create/src/lib/reader-preferences.ts');
const css = read('apps/inkrealm-read-create/src/index.css');
const home = read('apps/inkrealm-read-create/src/routes/index.tsx');
const chapter = read('apps/inkrealm-read-create/src/routes/chapter.$chapterId.tsx');
const memberProfile = read('apps/inkrealm-read-create/src/components/MemberProfilePanel.tsx');
const copyableId = read('apps/inkrealm-read-create/src/components/CopyableId.tsx');
const discovery = read('apps/inkrealm-read-create/src/components/DiscoveryFeatures.tsx');
const authorPage = read('apps/inkrealm-read-create/src/routes/author.$authorId.tsx');
const has = (source, pattern, message) => assert.match(source, pattern, message);

has(prefs, /theme: 'parchment'/, 'Default reader theme must open on a warm book-paper palette');
has(prefs, /fontSize: 20/, 'Default reader font size must be comfortable (20px)');
has(prefs, /typeface: 'serif'/, 'Default reader typeface must be editorial serif');
has(css, /\.inkrealm-reader-shell/, 'Reader shell needs a dedicated professional surface style');
has(css, /\.inkrealm-reader-paper/, 'Chapter paper needs its own elevated reading surface');
has(css, /\.inkrealm-reader-control/, 'Reader controls need generous touch targets and hover states');

for (const [name, source] of [['in-app reader', home], ['standalone chapter page', chapter]]) {
  has(source, /inkrealm-reader-shell/, `${name} must use the professional reader shell`);
  has(source, /inkrealm-reader-paper/, `${name} must use the elevated chapter paper surface`);
  has(source, /inkrealm-reader-control/, `${name} must use the large reader control buttons`);
  has(source, /text-4xl font-black leading-tight/, `${name} must show a large, prominent chapter title`);
  has(source, /Aa Reading Settings|Reader Settings/, `${name} must keep visible reading settings`);
}
has(home, /text-sm font-extrabold/, 'In-app reader controls must use legible 14px bold labels');
has(chapter, /showSettings/, 'Standalone chapter page must collapse its reading settings for a clean view');

const authorProfileSlice = discovery.slice(discovery.indexOf('/** Full public author profile page'), discovery.indexOf('/** Compact "why this story" signal'));
const featuredAuthorsSlice = discovery.slice(discovery.indexOf('export function FeaturedAuthorsPanel'), discovery.indexOf('/** Full public author profile page'));
for (const [name, source] of [['MemberProfilePanel', memberProfile], ['AuthorProfileView + AuthorReputationCard', authorProfileSlice], ['FeaturedAuthorsPanel', featuredAuthorsSlice], ['PublicAuthorPage', authorPage], ['ProfilePanel', home.slice(home.indexOf('function ProfilePanel'), home.indexOf('function BrandHeroBanner'))]]) {
  assert.doesNotMatch(source, /text-\[12px\]|text-\[13px\]|text-xs/, `${name} must not render tiny unreadable labels`);
  has(source, /text-lg|text-xl|text-2xl/, `${name} must use prominent headings and stats`);
}
has(memberProfile, /About \{header\.displayName/, 'Member profile must show a prominent About/bio section');
has(memberProfile, /text-4xl font-black sm:text-5xl/, 'Member profile display name must be large');
has(discovery, /text-4xl font-black text-\[#f8f0ff\] sm:text-5xl/, 'Author profile display name must be large');
has(copyableId, /text-sm font-semibold/, 'Member ID hint copy must be legible');

// Mobile-first invariants (INKREALM is primarily used on phones).
const root = read('apps/inkrealm-read-create/src/routes/__root.tsx');
has(root, /width=device-width, initial-scale=1, viewport-fit=cover/, 'Root must set a mobile viewport with safe-area support');
has(css, /body:has\(\.inkrealm-mobile-nav\) main \{ padding-bottom: calc\(5rem \+ env\(safe-area-inset-bottom\)\); \}/, 'Fixed mobile bottom navigation must not cover content');
has(css, /@media \(max-width: 640px\)[\s\S]*#reader-chapter-text \{ padding: 1\.125rem !important;/, 'Chapter text padding must tighten on phones for comfortable line length');
has(css, /@media \(max-width: 640px\)[\s\S]*\.inkrealm-reader-shell \{ padding: 0\.75rem !important;/, 'Reader shell padding must tighten on phones');
has(css, /\.inkrealm-profile-surface :is\(\[class\*="text-\[#c"\], \[class\*="text-\[#d"\], \[class\*="text-\[#e"\], \[class\*="text-\[#f"\]/, 'Profile text must stay high-contrast in light appearance');
has(home, /sticky top-\[122px\] z-20 mb-8 mt-5 md:top-\[68px\]/, 'Sticky reader quick nav must clear the taller two-row mobile header');
has(home, /aria-label="Mobile quick navigation"[\s\S]*text-sm font-bold/, 'Mobile bottom nav labels must be readable');
has(memberProfile, /grid-cols-2 gap-3 sm:grid-cols-4/, 'Profile stats must stack into two readable columns on phones');
has(authorPage, /flex-col gap-6 sm:flex-row/, 'Public author header must stack cleanly on phones');

console.log('Professional reader, readable profile and mobile layout checks passed.');
