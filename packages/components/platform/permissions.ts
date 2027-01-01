/**
 * INKREALM Staff Authority — pure rules for delegated staff roles, granular
 * permissions and staff tasks (no I/O; the server layer in `staff.functions.ts`
 * is the only place these are enforced against real records).
 *
 * Design notes:
 *  - `Owner` and `Co-owner` are the existing protected roles. They supervise
 *    staff and hold every permission. Co-owner has the same operational
 *    capability as Owner except ownership transfer.
 *  - `Secondary Admin`, `Chief Editor`, `Editor`, `Supermoderator`, `Moderator`
 *    are delegated staff roles. The legacy `Admin` role row is treated as an
 *    alias of `Secondary Admin` so existing records keep working.
 *  - Permissions are least-privilege by default. A role row may carry an
 *    explicit JSON list of extra permissions (stored in `Platform Roles.
 *    permissions`) and those are unioned with the role defaults. Sensitive
 *    permissions can only be granted by Owner/Co-owner.
 *  - Role names alone never authorize anything: callers check a permission key.
 */

export type StaffRole =
  | 'Owner'
  | 'Co-owner'
  | 'Secondary Admin'
  | 'Chief Editor'
  | 'Editor'
  | 'Supermoderator'
  | 'Moderator'
  | 'Admin'
  | 'Author'
  | 'Reader';

export type DashboardKey =
  | 'owner'
  | 'secondary-admin'
  | 'chief-editor'
  | 'editor'
  | 'supermoderator'
  | 'moderator'
  | 'none';

export type PermissionGroup =
  | 'Platform'
  | 'Editorial'
  | 'Moderation'
  | 'Guild'
  | 'Analytics'
  | 'Staff';

export type Permission =
  // Platform
  | 'platform.overview'
  | 'platform.manage_users'
  | 'platform.announcements'
  | 'platform.settings'
  | 'platform.homepage_placement'
  | 'platform.analytics'
  | 'platform.manage_staff'
  // Editorial
  | 'editorial.view_submissions'
  | 'editorial.review_stories'
  | 'editorial.review_chapters'
  | 'editorial.request_revisions'
  | 'editorial.recommend_approval'
  | 'editorial.finalize_approval'
  | 'editorial.assign_editors'
  | 'editorial.reports'
  // Moderation
  | 'moderation.view_reports'
  | 'moderation.review_posts'
  | 'moderation.moderate_guilds'
  | 'moderation.warnings'
  | 'moderation.suspend_limited'
  | 'moderation.escalate'
  | 'moderation.assign_tasks'
  // Guild
  | 'guild.view_assigned'
  | 'guild.manage_posts'
  | 'guild.manage_membership'
  | 'guild.assign_moderators'
  | 'guild.review_reports'
  | 'guild.manage_communities'
  | 'guild.view_audit'
  // Analytics
  | 'analytics.platform'
  | 'analytics.editorial'
  | 'analytics.moderation'
  | 'analytics.guild'
  | 'analytics.export'
  // Staff
  | 'staff.tasks'
  | 'staff.notes';

export type PermissionDefinition = {
  key: Permission;
  label: string;
  description: string;
  sensitive?: boolean;
};

