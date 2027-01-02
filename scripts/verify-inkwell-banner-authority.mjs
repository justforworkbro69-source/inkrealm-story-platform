// Inkwell banner authority checks.
//
// Rule under test: an Inkwell's banner image (upload / replace / remove /
// focal point) may be changed ONLY by the platform Owner and Co-owner. The
// upload control must be invisible to everyone else, and every server write
// path that can touch `guildBanner` must re-check the same rule server-side.
// Emblems are intentionally out of scope (guild/staff emblem editing remains).
//
// Run: node scripts/verify-inkwell-banner-authority.mjs
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const guildsPure = read('packages/components/platform/guilds.ts');
const shared = read('apps/inkrealm-read-create/src/lib/community.server.ts');
const guild = read('apps/inkrealm-read-create/src/lib/guild.functions.ts');
const adminFns = read('apps/inkrealm-read-create/src/lib/community-admin.functions.ts');
const bannerEditor = read('apps/inkrealm-read-create/src/components/inkwells/BannerEditor.tsx');
const manageTab = read('apps/inkrealm-read-create/src/components/inkwells/ManageTab.tsx');
const inkwellPage = read('apps/inkrealm-read-create/src/components/inkwells/InkwellPage.tsx');
const createDialog = read('apps/inkrealm-read-create/src/components/inkwells/CreateInkwellDialog.tsx');
const supervision = read('apps/inkrealm-read-create/src/components/GuildSupervisionPanel.tsx');
const communityDetail = read('apps/inkrealm-read-create/src/components/community-admin/CommunityDetail.tsx');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ✓', name); } catch (e) { failed++; console.log('  ✗', name, '-', e.message); } };
const bodyOf = (src, name) => {
  const start = src.indexOf(`export const ${name} =`);
  assert.notEqual(start, -1, `${name} not found`);
  const rest = src.slice(start + 1);
  const next = rest.search(/\nexport const \w+ =/);
  return next === -1 ? rest : rest.slice(0, next);
};

// --- Pure policy ------------------------------------------------------------
check('pure policy: banner managers are exactly Owner + Co-owner', () => {
  assert.match(guildsPure, /INKWELL_BANNER_MANAGER_ROLES[^=]*= \[('Owner', 'Co-owner'|'Owner',\s*'Co-owner')\]/);
  const fn = guildsPure.slice(guildsPure.indexOf('export function canManageInkwellBanner'));
  const fnBody = fn.slice(0, fn.indexOf('\n}') + 2);
  assert.match(fnBody, /INKWELL_BANNER_MANAGER_ROLES\.includes/);
  assert.doesNotMatch(fnBody, /Admin|manage_communities|platformSupervisor/);
});
check('server access resolves banner permission from leadership roles only', () => {
  assert.match(shared, /canManageInkwellBanner: canManageInkwellBanner\(roles\)/);
  // A manage_communities grant must NOT widen banner rights.
  assert.doesNotMatch(shared, /canManageInkwellBanner: (manageAll|has\('guild\.manage_communities'\))/);
});

