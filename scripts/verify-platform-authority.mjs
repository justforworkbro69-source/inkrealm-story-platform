import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const stories = read('apps/inkrealm-read-create/src/lib/stories.functions.ts');
const help = read('apps/inkrealm-read-create/src/lib/help.functions.ts');
const admin = read('apps/inkrealm-read-create/src/routes/admin.tsx');
const controlCenter = read('apps/inkrealm-read-create/src/components/AdminControlCenter.tsx');
const administrator = read('apps/inkrealm-read-create/src/routes/administrator.tsx');
const operations = read('apps/inkrealm-read-create/src/components/OwnerOperationsPanel.tsx');
const invitePanel = read('apps/inkrealm-read-create/src/components/InvitePanel.tsx');
const home = read('apps/inkrealm-read-create/src/routes/index.tsx');
const policy = read('apps/inkrealm-read-create/src/components/PolicyManagementPanel.tsx');
const staffLinks = read('apps/inkrealm-read-create/src/components/StaffPortalLinks.tsx');
const staffFns = read('apps/inkrealm-read-create/src/lib/staff.functions.ts');
const permissions = read('packages/components/platform/permissions.ts');
const analyticsFns = read('apps/inkrealm-read-create/src/lib/analytics.functions.ts');

function has(source, pattern, message) {
  assert.match(source, pattern, message);
}

// Protected Owner and the one registered Co-owner are claimed only through their server-side email secrets.
has(stories, /ownerRegistry[\s\S]*?role:'Owner'[\s\S]*?active:true[\s\S]*?A second Owner cannot be claimed/, 'Owner registry must prevent a second active Owner');
has(stories, /coOwnerRegistry[\s\S]*?role:'Co-owner'[\s\S]*?active:true[\s\S]*?Only one protected Co-owner account is allowed/, 'Co-owner registry must prevent a second active Co-owner');
has(stories, /existingCoOwner[\s\S]*?A Co-owner cannot also claim the Platform Owner role/, 'Owner and Co-owner registries must remain mutually exclusive');
has(stories, /coOwnerAccountRoles[\s\S]*?role!=='Co-owner'[\s\S]*?Lower-level platform role retired/, 'Co-owner activation must retire overlapping lower-level roles');
has(stories, /if\(data\.role==='Co-owner'\)[\s\S]*?All additional staff roles retired/, 'Owner removal of Co-owner must revoke overlapping staff privileges');
has(stories, /for\(const row of targetRoles\.records\)[\s\S]*?Prior staff role retired as this account received Platform Owner ownership/, 'Ownership transfer must retire prior staff roles when promoted to Owner');
has(stories, /ZITE_INKREALM_COOWNER_EMAIL[\s\S]*?ZITE_INKREALM_COONWER_EMAIL/, 'Co-owner claim must retain the corrected and legacy secret names');