export const PERMISSION_GROUPS: { group: PermissionGroup; permissions: PermissionDefinition[] }[] = [
  {
    group: 'Platform',
    permissions: [
      { key: 'platform.overview', label: 'View platform overview', description: 'Read platform totals and operational status.' },
      { key: 'platform.manage_users', label: 'Manage users', description: 'Inspect accounts, restrictions and profiles.' },
      { key: 'platform.announcements', label: 'Manage announcements', description: 'Draft, schedule and publish platform announcements.', sensitive: true },
      { key: 'platform.settings', label: 'Manage platform settings', description: 'Change configuration, homepage and recommendation sections.', sensitive: true },
      { key: 'platform.homepage_placement', label: 'Homepage placement', description: 'Recommend or place stories in homepage sections.', sensitive: true },
      { key: 'platform.analytics', label: 'View platform analytics', description: 'Read platform-wide analytics and reports.' },
      { key: 'platform.manage_staff', label: 'Manage staff', description: 'Appoint, change, suspend and remove staff roles.', sensitive: true },
    ],
  },
  {
    group: 'Editorial',
    permissions: [
      { key: 'editorial.view_submissions', label: 'View submissions', description: 'See stories and chapters awaiting editorial review.' },
      { key: 'editorial.review_stories', label: 'Review stories', description: 'Read submitted stories and their first chapters.' },
      { key: 'editorial.review_chapters', label: 'Review chapters', description: 'Read submitted chapters for assigned stories.' },
      { key: 'editorial.request_revisions', label: 'Request revisions', description: 'Send structured feedback and request changes instead of approving.' },
      { key: 'editorial.recommend_approval', label: 'Recommend approval', description: 'Recommend a submission for approval without finalizing it.' },
      { key: 'editorial.finalize_approval', label: 'Finalize approval', description: 'Apply the existing approval workflow as the final editor.', sensitive: true },
      { key: 'editorial.assign_editors', label: 'Assign editors', description: 'Assign editorial reviewers to submissions.', sensitive: true },
      { key: 'editorial.reports', label: 'View editorial reports', description: 'Read editorial turnaround and workload reports.' },
    ],
  },
  {
    group: 'Moderation',
    permissions: [
      { key: 'moderation.view_reports', label: 'View reports', description: 'See incoming user reports and moderation cases.' },
      { key: 'moderation.review_posts', label: 'Review posts and comments', description: 'Inspect reported guild posts, replies and comments.' },
      { key: 'moderation.moderate_guilds', label: 'Moderate guilds', description: 'Hide or act on guild content.' },
      { key: 'moderation.warnings', label: 'Issue warnings', description: 'Record a warning against an account.' },
      { key: 'moderation.suspend_limited', label: 'Suspend within limits', description: 'Suspend an account for up to seven days.' },
      { key: 'moderation.escalate', label: 'Escalate cases', description: 'Escalate a case to higher authority.' },
      { key: 'moderation.assign_tasks', label: 'Assign moderation tasks', description: 'Assign moderation work to moderators.', sensitive: true },
    ],
  },
  {
    group: 'Guild',
    permissions: [
      { key: 'guild.view_assigned', label: 'View assigned guilds', description: 'See communities assigned to this staff member.' },
      { key: 'guild.manage_posts', label: 'Manage guild posts', description: 'Pin, edit or remove posts inside assigned guilds.' },
      { key: 'guild.manage_membership', label: 'Manage guild membership', description: 'Add or remove members in assigned guilds.' },
      { key: 'guild.assign_moderators', label: 'Assign guild moderators', description: 'Appoint moderators for assigned guilds.', sensitive: true },
      { key: 'guild.review_reports', label: 'Review guild reports', description: 'Handle reports about assigned guilds.' },
      { key: 'guild.manage_communities', label: 'Manage all communities', description: 'Edit any Inkwell, its banner and emblem, leaders, featured/official status, and suspend, restore or archive communities.', sensitive: true },
      { key: 'guild.view_audit', label: 'View community audit log', description: 'Read the community audit trail (actions, actors and details).', sensitive: true },
    ],
  },
  {
    group: 'Analytics',
    permissions: [
      { key: 'analytics.platform', label: 'Platform analytics', description: 'Platform growth and engagement reports.' },
      { key: 'analytics.editorial', label: 'Editorial analytics', description: 'Editorial performance and turnaround reports.' },
      { key: 'analytics.moderation', label: 'Moderation analytics', description: 'Moderation volume and resolution reports.' },
      { key: 'analytics.guild', label: 'Assigned-guild analytics', description: 'Activity reports for assigned guilds.' },
      { key: 'analytics.export', label: 'Export reports', description: 'Download CSV reports of permitted analytics.', sensitive: true },
    ],
  },
  {
    group: 'Staff',
    permissions: [
      { key: 'staff.tasks', label: 'Own staff tasks', description: 'View and progress tasks assigned to this staff member.' },
      { key: 'staff.notes', label: 'Internal staff notes', description: 'Read and write notes on assigned work.' },
    ],
  },
];

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap(group => group.permissions.map(item => item.key));
const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export const SENSITIVE_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap(group => group.permissions.filter(item => item.sensitive).map(item => item.key));

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && PERMISSION_SET.has(value);
}