// --- Server write paths -------------------------------------------------------
check('dedicated Owner/Co-owner banner endpoint exists and verifies its write', () => {
  const body = bodyOf(guild, 'updateInkwellBanner');
  assert.match(body, /requireAccess\(access\.canManageInkwellBanner, 'Only the platform Owner and Co-owner can change an Inkwell banner\.'\)/);
  assert.match(body, /verifyImageAsset\(data\.banner, 'banner', guild\.id\)/);
  assert.match(body, /could not be confirmed/); // re-read confirmation before success
  assert.match(body, /auditGuild\(guild\.id, action/);
});
check('updateGuildSettings rejects banner changes from non-leadership before writing', () => {
  const body = bodyOf(guild, 'updateGuildSettings');
  assert.match(body, /const touchesBanner = Boolean\(data\.banner\)/);
  assert.match(body, /if \(touchesBanner\) requireAccess\(access\.canManageInkwellBanner/);
  const gateAt = body.indexOf('access.canManageInkwellBanner');
  const verifyAt = body.indexOf("verifyImageAsset(data.banner, 'banner', guild.id)");
  assert.ok(gateAt > -1 && verifyAt > -1 && gateAt < verifyAt, 'banner gate must run before banner verification/write');
});
check('member Inkwell creation refuses a banner from non-leadership before charging', () => {
  const body = bodyOf(guild, 'createMemberGuild');
  assert.match(body, /requireAccess\(access\.canManageInkwellBanner, 'Only the platform Owner and Co-owner can upload an Inkwell banner\./);
  const gateAt = body.indexOf('access.canManageInkwellBanner');
  const chargeAt = body.indexOf('debitInkDrops(profile.id');
  assert.ok(gateAt > -1 && chargeAt > -1 && gateAt < chargeAt, 'banner gate must run before the InkDrops debit');
});
check('official Inkwell creation refuses a banner from non-leadership', () => {
  const body = bodyOf(guild, 'adminCreateOfficialGuild');
  assert.match(body, /if \(data\.banner\) requireAccess\(access\.canManageInkwellBanner/);
});
check('viewer flags expose the banner permission (and nothing wider)', () => {
  assert.match(bodyOf(guild, 'getInkwell'), /canManageInkwellBanner: scope \? canManageInkwellBanner\(scope\.access\.roles\) : false/);
  assert.match(bodyOf(guild, 'getGuildCreationQuote'), /canManageInkwellBanner: access \? canManageInkwellBanner\(access\.roles\) : false/);
  assert.match(guild, /canManageInkwellBanner: access\.canManageInkwellBanner/); // supervision directory
  assert.match(adminFns, /canManageInkwellBanner: a\.canManageInkwellBanner/); // admin access view
});

// --- UI visibility ------------------------------------------------------------
check('Inkwell Manage tab shows the uploader only to Owner/Co-owner', () => {
  assert.match(manageTab, /canManageBanner\s*\?\s*\(?\s*<InkwellBannerUploader/);
  assert.match(manageTab, /: <InkwellBannerLocked guild=\{guild\} \/>/);
  assert.doesNotMatch(manageTab, /<BannerEditor[\s>]/); // no direct editor for guild admins
});
check('Inkwell header banner shortcut is leadership-only', () => {
  assert.match(inkwellPage, /viewer\.canManageInkwellBanner && \(/);
  assert.match(inkwellPage, /Change banner/);
  assert.match(inkwellPage, /canManageBanner=\{viewer\.canManageInkwellBanner\}/);
});
check('create-Inkwell banner step is leadership-only and sends no banner otherwise', () => {
  assert.match(createDialog, /canManageBanner \? \([\s\S]*?<BannerEditor/);
  assert.match(createDialog, /\.\.\.\(canManageBanner \? \{ banner: banner\.url \|\| undefined/);
});
check('staff image editor defaults the banner shut and keeps emblem saves emblem-only', () => {
  const start = supervision.indexOf('export function StaffImageEditor');
  assert.notEqual(start, -1);
  const body = supervision.slice(start);
  assert.match(body, /canManageBanner = false/);
  assert.match(body, /canManageBanner\s*\n?\s*\? <InkwellBannerUploader/);
  assert.match(body, /: <InkwellBannerLocked guild=\{guild\} \/>/);
  assert.doesNotMatch(body, /banner: banner\.url/);
});
check('both staff surfaces pass the server-verified banner flag through', () => {
  assert.match(supervision, /canManageBanner=\{data\?\.access\.canManageInkwellBanner \?\? false\}/);
  assert.match(communityDetail, /canManageBanner=\{access\.canManageInkwellBanner\}/);
});
check('uploader saves through the gated endpoint; locked view explains the rule', () => {
  assert.match(bannerEditor, /await updateInkwellBanner\(\{ data: \{/);
  assert.match(bannerEditor, /result\.banner !== banner\.url/);
  const locked = bannerEditor.slice(bannerEditor.indexOf('export function InkwellBannerLocked'));
  assert.match(locked, /Only the platform Owner and Co-owner can change this Inkwell/);
});
check('no ungated <BannerEditor> remains outside the creation dialog', () => {
  const root = new URL('../apps/inkrealm-read-create/src/components/', import.meta.url);
  const offenders = [];
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(new URL(entry.name + '/', dir), nextRel);
      else if (entry.name.endsWith('.tsx')) {
        const text = readFileSync(new URL(entry.name, dir), 'utf8');
        if (/<BannerEditor[\s>]/.test(text) && nextRel !== 'inkwells/CreateInkwellDialog.tsx' && nextRel !== 'inkwells/BannerEditor.tsx') offenders.push(nextRel);
      }
    }
  };
  walk(root, '');
  assert.deepEqual(offenders, [], `ungated BannerEditor in: ${offenders.join(', ')}`);
});

console.log('');
if (failed) { console.log(`${failed} inkwell-banner-authority check(s) failed.`); process.exit(1); }
console.log('Inkwell banner authority checks passed (Owner/Co-owner only).');