// Server authorization: Owners and Co-owners share staff authority; Admins cannot appoint or remove Admins.
has(stories, /grantPlatformRole[\s\S]*?requirePlatformRole\(context\.user\.id,\['Owner','Co-owner','Admin'\]\)[\s\S]*?actor==='Admin'&&data\.role==='Admin'/, 'Role assignment must enforce the Owner/Co-owner/Admin hierarchy');
has(stories, /revokePlatformRole[\s\S]*?requirePlatformRole\(context\.user\.id,\['Owner','Co-owner','Admin'\]\)[\s\S]*?actor==='Admin'&&data\.role==='Admin'/, 'Role removal must enforce the Owner/Co-owner/Admin hierarchy');
has(stories, /targetRoles\.some\(r=>r\.role==='Owner'\|\|r\.role==='Co-owner'\)/, 'Protected ownership roles must not be changed through ordinary role assignment');
has(stories, /role:z\.enum\(\['Co-owner','Admin'/, 'The Owner must have a dedicated Co-owner removal control');
has(stories, /data\.role==='Co-owner'&&actor!=='Owner'/, 'Only Owner may revoke the protected Co-owner role');
has(stories, /targetRoles\.records\.some\(r=>r\.role==='Owner'\)/, 'No staff member may remove the Owner role');

// Invitation creation, acceptance, resend and revocation are guarded on the server, not just hidden in UI.
has(stories, /createPlatformInvite[\s\S]*?Only the Owner or Co-owner can invite Administrators, Chief Editors or Supermoderators/, 'Only Owner/Co-owner can create Admin invitations');
has(stories, /acceptPlatformInvite[\s\S]*?inviteStatus!=='Pending'[\s\S]*?expiresAt[\s\S]*?Sign in using the email address this invitation was sent to[\s\S]*?requirePlatformRole\(invite\.invitedByUserId\?\?''\s*,\s*\['Owner','Co-owner'\]\)/, 'Invite acceptance must validate single use, expiry, email and inviter authority');
has(stories, /resendPlatformInvite[\s\S]*?Only the Owner or Co-owner can resend an Administrator invitation/, 'Admin invitations cannot be resent by an Admin');
has(stories, /revokePlatformInvite[\s\S]*?Only the inviter, Owner or Co-owner can revoke this invitation/, 'Invitation revocation must enforce inviter or leadership authority');
has(stories, /listMyPlatformInvites[\s\S]*?\['Owner','Co-owner'\]/, 'Owner and Co-owner must be able to view the platform-wide invitation queue');

// The Co-owner receives the shared dashboard and policy features; ownership transfer stays Owner-only.
has(admin, /roles\.some\(r\s*=>\s*\['Owner',\s*'Co-owner'\]\.includes\(r\)\)/, 'Owner Control Center must authorize both Owner and Co-owner');
has(staffLinks, /roles\.some\(r\s*=>\s*\['Owner',\s*'Co-owner'\]\.includes\(r\)\)/, 'Staff navigation must expose the shared dashboard to Co-owner');
has(controlCenter, /\{ label: 'Ownership transfer', page: 'Ownership transfer', group: 'SECURITY', ownerOnly: true/, 'Ownership transfer navigation must remain Owner-only');
has(controlCenter, /activeSection === 'Ownership transfer' && roles\.includes\('Owner'\) && \(/, 'Ownership transfer page must be inaccessible to Co-owner');
has(admin, /ADMIN_NAVIGATION\.filter\(item => !item\.ownerOnly \|\| roles\.includes\('Owner'\)\)/, 'Ownership transfer navigation must be filtered to the Owner only');
has(controlCenter, /\{activeSection === 'Policy management' && <PolicyManagementPanel \/>\}/, 'Co-owner must receive policy management as a dedicated page');
has(help, /const roles = effectiveRoles\(records as any\[\]\)/, 'Server staff-role resolver must resolve delegated staff roles');
has(help, /const role = \['Owner', 'Co-owner', 'Admin', 'Moderator'\]/, 'Server staff-role resolver must recognize Co-owner');
has(help, /role !== 'Owner' && role !== 'Co-owner'/, 'Co-owner must receive Owner-equivalent protected policy authority');
has(policy, /roles\.some\(r=>\['Owner','Co-owner'\]\.includes\(r\)\)/, 'Policy controls must be enabled for Co-owner');

has(controlCenter, /contentTab === 'Story placement' && <AdminStoryCataloguePanel \/>/, 'Owner and Co-owner must have Story placement in the shared dashboard');
has(controlCenter, /contentTab === 'Story placement' && <AdminStoryCataloguePanel \/>/, 'Story placement stays reachable for platform administrators through Content Management');
has(administrator, /dashboard="secondary-admin"/, 'Administrator portal must resolve to the Secondary Admin dashboard');
has(stories, /listAdminStoryCatalogue[\s\S]*?requirePlatformRole\(context\.user\.id,\['Owner','Co-owner','Admin'\]\)/, 'Story catalogue must be protected for Owner, Co-owner and Admin');
has(stories, /setStoryHomepageRecommendation[\s\S]*?requirePlatformRole\(context\.user\.id,\['Owner','Co-owner','Admin'\]\)/, 'Homepage recommendations must be protected server-side');

// Staff management UI exposes exact-role removal, and Admin UI cannot offer Admin appointment.
has(operations, /u\.roles\.filter\(r=>r!=='Owner'&&r!=='Reader'&&\(r!=='Co-owner'\|\|accessRole==='Owner'\)\)\.map\(r=>/, 'Staff table must expose exact-role removal and show Co-owner removal only to Owner');
has(operations, /disabled=\{loading\|\|\(accessRole==='Admin'&&r==='Admin'\)\}/, 'Admin UI must not remove another Administrator');

// Invitation acceptance is reachable from the public invitation page as well as staff administration.
has(home, /hashParams\.has\('invite'\)\s*\?\s*'invites'/, 'Public invite links must open the invitation acceptance page (fragment token)');
has(home, /page==='invites'\s*\?\s*<InvitePanel user=\{user\}/, 'The global platform invitation page must render the shared invitation panel');
has(home, /\['Owner','Co-owner','Admin','Moderator'\]\.includes\(x\)/, 'Co-owner must be able to load the shared moderation queue');
has(home, /\['Owner','Co-owner','Admin'\]\.includes\(x\)/, 'Co-owner must receive the shared dashboard metrics');
has(operations, /<InvitePanel user=\{user\}/, 'Staff administration must use the same invitation workflow');
has(invitePanel, /getMyPlatformRole[\s\S]*?platformRoles\.includes\('Admin'\)[\s\S]*?platformRoles\.includes\('Co-owner'\)/, 'Invitation role choices must reflect the signed-in member permissions');
has(invitePanel, /row\.status==='Pending'\|\|row\.status==='Expired'/, 'Expired invitations must remain revocable from the UI');

// ---- Security regression: invited staff appointments grant nothing until accepted -----------------
has(permissions, /export function isPendingStaffRow\(row: RoleRow\): boolean \{[\s\S]*?resolveStaffStatus\(row\) === 'Invited'/, 'Permission engine must expose a pending-invitation check');
has(permissions, /export function effectiveRoles\(rows: RoleRow\[\]\): string\[\][\s\S]*?if \(isPendingStaffRow\(row\)\) continue;/, 'Invited staff rows must contribute no effective roles');
has(permissions, /export function resolvePermissions\(rows: RoleRow\[\]\): Permission\[\][\s\S]*?if \(isPendingStaffRow\(row\)\) continue;/, 'Invited staff rows must contribute no permissions');
has(permissions, /if \(row\.active === false\) \{[\s\S]*?return stored === 'Invited' \? 'Invited' : 'Removed';/, 'Inactive invited rows must still report Invited status');
has(staffFns, /const appointmentActive = data\.status !== 'Invited';/, 'saveStaffMember must not activate an invited appointment');
has(staffFns, /active: appointmentActive, grantedByUserId: context\.user\.id, grantNotes/, 'saveStaffMember must create invited appointments as inactive');
has(staffFns, /export const acceptStaffInvitation = signedInFn\(\{[\s\S]*?String\(row\.userId \?\? ''\) !== context\.user\.id[\s\S]*?!isPendingStaffRow\(row\)[\s\S]*?active: true/, 'Staff invitations must be accepted explicitly by the invited account');
has(staffFns, /export const acceptStaffInvitation[\s\S]*?Accepted staff invitation/, 'Accepting a staff invitation must be audited');
has(staffLinks, /acceptStaffInvitation[\s\S]*?Accept \$\{item\.role\} appointment/, 'Staff Access page must offer explicit invitation acceptance');
has(staffFns, /pendingInvitations,/, 'Staff context must list pending appointments for the invited account');
has(analyticsFns, /const granted = resolvePermissions\(rows\.records as any\[\]\);[\s\S]*?if \(!granted\.includes\(permission\)\)/, 'Analytics permission check must not bypass invited/suspended filtering');

// ---- Security regression: staff directory restricted to manage_staff / leadership ------------------
has(staffFns, /export const listStaffMembers[\s\S]*?requireStaffPermission\(context\.user\.id, 'platform\.manage_staff'\)/, 'Staff directory must require platform.manage_staff (never platform.overview)');
has(staffFns, /export const listStaffMembers[\s\S]*?!canManageStaffDirectory\(\{ roles: actor\.roles, permissions: actor\.permissions \}\)[\s\S]*?Only the Owner, Co-owner or an authorized staff manager may view the staff directory/, 'Staff directory must enforce the leadership/manage_staff access policy');
has(permissions, /export function canManageStaffDirectory\(actor: \{ roles\?: string\[]; permissions\?: string\[] \}\): boolean \{[\s\S]*?if \(isLeadership\(actor\.roles \?\? \[\]\)\) return true;[\s\S]*?hasPermission\(actor\.permissions \?\? \[\], 'platform\.manage_staff'\)/, 'Directory access policy must be leadership OR platform.manage_staff only');
has(staffFns, /export const listStaffAuditLog[\s\S]*?!canManageStaffDirectory\(\{ roles: actor\.roles, permissions: actor\.permissions \}\)/, 'Staff audit log must use the same directory access policy');
assert.ok(!/export const listStaffMembers[\s\S]{0,600}?requireStaffPermission\(context\.user\.id, \['platform\.manage_staff', 'platform\.overview'\]\)/.test(staffFns), 'Staff directory must not accept platform.overview as an alternative');
assert.ok(!/export const listStaffAuditLog[\s\S]{0,400}?requireStaffPermission\(context\.user\.id, \['platform\.manage_staff', 'platform\.overview'\]\)/.test(staffFns), 'Staff audit log must not accept platform.overview as an alternative');

// ---- Privacy regression: general staff directory returns no email addresses ----------------------
const directoryBody = staffFns.slice(staffFns.indexOf('export const listStaffDirectory'), staffFns.indexOf('export const getPlatformConfiguration'));
assert.ok(directoryBody.length > 100, 'listStaffDirectory must be readable for the privacy assertions');
assert.ok(!/\bemail\s*:/.test(directoryBody) && !/\.email\b/.test(directoryBody), 'listStaffDirectory must not return or read an email field');
has(directoryBody, /buildStaffDirectoryEntry\(\{[\s\S]*?userId,[\s\S]*?name:[\s\S]*?primaryRole:[\s\S]*?roles:/, 'listStaffDirectory must build entries through the privacy-reduced directory builder');
has(directoryBody, /buildStaffDirectoryEntry\(\{[\s\S]*?name: byId\.get\(userId\)\?\.name \?\? ''[\s\S]*?primaryRole:[\s\S]*?roles: effectiveRoles\(rowsForUser\)[\s\S]*?\}\)/, 'listStaffDirectory must map rows through the privacy-reduced directory builder');
has(directoryBody, /never email addresses/, 'listStaffDirectory must document its privacy contract');
has(staffFns, /export const listStaffMembers[\s\S]*?email: user\?\.email \?\? ''/, 'Email access must remain available through Staff Management (listStaffMembers) for authorized managers');
has(permissions, /export function buildStaffDirectoryEntry\(input: \{[\s\S]*?StaffDirectoryEntry \| null \{[\s\S]*?return \{ userId: String\(input\.userId\), name, primaryRole, roles \};/, 'Directory builder must return only userId, name, primaryRole and roles');

// ---- Privacy regression: staffPermissionCatalog restricted to authenticated, active staff --------
const catalogBody = staffFns.slice(staffFns.indexOf('export const staffPermissionCatalog'), staffFns.indexOf('export const assignReport'));
assert.ok(catalogBody.length > 100, 'staffPermissionCatalog must be readable for the privacy assertions');
has(catalogBody, /const staff = await staffContextFor\(context\.user\.id\);/, 'Permission catalogue must resolve effective staff context');
has(catalogBody, /if \(!isActiveStaff\(staff\.roles\)\) \{[\s\S]*?FORBIDDEN/, 'Permission catalogue must reject non-staff, invited and suspended accounts');
has(catalogBody, /await requireNotRestricted\(context\.user\.id\);/, 'Permission catalogue must reject restricted accounts');
assert.ok(!/requireNotRestricted\(context\.user\.id\);\s*return \{/.test(catalogBody), 'Permission catalogue must not return data to every signed-in user');
has(permissions, /export function isActiveStaff\(roles: string\[\]\): boolean \{[\s\S]*?isStaffAppointmentRole\(role\)/, 'Active-staff test must be based on staff appointment roles');

console.log('INKREALM platform-authority regression checks passed.');
console.log('Coverage: Owner/Co-owner registry, role hierarchy, direct server guards, invitation lifecycle, shared dashboard, global invite entry point, invited-staff activation, staff-directory access, directory email privacy and permission-catalogue staffing.');
