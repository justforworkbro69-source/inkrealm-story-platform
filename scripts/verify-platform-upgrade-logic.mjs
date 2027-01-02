#!/usr/bin/env node
/**
 * Node-script tests for INKREALM's pure platform logic (no test framework in
 * this workspace). Each `.ts` module is transpiled with esbuild into a temp
 * directory and imported, then the behaviour is asserted directly.
 *
 * Run: node scripts/verify-platform-upgrade-logic.mjs
 */
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const outDir = mkdtempSync(join(tmpdir(), 'inkrealm-logic-'));

const modules = [
  'packages/components/platform/member-id.ts',
  'packages/components/platform/announcements.ts',
  'packages/components/platform/inkdrops.ts',
  'packages/components/platform/profile-privacy.ts',
  'packages/components/platform/guilds.ts',
  'packages/components/genres/catalogue.ts',
  'packages/components/platform/genre-catalogue.ts',
  'packages/components/platform/permissions.ts',
  'packages/components/platform/asset-urls.ts',
];

let failures = 0;
let checks = 0;
function check(name, condition, detail = '') {
  checks++;
  if (condition) return;
  failures++;
  console.error(`❌ ${name}${detail ? ` — ${detail}` : ''}`);
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

async function load(rel) {
  const outfile = join(outDir, rel.replace(/[\\/]/g, '__') + '.mjs');
  await build({ entryPoints: [join(root, rel)], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  return import(pathToFileURL(outfile).href);
}

try {
  // ---- Member ID ---------------------------------------------------------
  const memberId = await load('packages/components/platform/member-id.ts');
  for (let i = 0; i < 200; i++) {
    const id = memberId.generateMemberId();
    check(`member id format ${id}`, memberId.MEMBER_ID_PATTERN.test(id) && memberId.isValidMemberId(id));
    check(`member id excludes ambiguous chars ${id}`, !/[01ILO]/.test(id.slice(4)));
  }
  check('member id validates prefix/case', memberId.isValidMemberId('INK-ABCDEFGHJK') === true);
  check('member id rejects malformed', memberId.isValidMemberId('INK-123') === false && memberId.isValidMemberId(null) === false);
  eq('member id input normalisation', memberId.normaliseMemberIdInput('  ink-abcdefghjk '), 'INK-ABCDEFGHJK');

  // ---- Announcements -----------------------------------------------------
  const ann = await load('packages/components/platform/announcements.ts');
  const now = Date.parse('2026-06-01T12:00:00Z');
  eq('draft is draft', ann.effectiveAnnouncementStatus({ status: 'Draft' }, now), 'Draft');
  eq('future scheduled is scheduled', ann.effectiveAnnouncementStatus({ status: 'Scheduled', startsAt: '2026-06-02T00:00:00Z' }, now), 'Scheduled');
  eq('due scheduled is active', ann.effectiveAnnouncementStatus({ status: 'Scheduled', startsAt: '2026-05-31T00:00:00Z' }, now), 'Active');
  eq('active past expiry is expired', ann.effectiveAnnouncementStatus({ status: 'Active', startsAt: '2026-05-31T00:00:00Z', expiresAt: '2026-06-01T11:00:00Z' }, now), 'Expired');
  eq('legacy published reads as active', ann.effectiveAnnouncementStatus({ status: 'Published', publishedAt: '2026-05-01T00:00:00Z' }, now), 'Active');
  eq('paused stays paused', ann.effectiveAnnouncementStatus({ status: 'Paused', startsAt: '2026-05-01T00:00:00Z' }, now), 'Paused');
  check('visible window honours start/end', ann.isAnnouncementVisible({ status: 'Active', startsAt: '2026-05-01T00:00:00Z', expiresAt: '2026-07-01T00:00:00Z' }, now) === true);
  check('hidden before start', ann.isAnnouncementVisible({ status: 'Active', startsAt: '2026-07-01T00:00:00Z' }, now) === false);
  check('hidden after expiry', ann.isAnnouncementVisible({ status: 'Active', startsAt: '2026-05-01T00:00:00Z', expiresAt: '2026-05-02T00:00:00Z' }, now) === false);
  check('draft is never visible', ann.isAnnouncementVisible({ status: 'Draft' }, now) === false);
  eq('persisted status for future start', ann.persistedStatusFor({ status: 'Active', startsAt: '2026-07-01T00:00:00Z' }, now), 'Scheduled');
  eq('persisted status for expired', ann.persistedStatusFor({ status: 'Active', startsAt: '2026-05-01T00:00:00Z', expiresAt: '2026-05-02T00:00:00Z' }, now), 'Expired');
  eq('already-active needs no write', ann.persistedStatusFor({ status: 'Active', startsAt: '2026-05-01T00:00:00Z' }, now), null);
  eq('due scheduled persists Active', ann.persistedStatusFor({ status: 'Scheduled', startsAt: '2026-05-01T00:00:00Z' }, now), 'Active');
  eq('draft is never transitioned by the sweep', ann.persistedStatusFor({ status: 'Draft' }, now), null);
  const w = ann.resolveAnnouncementWindow({ startsAt: null, expiresAt: null, durationDays: 7, now });
  eq('duration days produces expiry', w.expiresAt, new Date(now + 7 * 86400000).toISOString());
  const w2 = ann.resolveAnnouncementWindow({ startsAt: '2026-06-01T00:00:00Z', expiresAt: '2026-06-10T00:00:00Z', durationDays: 7, now });
  eq('explicit expiry wins over duration', w2.expiresAt, '2026-06-10T00:00:00.000Z');
  const w3 = ann.resolveAnnouncementWindow({ startsAt: '2026-06-10T00:00:00Z', expiresAt: '2026-06-01T00:00:00Z', now });
  check('expiry before start is rejected', Boolean(w3.error));
  check('invalid date is rejected', Boolean(ann.resolveAnnouncementWindow({ startsAt: 'not-a-date', now }).error));
  check('formatPlatformTime formats a known instant', ann.formatPlatformTime('2026-06-01T12:00:00Z', 'UTC').includes('2026'));

  // ---- InkDrops ----------------------------------------------------------
  const ink = await load('packages/components/platform/inkdrops.ts');
  check('guild creation costs InkDrops', ink.GUILD_CREATION_COST_INKDROPS > 0);
  eq('null balance reads as unknown', ink.readInkDropsBalance(null), null);
  eq('numeric string balance', ink.readInkDropsBalance('25'), 25);
  check('spend allowed when balance sufficient', ink.checkInkDropsSpend(25, ink.GUILD_CREATION_COST_INKDROPS).ok === true);
  check('spend denied when balance short', ink.checkInkDropsSpend(1, ink.GUILD_CREATION_COST_INKDROPS).ok === false);
  check('spend denied when balance unknown', ink.checkInkDropsSpend(null, ink.GUILD_CREATION_COST_INKDROPS).ok === false);
  eq('spend denial reason', ink.checkInkDropsSpend(1, ink.GUILD_CREATION_COST_INKDROPS).reason, 'insufficient');
  eq('balance after spend', ink.checkInkDropsSpend(25, 10).balanceAfter, 15);
  check('invalid cost rejected', ink.checkInkDropsSpend(25, 0).ok === false && ink.checkInkDropsSpend(25, -5).ok === false);
  check('wouldGoNegative detects negative', ink.wouldGoNegative(-1) === true && ink.wouldGoNegative(0) === false);
  check('idempotency key deterministic', ink.guildCreationIdempotencyKey('u1', 'r1') === ink.guildCreationIdempotencyKey('u1', 'r1'));
  check('idempotency key differs per user', ink.guildCreationIdempotencyKey('u1', 'r1') !== ink.guildCreationIdempotencyKey('u2', 'r1'));
  const debit = ink.buildDebitEntry({ userId: 'u1', amount: 10, balanceBefore: 25, balanceAfter: 15, key: ink.guildCreationIdempotencyKey('u1', 'req1'), reason: 'Guild creation' });
  eq('debit entry records a negative amount', debit.amount, -10);
  eq('debit entry type', debit.type, 'Debit');
  eq('debit entry captures balance movement', [debit.balanceBefore, debit.balanceAfter], [25, 15]);
  check('debit entry never allows negative balance', ink.wouldGoNegative(debit.balanceAfter) === false);

  // ---- Profile privacy ---------------------------------------------------
  const priv = await load('packages/components/platform/profile-privacy.ts');
  eq('default privacy parses from null', priv.parseProfilePrivacy(null), priv.DEFAULT_PROFILE_PRIVACY);
  const parsed = priv.parseProfilePrivacy({ activity: 'Followers', onlineStatus: 'Only me', favorites: 'Public' });
  eq('privacy fields parsed', [parsed.activity, parsed.onlineStatus, parsed.favorites], ['Followers', 'Only me', 'Public']);
  eq('unknown privacy value falls back', priv.parseProfilePrivacy({ activity: 'Bogus' }).activity, priv.DEFAULT_PROFILE_PRIVACY.activity);
  eq('parse from JSON string', priv.parseProfilePrivacy('{"collections":"Only me"}').collections, 'Only me');
  eq('malformed JSON falls back to defaults', priv.parseProfilePrivacy('{oops'), priv.DEFAULT_PROFILE_PRIVACY);
  check('serialise/parse roundtrip', JSON.stringify(priv.parseProfilePrivacy(priv.serialiseProfilePrivacy({ activity: 'Only me' }))).includes('Only me'));
  const owner = { isOwner: true, isFollower: false };
  const other = { isOwner: false, isFollower: false };
  const follower = { isOwner: false, isFollower: true };
  const staff = { isOwner: false, isFollower: false, isStaff: true };
  check('owner always sees private field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Only me' }, 'activity', owner) === true);
  check('non-owner cannot see Only me field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Only me' }, 'activity', other) === false);
  check('staff cannot see Only me field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Only me' }, 'activity', staff) === false);
  check('follower sees Followers field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Followers' }, 'activity', follower) === true);
  check('non-follower cannot see Followers field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Followers' }, 'activity', other) === false);
  check('staff sees Followers field', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Followers' }, 'activity', staff) === true);
  check('public field visible to anyone', priv.canView({ ...priv.DEFAULT_PROFILE_PRIVACY, activity: 'Public' }, 'activity', other) === true);
  check('recently online within window', priv.isRecentlyOnline(new Date(now - 2 * 60000).toISOString(), now) === true);
  check('offline outside window', priv.isRecentlyOnline(new Date(now - 60 * 60000).toISOString(), now) === false);
  check('describeLastActive handles null', typeof priv.describeLastActive(null, now) === 'string');
  check('formatJoinDate formats', typeof priv.formatJoinDate('2025-01-15T00:00:00Z') === 'string');

  // ---- Guilds ------------------------------------------------------------
  const guilds = await load('packages/components/platform/guilds.ts');
  check('official guilds seeded', guilds.OFFICIAL_GUILDS.length >= 4);
  check('official guild names unique', new Set(guilds.OFFICIAL_GUILDS.map(g => g.name)).size === guilds.OFFICIAL_GUILDS.length);
  check('active guild joinable', guilds.canJoinGuild('Active') === true);
  check('suspended guild not joinable', guilds.canJoinGuild('Suspended') === false && guilds.canJoinGuild('Archived') === false);
  check('unspecified guild status defaults to Active', guilds.canJoinGuild(null) === true);
  check('owner/co-owner supervise guilds; Admin needs an explicit grant', guilds.isPlatformGuildSupervisor(['Owner']) && guilds.isPlatformGuildSupervisor(['Co-owner']) && !guilds.isPlatformGuildSupervisor(['Admin']));
  check('member does not supervise', guilds.isPlatformGuildSupervisor(['Reader', 'Author']) === false);
  // Inkwell banner artwork: platform Owner/Co-owner ONLY — not delegated staff
  // (Admin/Secondary Admin), not guild founders/leaders/moderators (whose
  // authority comes from memberships, never from `roles` here).
  check('only Owner/Co-owner can manage an Inkwell banner', guilds.canManageInkwellBanner(['Owner']) === true && guilds.canManageInkwellBanner(['Co-owner']) === true && guilds.canManageInkwellBanner(['Reader', 'Co-owner']) === true);
  check('delegated staff and members cannot manage an Inkwell banner', guilds.canManageInkwellBanner(['Secondary Admin']) === false && guilds.canManageInkwellBanner(['Admin']) === false && guilds.canManageInkwellBanner(['Chief Editor', 'Editor', 'Supermoderator', 'Moderator']) === false && guilds.canManageInkwellBanner(['Author', 'Reader']) === false && guilds.canManageInkwellBanner([]) === false);
  check('banner manager roles are exactly Owner + Co-owner', JSON.stringify([...guilds.INKWELL_BANNER_MANAGER_ROLES]) === JSON.stringify(['Owner', 'Co-owner']));
  const actor = (over = {}) => ({ userId: 'u1', roles: [], guildMemberships: [], moderatorGuildIds: [], ...over });
  const creator = actor();
  check('creator is guild admin', guilds.isGuildAdmin(creator, { creatorUserId: 'u1' }, 'g1') === true);
  check('other user is not guild admin', guilds.isGuildAdmin(actor({ userId: 'u2' }), { creatorUserId: 'u1' }, 'g1') === false);
  check('active Leader membership is guild admin', guilds.isGuildAdmin(actor({ guildMemberships: [{ guildId: 'g1', role: 'Leader', status: 'Active' }] }), {}, 'g1') === true);
  check('pending Leader membership is not guild admin', guilds.isGuildAdmin(actor({ guildMemberships: [{ guildId: 'g1', role: 'Leader', status: 'Pending' }] }), {}, 'g1') === false);
  check('platform supervisor is guild admin anywhere', guilds.isGuildAdmin(actor({ roles: ['Owner'] }), { creatorUserId: 'someone' }, 'g9') === true);
  check('scoped moderator is moderator for assigned guild', guilds.isGuildModerator(actor({ userId: 'u3', moderatorGuildIds: ['g1'] }), 'g1') === true);
  check('scoped moderator is not moderator elsewhere', guilds.isGuildModerator(actor({ userId: 'u3', moderatorGuildIds: ['g1'] }), 'g2') === false);
  check('platform supervisor can post anywhere', guilds.canPostInGuild(actor({ userId: 'u4', roles: ['Admin'], platformSupervisor: true }), 'g9') === true && guilds.canPostInGuild(actor({ userId: 'u5', roles: ['Owner'] }), 'g9') === true);
  check('active member can post', guilds.canPostInGuild(actor({ guildMemberships: [{ guildId: 'g9', role: 'Member', status: 'Active' }] }), 'g9') === true);
  check('left member cannot post', guilds.canPostInGuild(actor({ guildMemberships: [{ guildId: 'g9', role: 'Member', status: 'Left' }] }), 'g9') === false);
  check('plain reader cannot post', guilds.canPostInGuild(actor({ userId: 'u5' }), 'g9') === false);
  check('only platform supervisors create official guilds', guilds.canCreateOfficialGuild(['Admin']) === true && guilds.canCreateOfficialGuild(['Reader']) === false);
  check('creator can transfer guild leadership', guilds.canTransferGuildLeadership(creator, { creatorUserId: 'u1' }, 'g1') === true);
  check('active Leader can transfer guild leadership', guilds.canTransferGuildLeadership(actor({ guildMemberships: [{ guildId: 'g1', role: 'Leader', status: 'Active' }] }), {}, 'g1') === true);
  check('guild moderator cannot transfer guild leadership', guilds.canTransferGuildLeadership(actor({ userId: 'u3', moderatorGuildIds: ['g1'] }), { creatorUserId: 'u1' }, 'g1') === false);
  check('platform supervisor can transfer guild leadership', guilds.canTransferGuildLeadership(actor({ roles: ['Admin'] }), { creatorUserId: 'u1' }, 'g1') === true);
  check('plain member cannot transfer guild leadership', guilds.canTransferGuildLeadership(actor({ userId: 'u2', guildMemberships: [{ guildId: 'g1', role: 'Member', status: 'Active' }] }), { creatorUserId: 'u1' }, 'g1') === false);

  // ---- Genre catalogue ---------------------------------------------------
  const cat = await load('packages/components/genres/catalogue.ts');
  const flat = cat.buildCatalogue();
  check('flat catalogue built', Array.isArray(flat) && flat.length > 0);
  check('genre display name resolves known key', cat.genreDisplayName('fantasy') !== 'fantasy' && cat.genreDisplayName('fantasy').length > 0);
  check('normaliseGenreKey lowercases/slugifies', cat.normaliseGenreKey('  Science Fiction ') === 'science-fiction');
  const forms = cat.genreFilterForms('fantasy');
  check('filter forms include parent key', forms.map(f => f.toLowerCase()).includes('fantasy'));
  check('filter forms expand children (fantasy family)', forms.length > 1);
  const normalised = cat.normaliseGenreList(['Fantasy', 'fantasy', 'science fiction', 'Bogus Genre']);
  check('normaliseGenreList dedupes', normalised.length === new Set(normalised).size);
  check('normaliseGenreList keeps valid entries', normalised.some(g => String(g).toLowerCase().includes('fantasy')));
  eq('normaliseGenreList slugifies unknown free text', normalised[normalised.length - 1], 'bogus-genre');
  check('isKnownGenre accepts catalogue keys', cat.isKnownGenre('fantasy') === true);
  check('isKnownGenre rejects unknown text', cat.isKnownGenre('bogus-genre') === false);
  check('primary genre resolves from list', cat.resolvePrimaryGenre(['fantasy', 'romance'], null) === 'fantasy');
  check('explicit primary genre honoured when present', cat.resolvePrimaryGenre(['fantasy', 'romance'], 'romance') === 'romance');
  check('unknown explicit primary falls back to first', cat.resolvePrimaryGenre(['fantasy', 'romance'], 'bogus') === 'fantasy');
  check('primary genre empty for empty list', cat.resolvePrimaryGenre([], null) === '');
  const parent = cat.parentGenreKeyOf('fantasy');
  check('parentGenreKeyOf returns a string or null', parent === null || typeof parent === 'string');
  // ---- Staff authority / permissions engine -------------------------------
  const perms = await load('packages/components/platform/permissions.ts');
  check('every role family has at least one permission', perms.ROLE_FAMILIES.every(family => family.length > 0));
  check('Owner receives every permission', perms.ROLE_PERMISSIONS.Owner.length === perms.ALL_PERMISSIONS.length);
  check('Co-owner receives every permission', perms.ROLE_PERMISSIONS['Co-owner'].length === perms.ALL_PERMISSIONS.length);
  check('Editor cannot approve submissions outright', perms.hasPermission(perms.ROLE_PERMISSIONS.Editor, 'editorial.approve_submission') === false);
  check('Editor can recommend approval', perms.hasPermission(perms.ROLE_PERMISSIONS.Editor, 'editorial.recommend_approval') === true);
  check('Moderator cannot view staff management permission', perms.hasPermission(perms.ROLE_PERMISSIONS.Moderator, 'platform.manage_staff') === false);
  check('Secondary Admin inherits Admin capabilities', perms.canonicalRole('Admin') === 'Secondary Admin');
  check('unknown canonical role is blank', perms.canonicalRole('Guildmaster') === '');
  check('role hierarchy order holds', perms.roleRank('Owner') < perms.roleRank('Co-owner') && perms.roleRank('Co-owner') < perms.roleRank('Secondary Admin') && perms.roleRank('Chief Editor') < perms.roleRank('Editor'));
  check('every assignable role has a dashboard', perms.APPOINTABLE_ROLES.every(role => Boolean(perms.ROLE_DASHBOARDS[role])));
  check('dashboards resolve to distinct paths', new Set(Object.values(perms.DASHBOARD_PATHS)).size === Object.values(perms.DASHBOARD_PATHS).length);
  check('dashboardForRoles prefers the highest role', perms.dashboardForRoles(['Editor', 'Chief Editor']) === 'chief-editor');
  check('leadership is limited to Owner/Co-owner', perms.isLeadership(['Co-owner']) === true && perms.isLeadership(['Secondary Admin']) === false);
  check('staff tokens round-trip', (() => {
    const note = perms.composeGrantNotes('Promoted by owner', { designation: 'Chief Editor', permissions: ['editorial.assign_editors', 'staff.tasks'], status: 'Active' });
    const parsed = perms.parseStaffTokens(note);
    return parsed.designation === 'Chief Editor' && parsed.status === 'Active' && parsed.permissions.includes('editorial.assign_editors') && parsed.human === 'Promoted by owner';
  })());
  check('suspended staff tokens parse', perms.parseStaffTokens('[staff:Editor] [status:Suspended]').status === 'Suspended');
  check('permission list parsing drops invalid entries', perms.parsePermissionList('staff.tasks, not.a.perm').join(',') === 'staff.tasks');
  check('permission list parsing accepts arrays', perms.parsePermissionList(['staff.tasks']).length === 1);
  const editorRow = { role: 'Editor', active: true, staffDesignation: 'Editor', grantNotes: '' };
  const chiefRow = { role: 'Editor', active: true, staffDesignation: 'Chief Editor', grantNotes: '' };
  check('effectiveRole reflects designation over base option', perms.effectiveRole(chiefRow) === 'Chief Editor');
  check('effectiveRole keeps base when no designation', perms.effectiveRole(editorRow) === 'Editor');
  check('effectiveRole rejects mismatched designation', perms.effectiveRole({ role: 'Moderator', active: true, staffDesignation: 'Chief Editor', grantNotes: '' }) === 'Moderator');
  check('suspended rows resolve to suspended status', perms.resolveStaffStatus({ active: true, staffStatus: 'Suspended' }) === 'Suspended');
  check('inactive rows resolve to removed status', perms.resolveStaffStatus({ active: false }) === 'Removed');
  const suspendedRows = perms.effectiveRoles([{ role: 'Editor', active: true, staffDesignation: 'Editor', staffStatus: 'Suspended', grantNotes: '' }]);
  check('suspended staff contribute no roles', suspendedRows.length === 0);
  // ---- Issue 1: Invited (unaccepted) staff appointments grant nothing ------
  const invitedActiveRow = { role: 'Editor', active: true, staffDesignation: 'Editor', staffStatus: 'Invited', grantNotes: '' };
  const invitedInactiveRow = { role: 'Admin', active: false, staffDesignation: 'Secondary Admin', staffStatus: 'Invited', grantNotes: '' };
  const invitedLegacyTokenRow = { role: 'Moderator', active: true, grantNotes: '[staff:Supermoderator] [perms:platform.manage_staff] [status:Invited] pending' };
  check('isPendingStaffRow identifies invited rows', perms.isPendingStaffRow(invitedActiveRow) === true);
  check('isPendingStaffRow is false for active rows', perms.isPendingStaffRow({ role: 'Editor', active: true, staffStatus: 'Active' }) === false);
  check('isPendingStaffRow is false for suspended rows', perms.isPendingStaffRow({ role: 'Editor', active: true, staffStatus: 'Suspended' }) === false);
  check('invited staff contribute no roles (active row)', perms.effectiveRoles([invitedActiveRow]).length === 0);
  check('invited staff contribute no roles (inactive pre-sync row)', perms.effectiveRoles([invitedInactiveRow]).length === 0);
  check('invited staff contribute no roles (legacy grant-note token)', perms.effectiveRoles([invitedLegacyTokenRow]).length === 0);
  check('invited staff hold no permissions', perms.resolvePermissions([invitedActiveRow, invitedInactiveRow, invitedLegacyTokenRow]).length === 0);
  check('invited staff resolve no dashboard', perms.dashboardForRoles(perms.effectiveRoles([invitedActiveRow])) === 'none');
  check('active appointments still grant roles', perms.effectiveRoles([{ role: 'Editor', active: true, staffDesignation: 'Chief Editor', grantNotes: '' }]).includes('Chief Editor'));
  check('active appointments still grant permissions', perms.resolvePermissions([{ role: 'Editor', active: true, staffDesignation: 'Editor', grantNotes: '' }]).includes('editorial.recommend_approval'));
  check('mixed rows: only accepted appointments count', (() => {
    const rows = [invitedActiveRow, { role: 'Moderator', active: true, staffDesignation: 'Moderator', staffStatus: 'Active', grantNotes: '' }];
    const roles = perms.effectiveRoles(rows);
    return roles.length === 1 && roles[0] === 'Moderator';
  })());
  check('inactive invited row still resolves to Invited status', perms.resolveStaffStatus({ active: false, staffStatus: 'Invited' }) === 'Invited');
  check('inactive invited row resolves to Invited via grant-note token', perms.resolveStaffStatus({ active: false, grantNotes: '[staff:Supermoderator] [status:Invited]' }) === 'Invited');
  check('inactive non-invited row still resolves to Removed', perms.resolveStaffStatus({ active: false, grantNotes: '[staff:Editor] [status:Active]' }) === 'Removed');
  check('staff tokens carry the Invited status', perms.parseStaffTokens(perms.composeGrantNotes('pending', { designation: 'Chief Editor', status: 'Invited' })).status === 'Invited');

  // ---- Issue 2: staff directory access policy ------------------------------------------------
  check('Owner and Co-owner may view the staff directory', perms.canManageStaffDirectory({ roles: ['Owner'], permissions: [] }) === true && perms.canManageStaffDirectory({ roles: ['Co-owner'], permissions: [] }) === true);
  check('explicit platform.manage_staff may view the staff directory', perms.canManageStaffDirectory({ roles: ['Chief Editor'], permissions: ['platform.manage_staff'] }) === true);
  check('platform.overview alone cannot view the staff directory', perms.canManageStaffDirectory({ roles: ['Secondary Admin'], permissions: ['platform.overview'] }) === false);
  check('other permissions cannot view the staff directory', perms.canManageStaffDirectory({ roles: ['Moderator'], permissions: ['moderation.view_reports', 'editorial.view_submissions'] }) === false);
  check('invited staff gain no directory access until accepted', (() => {
    const rows = [{ role: 'Editor', active: false, staffStatus: 'Invited', permissions: '["platform.manage_staff"]', grantNotes: '', staffDesignation: 'Secondary Admin' }];
    return perms.canManageStaffDirectory({ roles: perms.effectiveRoles(rows), permissions: perms.resolvePermissions(rows) }) === false;
  })());

  // ---- Privacy: general staff directory carries no email addresses ---------------------------
  const dirEntry = perms.buildStaffDirectoryEntry({ userId: 'u1', name: 'Amina N.', email: 'amina@example.com', primaryRole: 'Moderator', roles: ['Moderator'] });
  check('staff directory entry exposes user id, name and working role only', Boolean(dirEntry) && dirEntry.userId === 'u1' && dirEntry.name === 'Amina N.' && dirEntry.primaryRole === 'Moderator');
  check('staff directory entry has no email field', Boolean(dirEntry) && !Object.prototype.hasOwnProperty.call(dirEntry, 'email') && !JSON.stringify(dirEntry).includes('amina@example.com'));
  check('staff directory entry keys are exactly userId, name, primaryRole, roles', Boolean(dirEntry) && Object.keys(dirEntry).sort().join(',') === 'name,primaryRole,roles,userId');
  check('staff directory entry hides an email-shaped display name', (() => {
    const entry = perms.buildStaffDirectoryEntry({ userId: 'u2', name: 'amina@example.com', email: 'amina@example.com', primaryRole: 'Editor', roles: ['Editor'] });
    return Boolean(entry) && entry.name === 'Staff member' && !JSON.stringify(entry).includes('@');
  })());
  check('staff directory entry falls back to neutral label for empty name', (() => {
    const entry = perms.buildStaffDirectoryEntry({ userId: 'u3', name: '', email: 'x@example.com', primaryRole: 'Chief Editor', roles: ['Chief Editor'] });
    return Boolean(entry) && entry.name === 'Staff member';
  })());
  check('staff directory entry excludes pending (invited) appointments', perms.buildStaffDirectoryEntry({ userId: 'u4', name: 'Pending', roles: perms.effectiveRoles([{ role: 'Editor', active: false, staffStatus: 'Invited', staffDesignation: 'Editor' }]) }) === null);
  check('staff directory entry excludes non-staff roles', perms.buildStaffDirectoryEntry({ userId: 'u5', name: 'Author', primaryRole: 'Author', roles: ['Author'] }) === null && perms.buildStaffDirectoryEntry({ userId: 'u6', name: 'Reader', primaryRole: 'Reader', roles: ['Reader'] }) === null);
  check('staff directory entry keeps every staff appointment role', (() => {
    const entry = perms.buildStaffDirectoryEntry({ userId: 'u7', name: 'Lead', primaryRole: 'Co-owner', roles: ['Co-owner', 'Owner'] });
    return Boolean(entry) && entry.roles.includes('Owner') && entry.roles.includes('Co-owner') && entry.primaryRole === 'Co-owner';
  })());

  // ---- Privacy: permission catalogue is for authenticated, active staff only ----------------
  check('active staff roles pass the catalogue gate', perms.isActiveStaff(['Moderator']) === true && perms.isActiveStaff(['Owner']) === true && perms.isActiveStaff(['Secondary Admin']) === true);
  check('non-staff roles are rejected by the catalogue gate', perms.isActiveStaff(['Reader']) === false && perms.isActiveStaff(['Author']) === false && perms.isActiveStaff([]) === false);
  check('invited staff are rejected by the catalogue gate', perms.isActiveStaff(perms.effectiveRoles([{ role: 'Editor', active: false, staffStatus: 'Invited', staffDesignation: 'Chief Editor' }])) === false);
  check('suspended staff are rejected by the catalogue gate', perms.isActiveStaff(perms.effectiveRoles([{ role: 'Editor', active: true, staffStatus: 'Suspended', staffDesignation: 'Editor' }])) === false);
  check('staff appointment role helper distinguishes staff from Author/Reader', perms.isStaffAppointmentRole('Chief Editor') === true && perms.isStaffAppointmentRole('Author') === false && perms.isStaffAppointmentRole('Reader') === false && perms.isStaffAppointmentRole('') === false);
  const resolvedPerms = perms.resolvePermissions([{ role: 'Chief Editor', active: true, grantNotes: '' }]);
  check('resolvePermissions includes role defaults', resolvedPerms.includes('editorial.assign_editors'));
  const overridePerms = perms.resolvePermissions([{ role: 'Moderator', active: true, permissions: 'analytics.platform' }]);
  check('explicit permissions extend role defaults', overridePerms.includes('analytics.platform') && overridePerms.includes('moderation.view_reports'));
  const tokenPerms = perms.resolvePermissions([{ role: 'Moderator', active: true, grantNotes: '[perms:analytics.platform] pre-sync override' }]);
  check('pre-sync grant-note tokens extend role defaults', tokenPerms.includes('analytics.platform'));
  check('sensitive permissions are declared', perms.SENSITIVE_PERMISSIONS.includes('platform.manage_staff'));
  const appointOk = perms.checkRoleAssignment({ actorRoles: ['Owner'], actorPermissions: perms.ROLE_PERMISSIONS.Owner, targetRoles: ['Reader'], nextRole: 'Chief Editor' });
  check('owner can appoint a Chief Editor', appointOk.ok === true);
  const appointSelfRank = perms.checkRoleAssignment({ actorRoles: ['Secondary Admin'], actorPermissions: perms.ROLE_PERMISSIONS['Secondary Admin'], targetRoles: ['Reader'], nextRole: 'Chief Editor' });
  check('secondary admin cannot appoint peer leadership', appointSelfRank.ok === false);
  const appointLower = perms.checkRoleAssignment({ actorRoles: ['Chief Editor'], actorPermissions: ['platform.manage_staff'], targetRoles: ['Reader'], nextRole: 'Editor' });
  check('delegated staff manager can appoint lower-ranked roles', appointLower.ok === true);
  const appointHigher = perms.checkRoleAssignment({ actorRoles: ['Chief Editor'], actorPermissions: ['platform.manage_staff'], targetRoles: ['Reader'], nextRole: 'Chief Editor' });
  check('delegated staff manager cannot appoint at own rank or above', appointHigher.ok === false);
  const protectOwner = perms.checkRoleAssignment({ actorRoles: ['Owner'], actorPermissions: perms.ROLE_PERMISSIONS.Owner, targetRoles: ['Owner'], removing: true });
  check('the Owner role is protected from staff management', protectOwner.ok === false);
  const appointOwner = perms.checkRoleAssignment({ actorRoles: ['Co-owner'], actorPermissions: perms.ROLE_PERMISSIONS['Co-owner'], targetRoles: ['Reader'], nextRole: 'Owner' });
  check('Co-owner cannot mint an Owner', appointOwner.ok === false);
  const appointPeer = perms.checkRoleAssignment({ actorRoles: ['Co-owner'], actorPermissions: perms.ROLE_PERMISSIONS['Co-owner'], targetRoles: ['Reader'], nextRole: 'Co-owner' });
  check('Co-owner cannot appoint another Co-owner', appointPeer.ok === false);
  check('only owner-co-owner can grant sensitive permissions', perms.checkExtraPermissions(['Secondary Admin'], ['platform.manage_staff']).ok === false && perms.checkExtraPermissions(['Owner'], ['platform.manage_staff']).ok === true);
  check('task status flow allows New -> Assigned', perms.canTransitionTaskStatus('New', 'Assigned') === true);
  check('task status flow blocks Completed -> New', perms.canTransitionTaskStatus('Completed', 'New') === false);
  check('overdue flag detects past deadlines', perms.isTaskOverdue({ deadline: '2020-01-01T00:00:00Z', staffTaskStatus: 'In Progress' }, Date.parse('2026-01-01T00:00:00Z')) === true);
  check('completed tasks are never overdue', perms.isTaskOverdue({ deadline: '2020-01-01T00:00:00Z', staffTaskStatus: 'Completed' }, Date.parse('2026-01-01T00:00:00Z')) === false);
  const sorted = perms.sortStaffTasks([
    { id: 'a', deadline: '2030-01-01T00:00:00Z', staffTaskStatus: 'In Progress', taskPriority: 'Low', createdAt: '2025-01-01' },
    { id: 'b', deadline: '2020-01-01T00:00:00Z', staffTaskStatus: 'In Progress', taskPriority: 'High', createdAt: '2025-01-02' },
    { id: 'c', deadline: '2030-01-01T00:00:00Z', staffTaskStatus: 'In Progress', taskPriority: 'High', createdAt: '2024-01-01' },
  ], Date.parse('2026-01-01T00:00:00Z'));
  check('task sort surfaces overdue tasks first, then priority', sorted[0].id === 'b' && sorted[1].id === 'c' && sorted[sorted.length - 1].id === 'a');
  check('permission matrix covers every role', perms.permissionMatrix().length >= 7);
  check('permission labels resolve', perms.permissionLabel('staff.tasks').length > 0);
  const audit = perms.buildStaffAuditRecord({ actorUserId: 'u1', actorRole: 'Owner', action: 'Role changed', targetUserId: 'u2', targetRole: 'Editor', summary: 'Promoted', detail: 'Reason: strong work', at: '2026-01-01T00:00:00Z' });
  check('staff audit record marks targetType Staff Authority', audit.targetType === 'Staff Authority' && audit.caseType === 'Security');
  check('roleSatisfies matches family aliases', perms.roleSatisfies(['Secondary Admin'], ['Admin']) === true);

  const pc = await load('packages/components/platform/genre-catalogue.ts');
  check('platform genre-catalogue re-exports filter forms', typeof pc.genreFilterForms === 'function');

  // ---- Asset URL safety --------------------------------------------------
  const asset = await load('packages/components/platform/asset-urls.ts');
  check('accepts https asset URL', asset.isSafeAssetUrl('https://cdn.example.com/cover.png') === true);
  check('accepts root-relative app path', asset.isSafeAssetUrl('/uploads/cover.png') === true);
  check('accepts localhost http for development', asset.isSafeAssetUrl('http://localhost:3000/x.png') === true);
  check('rejects javascript: URLs', asset.isSafeAssetUrl('javascript:alert(1)') === false);
  check('rejects data: URLs', asset.isSafeAssetUrl('data:image/svg+xml,<svg/>') === false);
  check('rejects file: URLs', asset.isSafeAssetUrl('file:///etc/passwd') === false);
  check('rejects blob: URLs', asset.isSafeAssetUrl('blob:https://example.com/uuid') === false);
  check('rejects ftp: URLs', asset.isSafeAssetUrl('ftp://example.com/x') === false);
  check('rejects protocol-relative URLs', asset.isSafeAssetUrl('//evil.example.com/x') === false);
  check('rejects bare relative strings', asset.isSafeAssetUrl('x.png') === false);
  check('rejects embedded credentials', asset.isSafeAssetUrl('https://user:pass@example.com/x') === false);
  check('rejects empty and non-strings', asset.isSafeAssetUrl('') === false && asset.isSafeAssetUrl(null) === false);
  check('rejects overlong URLs', asset.isSafeAssetUrl('https://example.com/' + 'a'.repeat(2100)) === false);

  console.log(`\n${checks - failures}/${checks} checks passed across ${modules.length} modules.`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('✅ Platform logic checks passed.');
