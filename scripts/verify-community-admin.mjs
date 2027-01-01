// Community administration regression checks (Inkwells / Guild Hall Community / Admin Control Center).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const admin = read('apps/inkrealm-read-create/src/lib/community-admin.functions.ts');
const guild = read('apps/inkrealm-read-create/src/lib/guild.functions.ts');
const shared = read('apps/inkrealm-read-create/src/lib/community.server.ts');
const center = read('apps/inkrealm-read-create/src/components/AdminControlCenter.tsx');
const perms = read('packages/components/platform/permissions.ts');
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ✓', name); } catch (e) { failed++; console.log('  ✗', name, '-', e.message); } };

check('Admin Control Center renders the community center', () => assert.match(center, /<CommunityAdminCenter \/>/));
check('community permissions exist in the shared catalogue', () => { assert.match(perms, /'guild\.manage_communities'/); assert.match(perms, /'guild\.view_audit'/); });
check('no community admin function uses role-family gates any more', () => assert.doesNotMatch(guild, /requirePlatformRole\(/));
check('every exported admin function is signedInFn', () => assert.doesNotMatch(admin, /publicFn/));
const exported = [...admin.matchAll(/export const (\w+) = signedInFn/g)].map(m => m[1]);
check('each admin function checks access server-side', () => {
  for (const name of exported) {
    const body = admin.slice(admin.indexOf(`export const ${name} =`)).split(/\nexport const /)[0];
    assert.match(body, /staffScope\(|communityAccess\(/, `${name} lacks an access check`);
  }
});
check('raw SQL takes user input through params only', () => assert.doesNotMatch(admin, /ILIKE '%\$\{|= '\$\{data\./));
check('archive requires manageAll, suspend requires moderateAll', () => assert.match(guild, /touchesArchive \? access\.manageAll : access\.moderateAll/));
check('official status is Owner/Co-owner only', () => assert.match(admin, /official !== undefined\) requireAccess\(access\.leadership/));
check('self-promotion is blocked', () => { assert.match(admin, /cannot change your own leadership/); assert.match(guild, /cannot change your own moderator assignment/); });
check('founder leadership cannot be revoked', () => assert.match(admin, /founder’s leadership cannot be revoked/));
check('InkDrops monitoring is leadership only', () => assert.match(shared, /canViewInkDrops: leadership/));
check('audit rows are append-only in community code', () => { assert.doesNotMatch(admin + guild + shared, /moderationAndAudit\.(update|delete)/); });
check('report decisions are audited with the report id', () => assert.match(admin, /reportId: report\.id, outcome: status/));
check('closed reports cannot be re-decided', () => assert.match(admin, /already been closed/));
check('lists are paginated (no unlimited loads)', () => assert.match(admin, /LIMIT \$\{PAGE_SIZE\} OFFSET/));
check('InkDrops creation is idempotent and refunds on failure', () => { assert.match(guild, /idempotentReplay: true/); assert.match(guild, /refundInkDrops\(profile\.id, spend\.amount\)/); });

console.log(`\n${exported.length} admin functions inspected.`);
if (failed) { console.log(`${failed} community-admin check(s) failed.`); process.exit(1); }
console.log('Community administration checks passed.');