/** Canonical staff role name. Legacy `Admin` rows map onto `Secondary Admin`. */
export function canonicalRole(role: unknown): StaffRole | '' {
  const raw = String(role ?? '').trim();
  if (!raw) return '';
  if (raw === 'Admin') return 'Secondary Admin';
  const match: StaffRole[] = ['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator', 'Author', 'Reader'];
  return (match as string[]).includes(raw) ? (raw as StaffRole) : '';
}

export const ROLE_RANK: Record<string, number> = {
  Owner: 0,
  'Co-owner': 1,
  'Secondary Admin': 2,
  Admin: 2,
  'Chief Editor': 3,
  Supermoderator: 4,
  Editor: 5,
  Moderator: 6,
  Author: 7,
  Reader: 8,
};

export function roleRank(role: unknown): number {
  return ROLE_RANK[String(role ?? '')] ?? 99;
}

export const ROLE_DASHBOARDS: Record<string, DashboardKey> = {
  Owner: 'owner',
  'Co-owner': 'owner',
  'Secondary Admin': 'secondary-admin',
  Admin: 'secondary-admin',
  'Chief Editor': 'chief-editor',
  Editor: 'editor',
  Supermoderator: 'supermoderator',
  Moderator: 'moderator',
};

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  Owner: ALL_PERMISSIONS,
  'Co-owner': ALL_PERMISSIONS,
  'Secondary Admin': [
    'platform.overview',
    'platform.manage_users',
    'platform.announcements',
    'platform.analytics',
    'analytics.platform',
    'analytics.export',
    'moderation.view_reports',
    'moderation.review_posts',
    'moderation.warnings',
    'moderation.suspend_limited',
    'moderation.escalate',
    'guild.view_assigned',
    'guild.review_reports',
    'staff.tasks',
    'staff.notes',
  ],
  'Chief Editor': [
    'editorial.view_submissions',
    'editorial.review_stories',
    'editorial.review_chapters',
    'editorial.request_revisions',
    'editorial.recommend_approval',
    'editorial.assign_editors',
    'editorial.reports',
    'analytics.editorial',
    'platform.announcements',
    'staff.tasks',
    'staff.notes',
  ],
  Editor: [
    'editorial.view_submissions',
    'editorial.review_stories',
    'editorial.review_chapters',
    'editorial.request_revisions',
    'editorial.recommend_approval',
    'staff.tasks',
    'staff.notes',
  ],
  Supermoderator: [
    'moderation.view_reports',
    'moderation.review_posts',
    'moderation.moderate_guilds',
    'moderation.warnings',
    'moderation.suspend_limited',
    'moderation.escalate',
    'moderation.assign_tasks',
    'guild.view_assigned',
    'guild.manage_posts',
    'guild.review_reports',
    'guild.assign_moderators',
    'analytics.moderation',
    'analytics.guild',
    'staff.tasks',
    'staff.notes',
  ],
  Moderator: [
    'moderation.view_reports',
    'moderation.review_posts',
    'moderation.warnings',
    'moderation.suspend_limited',
    'moderation.escalate',
    'guild.view_assigned',
    'guild.manage_posts',
    'guild.review_reports',
    'staff.tasks',
  ],
  Admin: [], // alias handled via canonicalRole
  Author: [],
  Reader: [],
};

export type RoleRow = { role?: string | null; active?: boolean | null; permissions?: string | null; staffDesignation?: string | null; staffStatus?: string | null; grantNotes?: string | null };

