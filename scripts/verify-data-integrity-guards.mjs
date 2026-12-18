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
assert.match(openHandler, /analytics_rate_limit_required/, 'public view counting must fail closed until durable rate limiting exists');
assert.doesNotMatch(openHandler, /chapterOpenEvents\.create|chapters\.update|stories\.update/, 'public chapter opens must not create events or mutate popularity counters');

const manageStart = guilds.indexOf('export const manageGuildMember');
const manageEnd = guilds.indexOf('export const listGuildsForSupervision', manageStart);
assert.ok(manageStart >= 0 && manageEnd > manageStart, 'guild member management endpoint must exist');
const manage = guilds.slice(manageStart, manageEnd);
assert.match(manage, /isCreator && !isCurrentLeader && !isPlatformGuildSupervisor\(actor\.roles\)/, 'only creator, current leader or platform supervisors may transfer leadership');
assert.match(manage, /memberRole: 'Member'/, 'previous leaders must be demoted before the new leader is assigned');
assert.match(manage, /Only an active guild member can become Leader/, 'suspended/removed memberships cannot become leaders');

const spendStart = guilds.indexOf('export const createMemberGuild');
const spendEnd = guilds.indexOf('export const getMyInkDropsLedger', spendStart);
assert.ok(spendStart >= 0 && spendEnd > spendStart, 'member guild creation endpoint must exist');
const spend = guilds.slice(spendStart, spendEnd);
assert.match(spend, /Paid guild creation is temporarily paused/, 'paid guild creation must fail closed until atomic debit is supported');
assert.doesNotMatch(spend, /readerProfiles\.update|ledgerTable\.create|guildsTable\.create/, 'unsafe read-modify-write InkDrops spending must not remain active');

const createInviteStart = stories.indexOf('export const createPlatformInvite');
const createInviteEnd = stories.indexOf('export const listMyPlatformInvites', createInviteStart);
const acceptInviteStart = stories.indexOf('export const acceptPlatformInvite');
const acceptInviteEnd = stories.indexOf('export const listMyNotifications', acceptInviteStart);
assert.ok(createInviteStart >= 0 && createInviteEnd > createInviteStart, 'invite creation endpoint must exist');
assert.ok(acceptInviteStart >= 0 && acceptInviteEnd > acceptInviteStart, 'invite acceptance endpoint must exist');
assert.match(stories.slice(createInviteStart, createInviteEnd), /inviteDesignation:designation\|\|null/, 'delegated designation must be stored in its own field');
assert.match(stories.slice(acceptInviteStart, acceptInviteEnd), /\(invite as any\)\.inviteDesignation/, 'accepted designation must come from the structured field');
assert.doesNotMatch(stories.slice(acceptInviteStart, acceptInviteEnd), /Designation: \(\[\^;\]\+\)|moderationAndAudit\.findAll/, 'designation must not be parsed from free-form audit text');

console.log('INKREALM data-integrity safety guards passed.');
