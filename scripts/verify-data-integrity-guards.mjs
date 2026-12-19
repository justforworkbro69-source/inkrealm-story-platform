#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const stories = read('../apps/inkrealm-read-create/src/lib/stories.functions.ts');
const guilds = read('../apps/inkrealm-read-create/src/lib/guild.functions.ts');

const openStart = stories.indexOf('export const recordPublishedChapterOpen');
const openEnd = stories.indexOf('export const listGuildHallPosts', openStart);
assert.ok(openStart >= 0 && openEnd > openStart, 'chapter-open endpoint must exist');
const openHandler = stories.slice(openStart, openEnd);
assert.match(openHandler, /OPEN_EVENT_WINDOW_MS/, 'public view counting must be window-throttled');
assert.match(openHandler, /OPEN_EVENT_WINDOW_LIMIT/, 'public view counting must enforce a per-window cap');

const manageStart = guilds.indexOf('export const manageGuildMember');
const manageEnd = guilds.indexOf('export const listGuildsForSupervision', manageStart);
assert.ok(manageStart >= 0 && manageEnd > manageStart, 'guild member management endpoint must exist');
const manage = guilds.slice(manageStart, manageEnd);
assert.match(manage, /canTransferGuildLeadership\(/, 'leadership transfer must run the creator/leader/supervisor guard');
assert.match(manage, /memberRole: 'Member'/, 'previous leaders must be demoted before the new leader is assigned');
assert.match(manage, /Only an active .*[Mm]ember can become Leader/, 'suspended/removed memberships cannot become leaders');

const spendStart = guilds.indexOf('export const createMemberGuild');
const spendEnd = guilds.indexOf('export const getMyInkDropsLedger', spendStart);
assert.ok(spendStart >= 0 && spendEnd > spendStart, 'member guild creation endpoint must exist');
const spend = guilds.slice(spendStart, spendEnd);
assert.match(spend, /debitInkDropsAtomically\(/, 'guild creation must debit InkDrops through the atomic CAS helper');
assert.match(spend, /requestKey/, 'paid creation must be idempotent per request key');
assert.match(spend, /idempotentReplay/, 'idempotent replays must not double-charge');
assert.doesNotMatch(spend, /readerProfiles\.update/, 'raw read-modify-write balance updates must not exist');

const createInviteStart = stories.indexOf('export const createPlatformInvite');
const createInviteEnd = stories.indexOf('export const listMyPlatformInvites', createInviteStart);
const acceptInviteStart = stories.indexOf('export const acceptPlatformInvite');
const acceptInviteEnd = stories.indexOf('export const listMyNotifications', acceptInviteStart);
assert.ok(createInviteStart >= 0 && createInviteEnd > createInviteStart, 'invite creation endpoint must exist');
assert.ok(acceptInviteStart >= 0 && acceptInviteEnd > acceptInviteStart, 'invite acceptance endpoint must exist');
assert.match(stories.slice(createInviteStart, createInviteEnd), /inviteDesignation:designation/, 'delegated designation must be stored in its own field');
assert.match(stories.slice(acceptInviteStart, acceptInviteEnd), /optionalField<string>\(invite,'inviteDesignation'\)/, 'accepted designation must come from the structured field');
assert.doesNotMatch(stories.slice(acceptInviteStart, acceptInviteEnd), /Designation: \(\[\^;\]\+\)|moderationAndAudit\.findAll/, 'designation must not be parsed from free-form audit text');


const assetHelper = read('../packages/components/platform/asset-url.ts');
const profileFunctions = read('../apps/inkrealm-read-create/src/lib/platform.functions.ts');
const studioFunctions = read('../apps/inkrealm-writer-s-studio/src/lib/studio.functions.ts');
assert.match(assetHelper, /url\.hostname\.toLowerCase\(\) === 'tables\.zite\.com'/, 'uploaded assets must be restricted to Zite organization storage');
assert.match(stories, /safeAsset\(\)/, 'story covers, profile images, manuscripts and hero banners must use trusted asset validation');
assert.match(profileFunctions, /safeAsset\(\)|isSafeAssetUrl/, 'reader profile and announcement image uploads must use trusted asset validation');
assert.match(guilds, /safeAsset\(\)/, 'Guild Hall images, banners and emblems must use trusted asset validation');
assert.match(studioFunctions, /safeAsset\(\)/, 'Writer Studio cover and manuscript uploads must use trusted asset validation');

console.log('INKREALM data-integrity safety guards passed.');