/**
 * Staff metadata is written to the forward-declared `staffDesignation`,
 * `permissions` and `staffStatus` columns. Until the schema sync adds those
 * columns the backend drops unknown writes, so the same values are also
 * encoded as compact tokens at the start of the existing `grantNotes` column:
 * `[staff:<role>] [perms:a,b] [status:<status>] <human note>`.
 */
export function parseStaffTokens(grantNotes: unknown): { designation: string; permissions: string[]; status: string; human: string } {
  const text = String(grantNotes ?? '');
  const designation = /\[staff:([^\]]+)\]/.exec(text)?.[1]?.trim() ?? '';
  const permsRaw = /\[perms:([^\]]*)\]/.exec(text)?.[1] ?? '';
  const permissions = permsRaw ? permsRaw.split(',').map(item => item.trim()).filter(Boolean) : [];
  const status = /\[status:([^\]]+)\]/.exec(text)?.[1]?.trim() ?? '';
  const human = text.replace(/\[(?:staff|perms|status):[^\]]*\]/g, '').trim();
  return { designation, permissions, status, human };
}

export function composeGrantNotes(humanNote: string, meta: { designation?: string; permissions?: string[]; status?: string }): string {
  const tokens = [
    meta.designation ? `[staff:${meta.designation}]` : '',
    meta.permissions && meta.permissions.length ? `[perms:${meta.permissions.join(',')}]` : '',
    meta.status ? `[status:${meta.status}]` : '',
  ].filter(Boolean).join(' ');
  return [tokens, String(humanNote ?? '').trim()].filter(Boolean).join(' ').slice(0, 4000);
}

/** Designation → the existing select option it is stored under before the sync. */
const DESIGNATION_BASE: Record<string, string> = {
  'Secondary Admin': 'Admin',
  Admin: 'Admin',
  'Chief Editor': 'Editor',
  Editor: 'Editor',
  Supermoderator: 'Moderator',
  Moderator: 'Moderator',
};

const RAW_ROLE: Record<string, string> = {
  Admin: 'Admin',
  Editor: 'Editor',
  Moderator: 'Moderator',
};

/**
 * The canonical staff role a single Platform Roles row represents. Until the
 * schema sync adds the new `role` options, a delegated role is stored with an
 * existing select option as its base (Secondary Admin → Admin, Chief Editor →
 * Editor, Supermoderator → Moderator) and its exact title in `staffDesignation`
 * (and the `[staff:…]` grant note token). A designation is only trusted when
 * it is compatible with the row's base role, so a tampered note can never
 * promote an account beyond its stored select option.
 */
export function effectiveRole(row: RoleRow): StaffRole | '' {
  const base = canonicalRole(row?.role);
  if (!base) return '';
  if (base === 'Owner' || base === 'Co-owner' || base === 'Author' || base === 'Reader') return base;
  const rawBase = RAW_ROLE[String(row?.role ?? '').trim()] ?? '';
  const tokenDesignation = parseStaffTokens(row?.grantNotes).designation;
  const candidates = [canonicalRole(row?.staffDesignation), canonicalRole(tokenDesignation)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const mapped = DESIGNATION_BASE[candidate];
    if (mapped && rawBase && mapped === rawBase) return candidate;
  }
  return base;
}

/** Roles stored in Platform Roles for each delegated role before the sync. */
export const BASE_ROLE_FOR: Record<string, string> = {
  'Secondary Admin': 'Admin',
  'Chief Editor': 'Editor',
  Supermoderator: 'Moderator',
  Editor: 'Editor',
  Moderator: 'Moderator',
  Owner: 'Owner',
  'Co-owner': 'Co-owner',
};

export function isSuspendedRow(row: RoleRow): boolean {
  return row?.active !== false && resolveStaffStatus(row) === 'Suspended';
}

/**
 * True when a role row records a staff appointment that has not been accepted
 * by the invited account yet. Invited rows never grant roles or permissions:
 * the appointee must explicitly accept the appointment first.
 */
export function isPendingStaffRow(row: RoleRow): boolean {
  return resolveStaffStatus(row) === 'Invited';
}

export function effectiveRoles(rows: RoleRow[]): string[] {
  const roles = new Set<string>();
  for (const row of rows ?? []) {
    if (row.active === false) continue;
    if (isSuspendedRow(row)) continue;
    if (isPendingStaffRow(row)) continue;
    const role = effectiveRole(row);
    if (role) roles.add(role);
  }
  return [...roles];
}

/**
 * Resolves a staff member's effective permission set from their active role
 * rows. Inactive rows are ignored. Explicit `permissions` JSON arrays on a row
 * add permissions on top of that role's defaults (unknown keys are dropped).
 */
export function resolvePermissions(rows: RoleRow[]): Permission[] {
  const granted = new Set<Permission>();
  for (const row of rows ?? []) {
    if (row.active === false) continue;
    if (isSuspendedRow(row)) continue;
    if (isPendingStaffRow(row)) continue;
    const role = effectiveRole(row);
    if (!role) continue;
    for (const permission of ROLE_PERMISSIONS[role] ?? []) granted.add(permission);
    for (const permission of parsePermissionList(row.permissions)) granted.add(permission);
    for (const permission of parsePermissionList(parseStaffTokens(row.grantNotes).permissions)) granted.add(permission);
  }
  return ALL_PERMISSIONS.filter(permission => granted.has(permission));
}

export function parsePermissionList(raw: unknown): Permission[] {
  if (!raw) return [];
  let value: unknown = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try {
      value = JSON.parse(text);
    } catch {
      value = text.split(',');
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter(isPermission);
}

export function hasPermission(permissions: string[], permission: Permission): boolean {
  return permissions.includes(permission);
}

export function requireAnyPermission(permissions: string[], needed: Permission[]): boolean {
  return needed.some(permission => permissions.includes(permission));
}

/** True when the roles include Owner or Co-owner (protected leadership). */
export function isLeadership(roles: string[]): boolean {
  return roles.some(role => role === 'Owner' || role === 'Co-owner');
}

/**
 * Whether an actor may view the full staff directory (user emails, invitations
 * and staff audit activity). Restricted to protected leadership and actors
 * explicitly holding `platform.manage_staff` — `platform.overview` alone is
 * never sufficient.
 */
export function canManageStaffDirectory(actor: { roles?: string[]; permissions?: string[] }): boolean {
  if (isLeadership(actor.roles ?? [])) return true;
  return hasPermission(actor.permissions ?? [], 'platform.manage_staff');
}

/** Roles that constitute a staff appointment (everything except Author/Reader). */
export const STAFF_APPOINTMENT_ROLES: StaffRole[] = ['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'];

/** True when the role is a staff appointment (Owner, Co-owner or delegated staff). */
export function isStaffAppointmentRole(role: unknown): boolean {
  const canonical = canonicalRole(role);
  return Boolean(canonical) && STAFF_APPOINTMENT_ROLES.includes(canonical as StaffRole);
}

/**
 * True when an already-resolved effective-role list represents active staff.
 * Pending (invited), suspended and retired rows never reach `effectiveRoles`,
 * so this is exactly the set that may use staff-only endpoints such as the
 * permission catalogue.
 */
export function isActiveStaff(roles: string[]): boolean {
  return (roles ?? []).some(role => isStaffAppointmentRole(role));
}

export type StaffDirectoryEntry = {
  userId: string;
  name: string;
  primaryRole: string;
  roles: string[];
};

/**
 * Builds the privacy-reduced entry returned by the general staff directory
 * used for task assignment and escalation: only user id, display name and
 * working role. Email addresses are never included, and a display name that is
 * missing or is itself an email address is replaced with a neutral label.
 */
export function buildStaffDirectoryEntry(input: { userId: string; name?: string; email?: string; primaryRole?: string; roles?: string[] }): StaffDirectoryEntry | null {
  const roles = [...new Set((input.roles ?? []).filter(role => isStaffAppointmentRole(role)))];
  if (!roles.length) return null;
  const email = String(input.email ?? '').trim().toLowerCase();
  const rawName = String(input.name ?? '').trim();
  const name = rawName && rawName.toLowerCase() !== email && !rawName.includes('@') ? rawName : 'Staff member';
  const primaryRole = canonicalRole(input.primaryRole) || roles[0];
  return { userId: String(input.userId), name, primaryRole, roles };
}

/** Picks the dashboard for a staff account from its active roles. */
export function dashboardForRoles(roles: string[]): DashboardKey {
  if (roles.some(role => role === 'Owner' || role === 'Co-owner')) return 'owner';
  let best: { key: DashboardKey; rank: number } | null = null;
  for (const role of roles) {
    const key = ROLE_DASHBOARDS[role];
    if (!key) continue;
    if (!best || roleRank(role) < best.rank) best = { key, rank: roleRank(role) };
  }
  return best?.key ?? 'none';
}

export const DASHBOARD_PATHS: Record<DashboardKey, string> = {
  owner: '/admin',
  'secondary-admin': '/administrator',
  'chief-editor': '/chief-editor',
  editor: '/editor',
  supermoderator: '/supermoderator',
  moderator: '/moderator',
  none: '/',
};

export const DASHBOARD_LABELS: Record<DashboardKey, string> = {
  owner: 'Owner Control Center',
  'secondary-admin': 'Secondary Admin Dashboard',
  'chief-editor': 'Chief Editor Dashboard',
  editor: 'Editor Workspace',
  supermoderator: 'Supermoderator Dashboard',
  moderator: 'Moderator Workspace',
  none: 'Member',
};

/** Roles an appointing authority may assign through staff management. */
export const APPOINTABLE_ROLES: StaffRole[] = ['Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'];

export type AssignmentCheck = { ok: true } | { ok: false; code: string; message: string };

/**
 * Decides whether `actor` may assign/change/remove `nextRole` for a target
 * whose active roles are `targetRoles`. Enforces least privilege, no
 * self-promotion, no privilege escalation, and protects Owner/Co-owner.
 */
export function checkRoleAssignment(input: {
  actorRoles: string[];
  actorPermissions: string[];
  actorUserId?: string;
  targetUserId?: string;
  targetRoles: string[];
  nextRole?: string;
  removing?: boolean;
}): AssignmentCheck {
  const { actorRoles, actorPermissions, targetRoles, nextRole, removing } = input;
  const isOwner = actorRoles.includes('Owner');
  const isCoOwner = actorRoles.includes('Co-owner');
  const actorIsLeadership = isOwner || isCoOwner;
  if (!actorIsLeadership && !actorPermissions.includes('platform.manage_staff')) {
    return { ok: false, code: 'FORBIDDEN', message: 'You are not authorized to manage staff.' };
  }
  if (input.actorUserId && input.targetUserId && input.actorUserId === input.targetUserId) {
    return { ok: false, code: 'FORBIDDEN', message: 'You cannot change your own staff role or permissions.' };
  }
  if (targetRoles.some(role => role === 'Owner')) {
    return { ok: false, code: 'FORBIDDEN', message: 'The Platform Owner role cannot be changed through staff management.' };
  }
  if (targetRoles.some(role => role === 'Co-owner') && !isOwner) {
    return { ok: false, code: 'FORBIDDEN', message: 'Only the Platform Owner may change or remove the protected Co-owner.' };
  }
  const actorRank = Math.min(...(actorRoles.length ? actorRoles.map(roleRank) : [99]));
  const targetRank = Math.min(...(targetRoles.length ? targetRoles.map(roleRank) : [99]));
  // Leadership can manage anyone except the Owner; delegated managers only
  // manage strictly lower-ranked staff.
  if (!actorIsLeadership && targetRank <= actorRank) {
    return { ok: false, code: 'FORBIDDEN', message: 'You can only manage staff whose authority is below your own.' };
  }
  if (removing) {
    if (isCoOwner) {
      const ownRank = roleRank('Co-owner');
      if (targetRank <= ownRank) return { ok: false, code: 'FORBIDDEN', message: 'Co-owner cannot remove staff of equal or higher authority.' };
    }
    return { ok: true };
  }
  const canonical = canonicalRole(nextRole);
  if (!canonical || !APPOINTABLE_ROLES.includes(canonical)) {
    return { ok: false, code: 'BAD_REQUEST', message: 'Owner and Co-owner roles are granted only through their protected claim procedures.' };
  }
  if (!actorIsLeadership) {
    const nextRank = roleRank(canonical);
    if (nextRank <= actorRank) {
      return { ok: false, code: 'FORBIDDEN', message: 'You cannot appoint or promote a staff member to your own authority level or higher.' };
    }
  }
  if (isCoOwner && roleRank(canonical) <= roleRank('Co-owner')) {
    return { ok: false, code: 'FORBIDDEN', message: 'Co-owner cannot appoint roles at or above Co-owner authority.' };
  }
  return { ok: true };
}

/** Validates an explicit extra-permission request against the actor's authority. */
export function checkExtraPermissions(actorRoles: string[], requested: unknown): { ok: true; permissions: Permission[] } | { ok: false; message: string } {
  const list = parsePermissionList(requested);
  const actorIsLeadership = isLeadership(actorRoles);
  if (!actorIsLeadership && list.some(permission => SENSITIVE_PERMISSIONS.includes(permission))) {
    return { ok: false, message: 'Sensitive permissions can only be granted by the Owner or Co-owner.' };
  }
  return { ok: true, permissions: list };
}

export type StaffRecordStatus = 'Active' | 'Invited' | 'Suspended' | 'Removed';
export const STAFF_STATUSES: StaffRecordStatus[] = ['Active', 'Invited', 'Suspended', 'Removed'];

export function resolveStaffStatus(row: { active?: boolean | null; staffStatus?: string | null; grantNotes?: string | null }): StaffRecordStatus {
  const stored = String(row.staffStatus ?? '').trim() || parseStaffTokens(row.grantNotes).status;
  if (row.active === false) {
    // A staff invitation awaiting acceptance is stored inactive so no legacy
    // raw-role check can grant access before the invited account accepts.
    return stored === 'Invited' ? 'Invited' : 'Removed';
  }
  if (stored === 'Suspended') return 'Suspended';
  if (stored === 'Invited') return 'Invited';
  return 'Active';
}

/* ------------------------------------------------------------------ */
/* Staff tasks                                                        */
/* ------------------------------------------------------------------ */

export type StaffTaskStatus = 'New' | 'Assigned' | 'In Progress' | 'Awaiting Review' | 'Escalated' | 'Completed' | 'Cancelled';
export const STAFF_TASK_STATUSES: StaffTaskStatus[] = ['New', 'Assigned', 'In Progress', 'Awaiting Review', 'Escalated', 'Completed', 'Cancelled'];

export const TASK_STATUS_FLOW: Record<StaffTaskStatus, StaffTaskStatus[]> = {
  New: ['Assigned', 'Cancelled'],
  Assigned: ['In Progress', 'Escalated', 'Cancelled'],
  'In Progress': ['Awaiting Review', 'Escalated', 'Cancelled'],
  'Awaiting Review': ['Completed', 'In Progress', 'Escalated'],
  Escalated: ['In Progress', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export function canTransitionTaskStatus(from: string, to: string): boolean {
  const allowed = TASK_STATUS_FLOW[from as StaffTaskStatus];
  return Boolean(allowed && allowed.includes(to as StaffTaskStatus));
}

export function isTaskOverdue(task: { deadline?: string | null; staffTaskStatus?: string | null }, now = Date.now()): boolean {
  if (!task.deadline) return false;
  const status = String(task.staffTaskStatus ?? '');
  if (status === 'Completed' || status === 'Cancelled') return false;
  const at = new Date(task.deadline).getTime();
  return Number.isFinite(at) && at < now;
}

export function taskPriorityWeight(priority: string): number {
  return ({ Urgent: 0, High: 1, Normal: 2, Low: 3 } as Record<string, number>)[priority] ?? 4;
}

/** Sorts tasks: overdue first, then priority, then deadline. */
export function sortStaffTasks<T extends { deadline?: string | null; staffTaskStatus?: string | null; taskPriority?: string | null; createdAt?: string | null }>(tasks: T[], now = Date.now()): T[] {
  return [...tasks].sort((a, b) => {
    const overdueDiff = Number(isTaskOverdue(b, now)) - Number(isTaskOverdue(a, now));
    if (overdueDiff) return overdueDiff;
    const priorityDiff = taskPriorityWeight(String(a.taskPriority ?? 'Normal')) - taskPriorityWeight(String(b.taskPriority ?? 'Normal'));
    if (priorityDiff) return priorityDiff;
    const aDeadline = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    const bDeadline = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    if (aDeadline !== bDeadline) return aDeadline - bDeadline;
    return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
  });
}

/* ------------------------------------------------------------------ */
/* Staff audit trail                                                  */
/* ------------------------------------------------------------------ */

export function buildStaffAuditRecord(input: {
  actorUserId: string;
  action: string;
  targetUserId: string;
  previousState?: string;
  newState?: string;
  reason?: string;
}) {
  const evidence = [
    'Staff action: ' + input.action,
    input.previousState ? 'Previous: ' + input.previousState : '',
    input.newState ? 'New: ' + input.newState : '',
  ].filter(Boolean).join(' | ');
  const notes = [
    input.reason ? 'Reason: ' + input.reason : '',
    input.previousState ? 'Previous state: ' + input.previousState : '',
    input.newState ? 'New state: ' + input.newState : '',
    'Actor: ' + input.actorUserId,
    'Target: ' + input.targetUserId,
  ].filter(Boolean).join(' · ');
  return {
    targetType: 'Staff Authority',
    targetId: input.targetUserId,
    caseType: 'Security',
    caseStatus: 'Actioned',
    reasonAndEvidence: evidence.slice(0, 4000),
    decisionNotes: notes.slice(0, 4000),
    reviewedBy: input.actorUserId,
  };
}

/** Role/permission matrix rows for the staff management UI. */
export function permissionMatrix(): { role: StaffRole; permissions: Permission[] }[] {
  return (['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'] as StaffRole[]).map(role => ({
    role,
    permissions: ROLE_PERMISSIONS[role] ?? [],
  }));
}

export function permissionLabel(key: string): string {
  for (const group of PERMISSION_GROUPS) {
    const found = group.permissions.find(item => item.key === key);
    if (found) return found.label;
  }
  return key;
}

/** Role families: a family member satisfies a requirement for any role in the family. */
export const ROLE_FAMILIES: string[][] = [
  ['Admin', 'Secondary Admin'],
  ['Editor', 'Chief Editor'],
  ['Moderator', 'Supermoderator'],
  ['Owner'],
  ['Co-owner'],
];

export function roleSatisfies(roles: string[], allowed: string[]): boolean {
  for (const role of roles) {
    if (allowed.includes(role)) return true;
    const family = ROLE_FAMILIES.find(group => group.includes(role));
    if (family && family.some(member => allowed.includes(member))) return true;
  }
  return false;
}

/** Highest active authority for display/gating, mapped to the legacy actor names where they exist. */
export function primaryActorRole(roles: string[]): string {
  const order: [string, string][] = [
    ['Owner', 'Owner'],
    ['Co-owner', 'Co-owner'],
    ['Secondary Admin', 'Admin'],
    ['Admin', 'Admin'],
    ['Chief Editor', 'Chief Editor'],
    ['Supermoderator', 'Supermoderator'],
    ['Editor', 'Editor'],
    ['Moderator', 'Moderator'],
  ];
  for (const [role, actor] of order) if (roles.includes(role)) return actor;
  return roles[0] ?? 'Reader';
}
