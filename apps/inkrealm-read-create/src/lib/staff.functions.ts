/**
 * INKREALM Staff Authority — server functions for delegated staff roles,
 * granular permissions, role-specific staff dashboards, staff tasks and the
 * staff audit trail.
 *
 * Security model:
 *  - Every export authenticates with `signedInFn`, blocks restricted accounts
 *    and then checks a granular permission (never a role name alone).
 *  - Roles/permissions are resolved from live `Platform Roles` rows through the
 *    pure engine in `@project/components/platform/permissions`.
 *  - Appointing/changing/suspending/removing staff goes through
 *    `checkRoleAssignment` (no self-promotion, no escalation, Owner/Co-owner
 *    protected) and every change writes a tamper-evident audit entry.
 *  - Staff tasks live in the forward-declared `Staff Tasks` table; until the
 *    schema sync runs the calls return an honest SCHEMA_SYNC_REQUIRED error.
 */
import { signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import {
  APP_URL,
  NOT_SYNCED_MESSAGE,
  createWithOptionalFields,
  findAllRows,
  findAuthUser,
  hasCapability,
  listAuthUsers,
  requireNotRestricted,
  tableClient,
  updateWithOptionalFields,
} from './platform-core.server';

/* The build's import-protection plugin flags a `.server` import referenced from
   a module-scope helper. `syncError` runs only inside handlers, but it is
   declared at module scope, so it uses a verbatim copy of the message rather
   than the imported constant. */
const SYNC_MESSAGE = 'This feature needs the INKREALM schema update to be applied to the live database (run zitejs sync with a database token). No data was changed.';
import {
  ALL_PERMISSIONS,
  APPOINTABLE_ROLES,
  BASE_ROLE_FOR,
  DASHBOARD_LABELS,
  DASHBOARD_PATHS,
  PERMISSION_GROUPS,
  ROLE_PERMISSIONS,
  STAFF_TASK_STATUSES,
  buildStaffAuditRecord,
  buildStaffDirectoryEntry,
  canManageStaffDirectory,
  canTransitionTaskStatus,
  checkExtraPermissions,
  canonicalRole,
  checkRoleAssignment,
  composeGrantNotes,
  dashboardForRoles,
  effectiveRole,
  effectiveRoles,
  hasPermission,
  isActiveStaff,
  isLeadership,
  isPendingStaffRow,
  isTaskOverdue,
  parsePermissionList,
  parseStaffTokens,
  permissionMatrix,
  primaryActorRole,
  resolvePermissions,
  resolveStaffStatus,
  sortStaffTasks,
  type Permission,
} from '@project/components/platform/permissions';

/* ------------------------------------------------------------------ */
/* Internal helpers (used only inside handlers)                       */
/* ------------------------------------------------------------------ */

async function roleRowsFor(userId: string): Promise<any[]> {
  const result = await zite.platformRoles.findAll({ filters: { userId, active: true }, limit: 100 }).catch(() => ({ records: [] as any[] }));
  return result.records as any[];
}

/** Every Platform Roles row for an account, including pending invited appointments. */
async function allRoleRowsFor(userId: string): Promise<any[]> {
  const result = await zite.platformRoles.findAll({ filters: { userId }, limit: 100 }).catch(() => ({ records: [] as any[] }));
  return result.records as any[];
}

type StaffContext = {
  userId: string;
  roles: string[];
  permissions: Permission[];
  dashboard: string;
  isLeadership: boolean;
  department: string;
  assignedGuildIds: string[];
  contentCategories: string[];
  status: string;
};

async function staffContextFor(userId: string): Promise<StaffContext> {
  const rows = await roleRowsFor(userId);
  const roles = effectiveRoles(rows);
  const permissions = resolvePermissions(rows);
  const staffRows = rows
    .filter(row => effectiveRole(row) && !['Author', 'Reader'].includes(effectiveRole(row) ?? ''))
    .sort((a, b) => (ROLE_PERMISSIONS[effectiveRole(b) ?? '']?.length ?? 0) - (ROLE_PERMISSIONS[effectiveRole(a) ?? '']?.length ?? 0));
  const primary = staffRows[0];
  return {
    userId,
    roles,
    permissions,
    dashboard: dashboardForRoles(roles),
    isLeadership: isLeadership(roles),
    department: String(primary?.department ?? ''),
    assignedGuildIds: splitList(primary?.assignedGuildIds ?? ''),
    contentCategories: splitList(primary?.contentCategories ?? ''),
    status: resolveStaffStatus(primary ?? {}),
  };
}

function splitList(raw: unknown): string[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  return text.split(/[,\n]/).map(item => item.trim()).filter(Boolean);
}

async function requireStaffPermission(userId: string, permission: Permission | Permission[]): Promise<StaffContext> {
  await requireNotRestricted(userId);
  const context = await staffContextFor(userId);
  const needed = Array.isArray(permission) ? permission : [permission];
  if (!needed.some(item => hasPermission(context.permissions, item))) {
    throw new ZiteError('FORBIDDEN', 'You do not have permission to perform this staff action.');
  }
  return context;
}

async function writeStaffAudit(actorUserId: string, input: { action: string; targetUserId: string; previousState?: string; newState?: string; reason?: string }) {
  const record = buildStaffAuditRecord({ actorUserId, ...input });
  return zite.moderationAndAudit.create({
    record: {
      targetType: record.targetType + ' · ' + input.action,
      targetId: record.targetId,
      caseType: 'Security',
      caseStatus: 'Actioned',
      reasonAndEvidence: record.reasonAndEvidence,
      decisionNotes: record.decisionNotes,
      reviewedBy: record.reviewedBy,
    },
  });
}

async function notifyStaff(userIds: string[], title: string, message: string, targetUrl = '') {
  const unique = [...new Set(userIds.filter(Boolean))];
  for (const recipientUserId of unique) {
    await zite.platformNotifications.create({
      record: { notificationTitle: title, notificationMessage: message, recipientUserId, notificationType: 'System', targetUrl: targetUrl || APP_URL() + '/', read: false },
    }).catch(() => null);
  }
  return unique.length;
}

async function staffUserDirectory() {
  const [users, profiles] = await Promise.all([listAuthUsers(2000), findAllRows(zite.readerProfiles, { limit: 2000 }).catch(() => [] as any[])]);
  const nameByEmail = new Map<string, string>((profiles as any[]).map(p => [String(p.accountEmail ?? '').toLowerCase(), String(p.displayName ?? '')]));
  return (users as any[]).map(u => {
    const email = String(u.email ?? '');
    const raw = String(u.name ?? '').trim();
    const name = nameByEmail.get(email.toLowerCase()) || [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || (raw && raw !== u.id && !/^\d+$/.test(raw) ? raw : '') || email || 'Unnamed account';
    return { id: String(u.id), email, name };
  });
}

function describeRow(row: any) {
  const role = effectiveRole(row);
  return `${role || row?.role || 'Role'}${row?.active === false ? ' (inactive)' : ''} [${resolveStaffStatus(row)}]`;
}

/* ------------------------------------------------------------------ */
/* Context: who am I as staff?                                        */
/* ------------------------------------------------------------------ */

export const getMyStaffContext = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in account’s effective staff roles, granular permissions, dashboard and assignment scope',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const rows = await roleRowsFor(context.user.id);
  const roles = effectiveRoles(rows);
  const permissions = resolvePermissions(rows);
  const dashboard = dashboardForRoles(roles);
  const activeRow = rows.find(row => effectiveRole(row)) ?? null;
  const tokens = parseStaffTokens(activeRow?.grantNotes);
  // Pending staff appointments awaiting acceptance are stored inactive; they
  // surface here only so the invited account can explicitly accept them.
  const pendingInvitations = (await allRoleRowsFor(context.user.id))
    .filter(row => isPendingStaffRow(row) && effectiveRole(row) && !['Author', 'Reader'].includes(effectiveRole(row) ?? ''))
    .map(row => ({
      rowId: String(row.id ?? ''),
      role: effectiveRole(row) ?? '',
      invitedBy: String(row.grantedByUserId ?? ''),
      note: parseStaffTokens(row.grantNotes).human,
      createdAt: row.createdAt ?? '',
    }));
  return {
    pendingInvitations,
    roles,
    storedRoles: rows.map(row => String(row.role ?? '')),
    permissions,
    dashboard,
    dashboardLabel: DASHBOARD_LABELS[dashboard as keyof typeof DASHBOARD_LABELS] ?? 'Member',
    dashboardPath: DASHBOARD_PATHS[dashboard as keyof typeof DASHBOARD_PATHS] ?? '/',
    isStaff: roles.some(role => ['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'].includes(role)),
    isLeadership: isLeadership(roles),
    department: String(activeRow?.department ?? ''),
    assignedGuildIds: splitList(activeRow?.assignedGuildIds ?? ''),
    contentCategories: splitList(activeRow?.contentCategories ?? ''),
    status: resolveStaffStatus(activeRow ?? {}),
    designation: effectiveRole(activeRow ?? {}) ?? '',
    extraPermissions: [...new Set(rows.flatMap(row => [...parsePermissionList(row.permissions), ...parsePermissionList(parseStaffTokens(row.grantNotes).permissions)]))],
    note: tokens.human,
    permissionGroups: PERMISSION_GROUPS,
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Staff management (Owner / Co-owner, or delegated manage_staff)     */
/* ------------------------------------------------------------------ */

export const listStaffMembers = signedInFn({
  method: 'GET',
  description: 'Lists appointed staff, their effective roles, permissions, status and recent staff activity for staff management',
}).handler(async ({ context }) => {
  // The full staff directory (names, emails, invitations and staff audit
  // activity) is restricted to platform.manage_staff and protected leadership.
  const actor = await requireStaffPermission(context.user.id, 'platform.manage_staff');
  if (!canManageStaffDirectory({ roles: actor.roles, permissions: actor.permissions })) {
    throw new ZiteError('FORBIDDEN', 'Only the Owner, Co-owner or an authorized staff manager may view the staff directory.');
  }
  const [allRoleRows, directory, invitations, recentAudit] = await Promise.all([
    findAllRows(zite.platformRoles, { limit: 4000 }).catch(() => [] as any[]),
    staffUserDirectory(),
    findAllRows(zite.platformInvitations, { sort: [{ field: 'createdAt', direction: 'desc' }], limit: 500 }).catch(() => [] as any[]),
    zite.moderationAndAudit.findAll({ filters: { targetType: { contains: 'Staff Authority' } }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 40 }).catch(() => ({ records: [] as any[] })),
  ]);
  // Active appointments plus pending (unaccepted) staff invitations belong in
  // the directory; retired rows are omitted.
  const roleRows = (allRoleRows as any[]).filter(row => row.active !== false || isPendingStaffRow(row));
  const byEmail = new Map(directory.map(user => [user.email.toLowerCase(), user]));
  const userById = new Map(directory.map(user => [user.id, user]));
  const grouped = new Map<string, any[]>();
  for (const row of roleRows) {
    const role = effectiveRole(row);
    if (!role || ['Author', 'Reader'].includes(role)) continue;
    const key = String(row.userId ?? '');
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  const members = [...grouped.entries()].map(([userId, rows]) => {
    const primary = rows.slice().sort((a, b) => (ROLE_PERMISSIONS[effectiveRole(a) ?? ''] ?? []).length * -1 - ((ROLE_PERMISSIONS[effectiveRole(b) ?? ''] ?? []).length * -1))[0];
    const user = userById.get(userId);
    const roles = effectiveRoles(rows);
    const permissions = resolvePermissions(rows);
    const tokens = parseStaffTokens(primary?.grantNotes);
    return {
      userId,
      name: user?.name ?? 'Staff member',
      email: user?.email ?? '',
      roles,
      primaryRole: effectiveRole(primary ?? {}) || primary?.role || '',
      permissions,
      extraPermissions: [...new Set(rows.flatMap(row => [...parsePermissionList(row.permissions), ...parsePermissionList(parseStaffTokens(row.grantNotes).permissions)]))],
      status: resolveStaffStatus(rows.slice().sort((a, b) => (a.active === false ? 1 : 0) - (b.active === false ? 1 : 0))[0] ?? {}),
      department: String(primary?.department ?? ''),
      assignedGuildIds: splitList(primary?.assignedGuildIds ?? ''),
      contentCategories: splitList(primary?.contentCategories ?? ''),
      grantedBy: String(primary?.grantedByUserId ?? ''),
      note: tokens.human,
      rowIds: rows.map(row => String(row.id)),
      persistedColumns: Boolean(primary?.staffDesignation || primary?.permissions || primary?.staffStatus),
    };
  }).sort((a, b) => (a.primaryRole === 'Owner' ? 0 : a.primaryRole === 'Co-owner' ? 1 : 2) - (b.primaryRole === 'Owner' ? 0 : b.primaryRole === 'Co-owner' ? 1 : 2) || a.name.localeCompare(b.name));

  const pendingInvites = invitations
    .filter((invite: any) => invite.inviteStatus === 'Pending' && ['Admin', 'Moderator', 'Editor'].includes(String(invite.inviteRole ?? '')))
    .map((invite: any) => ({
      id: String(invite.id),
      email: String(invite.inviteEmail ?? ''),
      role: String(invite.inviteRole ?? ''),
      expiresAt: String(invite.expiresAt ?? ''),
      expired: new Date(invite.expiresAt ?? 0).getTime() < Date.now(),
      invitedBy: String(invite.invitedByUserId ?? ''),
    }));

  const totalsByRole: Record<string, number> = {};
  for (const role of ['Owner', 'Co-owner', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator']) {
    totalsByRole[role] = members.filter(member => member.primaryRole === role).length;
  }
  return {
    members,
    pendingInvites,
    totalsByRole,
    totals: {
      staff: members.length,
      active: members.filter(member => member.status === 'Active').length,
      suspended: members.filter(member => member.status === 'Suspended').length,
      pendingInvitations: pendingInvites.filter(invite => !invite.expired).length,
    },
    recentActivity: (recentAudit.records ?? []).map((row: any) => ({
      id: row.id,
      action: String(row.targetType ?? '').replace('Staff Authority · ', ''),
      target: String(row.targetId ?? ''),
      timestamp: row.createdAt ?? '',
      actor: row.reviewedBy ?? '',
      detail: String(row.reasonAndEvidence ?? ''),
    })),
    directory: directory.map(user => ({ id: user.id, name: user.name, email: user.email })),
    roleOptions: APPOINTABLE_ROLES,
    matrix: permissionMatrix(),
    canManageStaff: actor.isLeadership || actor.permissions.includes('platform.manage_staff'),
    schemaNote: 'Staff metadata is stored on Platform Roles; the dedicated staffDesignation/permissions/staffStatus columns (and the Staff Tasks table) appear after the pending schema sync. Until then staff metadata is mirrored in the role grant note.',
    generatedAt: new Date().toISOString(),
  };
});

export const saveStaffMember = signedInFn({
  method: 'POST',
  description: 'Appoints, changes or suspends a staff member with granular permissions, recording an immutable staff audit entry',
}).validator(z.object({
  userId: z.string().trim().min(1),
  role: z.string().trim().min(1),
  extraPermissions: z.array(z.string()).max(60).default([]),
  department: z.string().trim().max(160).default(''),
  assignedGuildIds: z.array(z.string()).max(100).default([]),
  contentCategories: z.array(z.string().max(80)).max(60).default([]),
  status: z.enum(['Active', 'Invited', 'Suspended']).default('Active'),
  notes: z.string().trim().min(3).max(1000),
}))
.handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'platform.manage_staff');
  const targetRowsRaw = await zite.platformRoles.findAll({ filters: { userId: data.userId }, limit: 100 });
  const activeTargetRows = targetRowsRaw.records.filter((row: any) => row.active !== false && effectiveRole(row));
  const pendingTargetRows = targetRowsRaw.records.filter((row: any) => isPendingStaffRow(row) && effectiveRole(row));
  const targetRoles = effectiveRoles(targetRowsRaw.records);
  const check = checkRoleAssignment({
    actorRoles: actor.roles,
    actorPermissions: actor.permissions,
    actorUserId: context.user.id,
    targetUserId: data.userId,
    targetRoles,
    nextRole: data.role,
  });
  if (!check.ok) throw new ZiteError(check.code as any, check.message);
  const extra = checkExtraPermissions(actor.roles, data.extraPermissions);
  if (!extra.ok) throw new ZiteError('FORBIDDEN', extra.message);
  const baseRole = BASE_ROLE_FOR[data.role];
  if (!baseRole) throw new ZiteError('BAD_REQUEST', 'Unsupported staff role.');

  const previous = [...activeTargetRows.map(describeRow), ...pendingTargetRows.map(describeRow)].join(', ') || 'No staff role';
  // Owner and Co-owner rows are protected: never reused or overwritten here.
  const replaceable = (row: any) => !['Owner', 'Co-owner', 'Author', 'Reader'].includes(effectiveRole(row) ?? '');
  const currentPrimary = activeTargetRows.find(replaceable) ?? pendingTargetRows.find(replaceable);
  const grantNotes = composeGrantNotes(data.notes, { designation: data.role, permissions: extra.permissions, status: data.status });
  const optional = {
    staffDesignation: data.role,
    permissions: JSON.stringify(extra.permissions),
    department: data.department || null,
    assignedGuildIds: data.assignedGuildIds.join(','),
    contentCategories: data.contentCategories.join(','),
    staffStatus: data.status,
  };
  // An appointment recorded as Invited stays INACTIVE until the invited account
  // explicitly accepts it; only Active appointments carry roles/permissions.
  const appointmentActive = data.status !== 'Invited';
  if (currentPrimary && effectiveRole(currentPrimary) === data.role) {
    await updateWithOptionalFields(zite.platformRoles, currentPrimary.id, { role: baseRole, active: appointmentActive, grantNotes }, optional);
  } else {
    // Retire existing staff rows for this account (one staff appointment at a time) then create the new one.
    for (const row of [...activeTargetRows, ...pendingTargetRows]) {
      if (row.id === currentPrimary?.id) continue;
      if (['Owner', 'Co-owner'].includes(effectiveRole(row) ?? '')) continue;
      await zite.platformRoles.update({ id: row.id, record: { active: false, grantNotes: composeGrantNotes('Replaced by ' + data.role + ' appointment. ' + data.notes, { designation: effectiveRole(row) ?? '', status: 'Removed' }) } });
    }
    if (currentPrimary) {
      await updateWithOptionalFields(zite.platformRoles, currentPrimary.id, { role: baseRole, active: appointmentActive, grantNotes }, optional);
    } else {
      await createWithOptionalFields(zite.platformRoles, { userId: data.userId, role: baseRole, scope: 'Platform', active: appointmentActive, grantedByUserId: context.user.id, grantNotes }, optional);
    }
  }
  const newState = `${data.role} [${data.status}] permissions=${extra.permissions.join(',') || 'role defaults'}${appointmentActive ? '' : ' · awaiting invitation acceptance'}`;
  const target = await findAuthUser(data.userId);
  await writeStaffAudit(context.user.id, { action: previous === 'No staff role' ? 'Appointed staff' : 'Changed staff role', targetUserId: data.userId, previousState: previous, newState, reason: data.notes });
  const appointmentMessage = data.status === 'Invited'
    ? `You have been invited to serve as ${data.role}. Staff access stays locked until you accept the appointment from your Staff Access page. ${data.department ? 'Work area: ' + data.department + '. ' : ''}Reason: ${data.notes}`
    : `You are now appointed as ${data.role} (${data.status}). ${data.department ? 'Work area: ' + data.department + '. ' : ''}Reason: ${data.notes}`;
  await notifyStaff([data.userId], data.status === 'Invited' ? 'Your INKREALM staff invitation awaits acceptance' : 'Your INKREALM staff appointment was updated', appointmentMessage, APP_URL() + (data.status === 'Invited' ? '/#admin' : (DASHBOARD_PATHS[dashboardForRoles([data.role]) as keyof typeof DASHBOARD_PATHS] ?? '/')));
  const leadershipIds = await leadershipUserIds();
  return { saved: true, role: data.role, status: data.status, permissions: extra.permissions, notified: target ? 1 : 0, leadersNotified: await notifyStaff(leadershipIds.filter(id => id !== context.user.id), 'Staff appointment changed', `${target?.email ?? data.userId} is now ${data.role} (${data.status}). ${data.notes}`) };
});

async function leadershipUserIds(): Promise<string[]> {
  const rows = await findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]);
  return [...new Set((rows as any[]).filter(row => ['Owner', 'Co-owner'].includes(String(row.role ?? ''))).map(row => String(row.userId ?? '')))].filter(Boolean);
}

export const setStaffStatus = signedInFn({
  method: 'POST',
  description: 'Suspends, restores or removes a staff appointment without deleting the account or its content',
}).validator(z.object({
  userId: z.string().trim().min(1),
  action: z.enum(['Suspend', 'Restore', 'Remove']),
  notes: z.string().trim().min(3).max(1000),
}))
.handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'platform.manage_staff');
  const { records } = await zite.platformRoles.findAll({ filters: { userId: data.userId }, limit: 100 });
  // Active appointments are actionable; pending (Invited) appointments can only
  // be removed or restored (restore activates them).
  const staffRows = records.filter((row: any) => {
    const role = effectiveRole(row);
    if (!role || ['Author', 'Reader'].includes(role)) return false;
    return row.active !== false || isPendingStaffRow(row);
  });
  if (!staffRows.length) throw new ZiteError('NOT_FOUND', 'No active staff appointment found for this account.');
  const targetRoles = effectiveRoles(records);
  const removing = data.action === 'Remove';
  const check = checkRoleAssignment({ actorRoles: actor.roles, actorPermissions: actor.permissions, actorUserId: context.user.id, targetUserId: data.userId, targetRoles, removing: true });
  if (!check.ok) throw new ZiteError(check.code as any, check.message);
  const previous = staffRows.map(describeRow).join(', ');
  for (const row of staffRows) {
    const role = effectiveRole(row) ?? '';
    if (['Owner', 'Co-owner'].includes(role)) {
      throw new ZiteError('FORBIDDEN', 'Protected Owner and Co-owner roles cannot be changed through staff management.');
    }
    const base = BASE_ROLE_FOR[role] ?? String(row.role ?? '');
    if (removing) {
      await updateWithOptionalFields(zite.platformRoles, row.id, { active: false, grantNotes: composeGrantNotes('Staff authority removed. ' + data.notes, { designation: role, status: 'Removed' }) }, { staffStatus: 'Removed' });
      continue;
    }
    if (data.action === 'Restore' && isPendingStaffRow(row)) {
      // A pending appointment is not activated by Restore: it stays awaiting
      // explicit acceptance by the invited account.
      await updateWithOptionalFields(zite.platformRoles, row.id, { role: base, active: false, grantNotes: composeGrantNotes(data.notes, { designation: role, status: 'Invited' }) }, { staffStatus: 'Invited' });
      continue;
    }
    const nextStatus = data.action === 'Suspend' ? 'Suspended' : 'Active';
    const nextActive = nextStatus === 'Active';
    await updateWithOptionalFields(zite.platformRoles, row.id, { role: base, active: nextActive, grantNotes: composeGrantNotes(data.notes, { designation: role, status: nextStatus }) }, { staffStatus: nextStatus });
  }
  const actionLabel = data.action === 'Suspend' ? 'Suspended staff' : data.action === 'Restore' ? 'Restored staff' : 'Removed staff';
  await writeStaffAudit(context.user.id, { action: actionLabel, targetUserId: data.userId, previousState: previous, newState: data.action === 'Remove' ? 'Removed (account and content retained)' : data.action === 'Suspend' ? 'Suspended' : 'Active', reason: data.notes });
  await notifyStaff([data.userId], 'Your INKREALM staff access changed', data.action === 'Suspend' ? 'Your staff access is suspended. ' + data.notes : data.action === 'Remove' ? 'Your staff appointment was removed. ' + data.notes : 'Your staff access was restored. ' + data.notes);
  return { updated: true, action: data.action };
});

/**
 * Explicitly accepts a pending staff appointment. The signed-in account must
 * match the invited user id; the appointment row then becomes Active and its
 * role/permissions take effect. Every acceptance is audited.
 */
export const acceptStaffInvitation = signedInFn({
  method: 'POST',
  description: 'Accepts a pending staff appointment for the signed-in account so its role and permissions become active',
}).validator(z.object({ rowId: z.string().trim().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const row = await zite.platformRoles.findOne({ id: data.rowId }).catch(() => undefined);
  if (!row || String(row.userId ?? '') !== context.user.id) throw new ZiteError('NOT_FOUND', 'This staff appointment was not found for your account.');
  if (!isPendingStaffRow(row)) throw new ZiteError('CONFLICT', 'This staff appointment is not awaiting acceptance.');
  const role = effectiveRole(row) || canonicalRole(row.role) || 'Staff';
  if (['Author', 'Reader'].includes(role)) throw new ZiteError('BAD_REQUEST', 'Only delegated staff appointments require acceptance.');
  const base = BASE_ROLE_FOR[role] ?? String(row.role ?? '');
  const tokens = parseStaffTokens(row.grantNotes);
  await updateWithOptionalFields(
    zite.platformRoles,
    row.id,
    { role: base, active: true, grantNotes: composeGrantNotes(tokens.human, { designation: role, permissions: tokens.permissions, status: 'Active' }) },
    { staffStatus: 'Active' },
  );
  await writeStaffAudit(context.user.id, { action: 'Accepted staff invitation', targetUserId: context.user.id, previousState: `${role} [Invited]`, newState: `${role} [Active]`, reason: 'Invitation accepted by the invited account.' });
  const leadershipIds = await leadershipUserIds();
  await notifyStaff(leadershipIds.filter(id => id !== context.user.id), 'Staff invitation accepted', `${context.user.email ?? context.user.id} accepted the ${role} appointment.`);
  return { accepted: true, role, dashboard: dashboardForRoles([role]) };
});

/* ------------------------------------------------------------------ */
/* Staff tasks (forward-declared Staff Tasks table)                   */
/* ------------------------------------------------------------------ */

function syncError(error: unknown): never {
  const status = Number((error as { status?: number; statusCode?: number } | null)?.status ?? (error as { statusCode?: number } | null)?.statusCode ?? 0);
  const message = String((error as { message?: string } | null)?.message ?? '');
  if (status === 412 || /not synced|schema sync|unknown field|unknown column|does not exist/i.test(message)) {
    throw new ZiteError('CONFLICT', SYNC_MESSAGE);
  }
  throw error;
}

export const listStaffTasks = signedInFn({
  method: 'GET',
  description: 'Lists staff tasks visible to the signed-in staff member by permission and assignment',
}).validator(z.object({ scope: z.enum(['mine', 'all']).default('mine') })).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, ['staff.tasks', 'moderation.assign_tasks', 'editorial.assign_editors', 'platform.manage_staff', 'platform.overview']);
  if (!(await hasCapability('staffTasks'))) {
    return { synced: false, tasks: [], message: NOT_SYNCED_MESSAGE, canAssign: false, statuses: STAFF_TASK_STATUSES };
  }
  const canAssign = ['moderation.assign_tasks', 'editorial.assign_editors', 'platform.manage_staff'].some(permission => hasPermission(actor.permissions, permission as Permission));
  const rows = data.scope === 'all' && (canAssign || actor.isLeadership)
    ? await findAllRows(tableClient('staffTasks'), { sort: [{ field: 'createdAt', direction: 'desc' }], limit: 2000 })
    : await findAllRows(tableClient('staffTasks'), { filters: { assignedToUserId: context.user.id }, limit: 2000 });
  const directory = await staffUserDirectory();
  const byId = new Map(directory.map(user => [user.id, user]));
  const tasks = sortStaffTasks((rows as any[]).map(row => ({
    id: String(row.id),
    title: String(row.taskTitle ?? 'Untitled task'),
    taskType: String(row.taskType ?? 'Administrative'),
    assignedToUserId: String(row.assignedToUserId ?? ''),
    assignedToName: byId.get(String(row.assignedToUserId ?? ''))?.name ?? 'Unassigned',
    assignedByUserId: String(row.assignedByUserId ?? ''),
    priority: String(row.taskPriority ?? 'Normal'),
    deadline: row.deadline ?? '',
    status: String(row.staffTaskStatus ?? 'New'),
    progressPercent: Number(row.progressPercent ?? 0),
    details: String(row.taskDetails ?? ''),
    internalNotes: String(row.internalNotes ?? ''),
    relatedCaseId: String(row.relatedCaseId ?? ''),
    relatedStoryId: String(row.relatedStoryId ?? ''),
    relatedGuildId: String(row.relatedGuildId ?? ''),
    createdAt: row.createdAt ?? '',
    updatedAt: row.updatedAt ?? '',
    overdue: isTaskOverdue({ deadline: row.deadline, staffTaskStatus: row.staffTaskStatus }),
  })));
  return { synced: true, tasks, message: '', canAssign, canManageNotes: hasPermission(actor.permissions, 'staff.notes'), statuses: STAFF_TASK_STATUSES, staffOptions: directory };
});

export const createStaffTask = signedInFn({
  method: 'POST',
  description: 'Assigns an editorial, moderation or administrative staff task with priority and deadline',
}).validator(z.object({
  title: z.string().trim().min(3).max(180),
  taskType: z.enum(['Editorial', 'Moderation', 'Administrative']),
  assignedToUserId: z.string().trim().min(1),
  priority: z.enum(['Low', 'Normal', 'High', 'Urgent']).default('Normal'),
  deadline: z.string().optional().default(''),
  details: z.string().trim().max(4000).default(''),
  relatedCaseId: z.string().max(120).default(''),
  relatedStoryId: z.string().max(120).default(''),
  relatedGuildId: z.string().max(120).default(''),
})).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, ['moderation.assign_tasks', 'editorial.assign_editors', 'platform.manage_staff']);
  if (data.taskType === 'Editorial' && !actor.isLeadership && !hasPermission(actor.permissions, 'editorial.assign_editors')) throw new ZiteError('FORBIDDEN', 'Assigning editorial tasks requires the assign-editors permission.');
  if (data.taskType === 'Moderation' && !actor.isLeadership && !hasPermission(actor.permissions, 'moderation.assign_tasks')) throw new ZiteError('FORBIDDEN', 'Assigning moderation tasks requires the assign-moderation-tasks permission.');
  const targetRows = await roleRowsFor(data.assignedToUserId);
  const targetRoles = effectiveRoles(targetRows);
  if (!targetRoles.length) throw new ZiteError('BAD_REQUEST', 'Tasks can only be assigned to appointed staff members.');
  if (!(await hasCapability('staffTasks'))) throw new ZiteError('CONFLICT', NOT_SYNCED_MESSAGE);
  const created = await createWithOptionalFields(tableClient('staffTasks'), {
    taskTitle: data.title,
    taskType: data.taskType,
    assignedToUserId: data.assignedToUserId,
    assignedByUserId: context.user.id,
    taskPriority: data.priority,
    deadline: data.deadline || null,
    staffTaskStatus: 'Assigned',
    progressPercent: 0,
    taskDetails: data.details,
    internalNotes: '',
    relatedCaseId: data.relatedCaseId || null,
    relatedStoryId: data.relatedStoryId || null,
    relatedGuildId: data.relatedGuildId || null,
    updatedAt: new Date().toISOString(),
  }, {});
  await notifyStaff([data.assignedToUserId], 'New staff task assigned', `${data.taskType} task: ${data.title}${data.deadline ? ' · due ' + data.deadline : ''}. ${data.details}`.trim(), APP_URL() + '/');
  await writeStaffAudit(context.user.id, { action: 'Assigned staff task', targetUserId: data.assignedToUserId, newState: `${data.taskType} task "${data.title}" [${data.priority}]`, reason: data.details || 'Task assignment' });
  return { created: true, id: String((created as any)?.id ?? '') };
});

export const updateStaffTask = signedInFn({
  method: 'POST',
  description: 'Progresses, reassigns, notes or escalates a staff task following the allowed status flow',
}).validator(z.object({
  taskId: z.string().trim().min(1),
  status: z.enum(['New', 'Assigned', 'In Progress', 'Awaiting Review', 'Escalated', 'Completed', 'Cancelled']).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  assignedToUserId: z.string().optional(),
  internalNotes: z.string().max(4000).optional(),
  note: z.string().max(1000).default(''),
})).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'staff.tasks');
  if (!(await hasCapability('staffTasks'))) throw new ZiteError('CONFLICT', NOT_SYNCED_MESSAGE);
  const task = await tableClient('staffTasks').findOne({ id: data.taskId });
  if (!task) throw new ZiteError('NOT_FOUND', 'Staff task not found.');
  const isAssignee = task.assignedToUserId === context.user.id;
  const canReassign = ['moderation.assign_tasks', 'editorial.assign_editors', 'platform.manage_staff'].some(permission => hasPermission(actor.permissions, permission as Permission)) || actor.isLeadership;
  if (!isAssignee && !canReassign) throw new ZiteError('FORBIDDEN', 'You can only update tasks assigned to you.');
  if (data.assignedToUserId && data.assignedToUserId !== task.assignedToUserId && !canReassign) throw new ZiteError('FORBIDDEN', 'Reassigning a task requires assignment authority.');
  const previous = `${task.staffTaskStatus ?? 'New'} · ${task.assignedToUserId ?? 'unassigned'} · ${Number(task.progressPercent ?? 0)}%`;
  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (data.status && data.status !== task.staffTaskStatus) {
    if (!canTransitionTaskStatus(String(task.staffTaskStatus ?? 'New'), data.status)) throw new ZiteError('CONFLICT', `A task cannot move from ${task.staffTaskStatus ?? 'New'} to ${data.status}.`);
    patch.staffTaskStatus = data.status;
    if (data.status === 'Completed') patch.progressPercent = 100;
  }
  if (data.progressPercent !== undefined) patch.progressPercent = data.progressPercent;
  if (data.assignedToUserId) {
    const targetRoles = await roleRowsFor(data.assignedToUserId);
    if (!targetRoles.length) throw new ZiteError('BAD_REQUEST', 'Tasks can only be reassigned to appointed staff.');
    patch.assignedToUserId = data.assignedToUserId;
  }
  if (data.internalNotes !== undefined) patch.internalNotes = data.internalNotes;
  const updated = await tableClient('staffTasks').update({ id: data.taskId, record: patch });
  void updated;
  const assignee = String(patch.assignedToUserId ?? task.assignedToUserId ?? '');
  if (patch.assignedToUserId && patch.assignedToUserId !== task.assignedToUserId) {
    await notifyStaff([assignee], 'Staff task reassigned to you', `${task.taskTitle ?? 'Task'} was reassigned to you. ${data.note}`.trim());
  }
  if (data.status === 'Escalated' || data.status === 'Awaiting Review') {
    const leaders = (await leadershipUserIds()).filter(id => id !== context.user.id);
    await notifyStaff(leaders, `Staff task ${data.status}`, `${task.taskTitle ?? 'Task'} is now ${data.status}. ${data.note}`.trim());
  }
  await writeStaffAudit(context.user.id, { action: 'Updated staff task', targetUserId: assignee, previousState: previous, newState: `${patch.staffTaskStatus ?? task.staffTaskStatus ?? 'New'} · ${patch.assignedToUserId ?? task.assignedToUserId ?? 'unassigned'} · ${patch.progressPercent ?? task.progressPercent ?? 0}%`, reason: data.note || 'Task progress update' });
  return { updated: true, status: String(patch.staffTaskStatus ?? task.staffTaskStatus ?? 'New') };
});

/* ------------------------------------------------------------------ */
/* Staff dashboards                                                   */
/* ------------------------------------------------------------------ */

export const getStaffDashboard = signedInFn({
  method: 'GET',
  description: 'Returns the permission-scoped dashboard payload for a delegated staff role from live platform records',
}).validator(z.object({ dashboard: z.enum(['secondary-admin', 'chief-editor', 'editor', 'supermoderator', 'moderator']).optional() })).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, ['platform.overview', 'editorial.view_submissions', 'moderation.view_reports', 'guild.view_assigned', 'platform.manage_users']);
  const dashboard = data.dashboard ?? (actor.dashboard as 'secondary-admin' | 'chief-editor' | 'editor' | 'supermoderator' | 'moderator');
  // A staff member can only open the dashboard their own role resolves to;
  // leadership (Owner / Co-owner) may inspect any delegated dashboard.
  if (!actor.isLeadership && dashboard !== actor.dashboard) {
    throw new ZiteError('FORBIDDEN', 'This dashboard belongs to a different staff role.');
  }
  const dashboardGate: Record<string, Permission> = {
    'secondary-admin': 'platform.overview',
    'chief-editor': 'editorial.view_submissions',
    editor: 'editorial.view_submissions',
    supermoderator: 'moderation.view_reports',
    moderator: 'moderation.view_reports',
  };
  if (!hasPermission(actor.permissions, dashboardGate[dashboard] ?? 'platform.overview')) {
    throw new ZiteError('FORBIDDEN', 'You do not have permission to view this staff dashboard.');
  }
  const permitted = (permission: Permission) => hasPermission(actor.permissions, permission);

  const [stories, chapters, cases, reports, tasksSynced, staffRows, directory, enforcement, appeals, guildPosts, guildReplies, notifications] = await Promise.all([
    findAllRows(zite.stories, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.chapters, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.moderationAndAudit, { limit: 2000 }).catch(() => [] as any[]),
    permitted('moderation.view_reports') ? findAllRows(zite.platformReports, { limit: 2000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    hasCapability('staffTasks') as Promise<boolean>,
    findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]),
    staffUserDirectory(),
    permitted('platform.manage_users') || permitted('moderation.warnings') ? findAllRows(zite.accountEnforcement, { limit: 1000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    permitted('platform.overview') ? findAllRows(zite.accountAppeals, { limit: 500 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    permitted('guild.view_assigned') || permitted('moderation.review_posts') ? findAllRows(zite.guildHallPosts, { limit: 1000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    permitted('moderation.review_posts') ? findAllRows(zite.guildHallReplies, { limit: 1000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    findAllRows(zite.platformNotifications, { filters: { recipientUserId: context.user.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 30 }).catch(() => [] as any[]),
  ]);

  const storyById = new Map(stories.map(story => [String(story.id), story]));
  const userById = new Map(directory.map(user => [user.id, user]));
  const nameFor = (userId: unknown) => userById.get(String(userId ?? ''))?.name ?? 'Unknown account';
  const openSubmissionCases = cases.filter((row: any) => row.caseType === 'Story Submission' && row.caseStatus === 'Open');
  const decidedSubmissionCases = cases.filter((row: any) => row.caseType === 'Story Submission' && row.caseStatus === 'Actioned');
  const pendingStories = openSubmissionCases.map((row: any) => {
    const story = storyById.get(String(row.targetId ?? ''));
    const chapter = chapters.find((item: any) => item.id === row.targetId);
    const storyForChapter = chapter ? storyById.get(String(chapter.storyId ?? '')) : story;
    const targetStory = story ?? storyForChapter;
    return {
      caseId: String(row.id),
      storyId: String(targetStory?.id ?? ''),
      title: String(targetStory?.storyTitle ?? 'Untitled story'),
      author: String(targetStory?.author ?? 'Unknown author'),
      authorUserId: String(targetStory?.ownerUserId ?? ''),
      genres: Array.isArray(targetStory?.genres) ? targetStory.genres : [],
      submittedAt: row.createdAt ?? '',
      ageHours: row.createdAt ? Math.round((Date.now() - new Date(row.createdAt).getTime()) / 360000) / 10 : 0,
      assignedTo: String(row.reviewedBy ?? ''),
      recommendation: recommendationOf(String(row.decisionNotes ?? '')),
      firstChapterTitle: chapter?.chapterTitle ?? '',
    };
  });
  const myAssignments = pendingStories.filter(item => item.assignedTo === context.user.id);
  const decisionsByStaff = new Map<string, { reviewed: number; approved: number; rejected: number; revisions: number; turnaroundHours: number[] }>();
  for (const row of decidedSubmissionCases) {
    const notes = String(row.decisionNotes ?? '');
    const reviewer = String(row.reviewedBy ?? '');
    const entry = decisionsByStaff.get(reviewer) ?? { reviewed: 0, approved: 0, rejected: 0, revisions: 0, turnaroundHours: [] };
    if (/^Approve/i.test(notes)) { entry.approved += 1; entry.reviewed += 1; } else if (/^Reject/i.test(notes)) { entry.rejected += 1; entry.reviewed += 1; } else if (/^Revision/i.test(notes)) { entry.revisions += 1; }
    if (row.createdAt) entry.turnaroundHours.push(Math.max(0, (Date.now() - new Date(row.createdAt).getTime()) / 3600000));
    decisionsByStaff.set(reviewer, entry);
  }
  const editorialStaff = staffRows.filter((row: any) => ['Editor', 'Chief Editor'].includes(effectiveRole(row) ?? ''));
  const moderationStaff = staffRows.filter((row: any) => ['Moderator', 'Supermoderator'].includes(effectiveRole(row) ?? ''));
  const editorialWorkload = editorialStaff.map((row: any) => {
    const entry = decisionsByStaff.get(String(row.userId));
    return {
      userId: String(row.userId),
      name: nameFor(row.userId),
      role: effectiveRole(row) ?? '',
      openAssignments: pendingStories.filter(item => item.assignedTo === row.userId).length,
      reviewed: entry?.reviewed ?? 0,
      approved: entry?.approved ?? 0,
      rejected: entry?.rejected ?? 0,
      revisions: entry?.revisions ?? 0,
      averageTurnaroundHours: entry?.turnaroundHours.length ? Math.round((entry.turnaroundHours.reduce((n, v) => n + v, 0) / entry.turnaroundHours.length) * 10) / 10 : null,
    };
  });

  const openReports = reports.filter((row: any) => ['New', 'Under Investigation', 'Awaiting Review', 'Escalated'].includes(String(row.status ?? '')));
  const resolvedReports = reports.filter((row: any) => ['Resolved', 'Dismissed'].includes(String(row.status ?? '')));
  const myReports = openReports.filter((row: any) => row.assignedReviewerUserId === context.user.id);
  const assignedGuildIds = new Set(splitList(staffRows.filter((row: any) => row.userId === context.user.id).map((row: any) => row.assignedGuildIds ?? '').join(',')));
  const guildNames = new Map<string, string>();
  const guildModeratorRows: any[] = (await hasCapability('guildModerators')) ? await findAllRows(tableClient('guildModerators'), { filters: { moderatorActive: true }, limit: 1000 }).catch(() => [] as any[]) : [];
  const guilds: any[] = (await hasCapability('guilds')) ? await findAllRows(tableClient('guilds'), { limit: 500 }).catch(() => [] as any[]) : [];
  for (const guild of guilds) guildNames.set(String(guild.id), String(guild.guildName ?? 'Guild'));
  const myGuildIds = new Set(assignedGuildIds);
  for (const row of guildModeratorRows) if (String(row.moderatorUserId ?? '') === context.user.id) myGuildIds.add(String(row.moderatorGuildId ?? ''));
  const guildActivity = [...myGuildIds].map(guildId => ({
    guildId,
    name: guildNames.get(guildId) ?? 'Assigned guild',
    posts: guildPosts.filter((post: any) => post.guildId === guildId).length,
    hiddenPosts: guildPosts.filter((post: any) => post.guildId === guildId && post.postStatus === 'Hidden').length,
    replies: guildReplies.filter((reply: any) => reply.replyPostId && guildPosts.some((post: any) => post.id === reply.replyPostId && post.guildId === guildId)).length,
    guildReports: openReports.filter((report: any) => ['Guild', 'Guild Post', 'Guild Reply'].includes(String(report.targetType ?? '')) && (report.description ?? '').includes(guildId)).length,
  }));

  const moderationWorkload = moderationStaff.map((row: any) => {
    const resolved = resolvedReports.filter((report: any) => report.assignedReviewerUserId === row.userId);
    const responseTimes = resolved.filter((report: any) => report.createdAt && report.resolvedAt).map((report: any) => (new Date(report.resolvedAt).getTime() - new Date(report.createdAt).getTime()) / 3600000);
    return {
      userId: String(row.userId),
      name: nameFor(row.userId),
      role: effectiveRole(row) ?? '',
      openAssignments: openReports.filter((report: any) => report.assignedReviewerUserId === row.userId).length,
      resolved: resolved.length,
      escalations: cases.filter((row2: any) => row2.reviewedBy === row.userId && /escalat/i.test(String(row2.decisionNotes ?? ''))).length,
      averageResponseHours: responseTimes.length ? Math.round((responseTimes.reduce((n, v) => n + v, 0) / responseTimes.length) * 10) / 10 : null,
    };
  });

  const avgReviewTurnaround = (() => {
    const rows = decidedSubmissionCases.filter((row: any) => /^Approve|^Reject/i.test(String(row.decisionNotes ?? '')) && row.createdAt);
    if (!rows.length) return null;
    return Math.round((rows.reduce((sum: number, row: any) => sum + Math.max(0, (Date.now() - new Date(row.createdAt).getTime()) / 3600000), 0) / rows.length) * 10) / 10;
  })();

  const staffEngagement = tasksSynced
    ? await findAllRows(tableClient('staffTasks'), { limit: 2000 }).catch(() => [] as any[])
    : [];
  const taskRows = (staffEngagement as any[]).map(row => ({ status: String(row.staffTaskStatus ?? 'New'), assignedToUserId: String(row.assignedToUserId ?? ''), overdue: isTaskOverdue({ deadline: row.deadline, staffTaskStatus: row.staffTaskStatus }) }));

  return {
    dashboard,
    actor: { userId: context.user.id, roles: actor.roles, displayRole: primaryActorRole(actor.roles), department: actor.department, assignedGuildIds: [...myGuildIds], permissions: actor.permissions, isLeadership: actor.isLeadership },
    permissions: actor.permissions,
    generatedAt: new Date().toISOString(),
    overview: permitted('platform.overview') ? {
      publishedStories: stories.filter((story: any) => story.storyStatus === 'Published').length,
      publishedChapters: chapters.filter((chapter: any) => chapter.publicationStatus === 'Published').length,
      pendingSubmissions: openSubmissionCases.length,
      scheduledChapters: chapters.filter((chapter: any) => chapter.publicationStatus === 'Scheduled').length,
      totalAccounts: directory.length,
      openReports: openReports.length,
      activeRestrictions: enforcement.filter((row: any) => row.status === 'Active').length,
      pendingAppeals: appeals.filter((row: any) => ['Submitted', 'Under Review', 'Awaiting Information'].includes(String(row.status ?? ''))).length,
      publishedAnnouncements: await zite.platformAnnouncements.findAll({ filters: { status: 'Published' }, limit: 200 }).then(result => result.records.length).catch(() => 0),
      activeGb: guildPosts.filter((post: any) => post.postStatus === 'Published').length,
    } : null,
    editorial: permitted('editorial.view_submissions') ? {
      pendingStories,
      myAssignments,
      pendingCount: pendingStories.length,
      decisionCounts: {
        approved: decidedSubmissionCases.filter((row: any) => /^Approve/i.test(String(row.decisionNotes ?? ''))).length,
        rejected: decidedSubmissionCases.filter((row: any) => /^Reject/i.test(String(row.decisionNotes ?? ''))).length,
        revisionsRequested: cases.filter((row: any) => /^Revision/i.test(String(row.decisionNotes ?? ''))).length,
      },
      averageTurnaroundHours: avgReviewTurnaround,
      editorialWorkload,
      canFinalize: permitted('editorial.finalize_approval') || actor.isLeadership,
      canRecommend: permitted('editorial.recommend_approval'),
      canRequestRevisions: permitted('editorial.request_revisions'),
      canAssignEditors: permitted('editorial.assign_editors') || actor.isLeadership,
      explanation: 'Counts are read live from Moderation and Audit records. Turnaround is the age of decided submission cases at read time (creation time is the only reliable timestamp stored on these records), not a claim of exact decision duration.',
    } : null,
    moderation: permitted('moderation.view_reports') ? {
      openReports: openReports.map((report: any) => ({
        id: String(report.id), reference: String(report.reportReference ?? report.id), reporter: nameFor(report.reporterUserId), reported: nameFor(report.reportedUserId),
        targetType: String(report.targetType ?? 'Other'), targetId: String(report.targetId ?? ''), category: String(report.category ?? ''), description: String(report.description ?? ''),
        status: String(report.status ?? 'New'), assignedTo: String(report.assignedReviewerUserId ?? ''), createdAt: report.createdAt ?? '',
      })),
      myReports: myReports.map((report: any) => String(report.id)),
      resolvedCount: resolvedReports.length,
      escalations: openReports.filter((report: any) => report.status === 'Escalated').length,
      repeatReporters: countRepeats(reports, 'reportedUserId'),
      guildActivity,
      moderationWorkload,
      canReviewPosts: permitted('moderation.review_posts'),
      canWarn: permitted('moderation.warnings'),
      canSuspendLimited: permitted('moderation.suspend_limited'),
      canEscalate: permitted('moderation.escalate'),
      canAssignTasks: permitted('moderation.assign_tasks') || actor.isLeadership,
      canModerateGuilds: permitted('moderation.moderate_guilds'),
      enforcement: {
        warnings: enforcement.filter((row: any) => row.enforcementType === 'Warning').length,
        suspensions: enforcement.filter((row: any) => row.enforcementType === 'Suspension').length,
        active: enforcement.filter((row: any) => row.status === 'Active').length,
      },
    } : null,
    tasks: {
      synced: tasksSynced,
      message: tasksSynced ? '' : NOT_SYNCED_MESSAGE,
      total: taskRows.length,
      mine: taskRows.filter(task => task.assignedToUserId === context.user.id).length,
      overdue: taskRows.filter(task => task.overdue).length,
      byStatus: Object.fromEntries(STAFF_TASK_STATUSES.map(status => [status, taskRows.filter(task => task.status === status).length])),
    },
    staff: permitted('platform.manage_staff') || ['chief-editor', 'supermoderator'].includes(dashboard) ? {
      editorialTeam: editorialWorkload,
      moderationTeam: moderationWorkload,
    } : null,
    notifications: notifications.slice(0, 12).map((item: any) => ({ id: item.id, title: item.notificationTitle ?? '', message: item.notificationMessage ?? '', read: Boolean(item.read), createdAt: item.createdAt ?? '', type: item.notificationType ?? 'System' })),
  };
});

function recommendationOf(notes: string): string {
  if (/^Revision/i.test(notes)) return 'Revision requested';
  const recommend = /Recommend(?:ed)? approval(?: by ([^·|,]+))?/i.exec(notes);
  if (recommend) return 'Recommended for approval';
  return '';
}

function countRepeats(rows: any[], field: string): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[field] ?? '');
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, count]) => count > 1).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count).slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Staff audit log                                                    */
/* ------------------------------------------------------------------ */

export const listStaffAuditLog = signedInFn({
  method: 'GET',
  description: 'Lists staff authority, permission and task audit entries for supervision',
}).validator(z.object({ limit: z.number().int().min(5).max(200).default(60) })).handler(async ({ data, context }) => {
  // The staff audit log names actors, targets and reasons; it is restricted to
  // platform.manage_staff and protected leadership (never platform.overview).
  const actor = await requireStaffPermission(context.user.id, 'platform.manage_staff');
  if (!canManageStaffDirectory({ roles: actor.roles, permissions: actor.permissions })) throw new ZiteError('FORBIDDEN', 'Only the Owner, Co-owner or an authorized staff manager may review the staff audit log.');
  const rows = await findAllRows(zite.moderationAndAudit, { sort: [{ field: 'createdAt', direction: 'desc' }], limit: 2000 }).catch(() => [] as any[]);
  const directory = await staffUserDirectory();
  const byId = new Map(directory.map(user => [user.id, user]));
  const staffRows = await findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]);
  const staffTest = (userId: string) => staffRows.some((row: any) => String(row.userId ?? '') === userId);
  const entries = rows
    .filter((row: any) => String(row.targetType ?? '').startsWith('Staff Authority') || row.caseType === 'Security' || (row.reviewedBy && staffTest(String(row.reviewedBy)) && ['Platform Role', 'Platform Ownership', 'Account Enforcement', 'Platform Invitation'].includes(String(row.targetType ?? ''))))
    .slice(0, data.limit)
    .map((row: any) => ({
      id: String(row.id),
      action: String(row.targetType ?? ''),
      targetUserId: String(row.targetId ?? ''),
      targetName: byId.get(String(row.targetId ?? ''))?.name ?? String(row.targetId ?? ''),
      actorUserId: String(row.reviewedBy ?? ''),
      actorName: byId.get(String(row.reviewedBy ?? ''))?.name ?? String(row.reviewedBy ?? ''),
      timestamp: row.createdAt ?? '',
      previousState: /Previous: ([^|]*)/.exec(String(row.reasonAndEvidence ?? ''))?.[1]?.trim() ?? '',
      newState: /New: ([^|]*)/.exec(String(row.reasonAndEvidence ?? ''))?.[1]?.trim() ?? '',
      reason: String(row.decisionNotes ?? '').replace(/^Reason: /, '').split(' · ')[0] ?? '',
      detail: String(row.reasonAndEvidence ?? ''),
    }));
  return { entries, generatedAt: new Date().toISOString() };
});

/* ------------------------------------------------------------------ */
/* Editorial decision (permission-gated, preserves approval flow)     */
/* ------------------------------------------------------------------ */

export const editorialRequestRevision = signedInFn({
  method: 'POST',
  description: 'Records structured editorial feedback requesting revisions without changing the approval workflow state',
}).validator(z.object({
  caseId: z.string().trim().min(1),
  feedback: z.string().trim().min(10).max(4000),
  checklist: z.array(z.string().max(160)).max(12).default([]),
})).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'editorial.request_revisions');
  const item = await zite.moderationAndAudit.findOne({ id: data.caseId });
  if (!item || item.caseStatus !== 'Open' || item.caseType !== 'Story Submission') throw new ZiteError('NOT_FOUND', 'Open submission case not found.');
  let story = item.targetType === 'Story' ? await zite.stories.findOne({ id: item.targetId ?? '' }) : undefined;
  if (!story && item.targetType === 'Chapter') {
    const chapter = await zite.chapters.findOne({ id: item.targetId ?? '' });
    story = chapter ? await zite.stories.findOne({ id: chapter.storyId ?? '' }) : undefined;
  }
  if (!story) throw new ZiteError('NOT_FOUND', 'Story not found.');
  const checklistText = data.checklist.length ? ' Checklist: ' + data.checklist.join('; ') : '';
  const note = `Revision requested by ${actor.roles[0] ?? 'staff'} (${context.user.id}): ${data.feedback}${checklistText}`;
  await zite.moderationAndAudit.update({ id: item.id, record: { decisionNotes: [String(item.decisionNotes ?? ''), note].filter(Boolean).join('\n').slice(-4000), reviewedBy: context.user.id } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Story', targetId: story.id, caseType: 'Story Submission', caseStatus: 'Closed', reasonAndEvidence: 'Editorial revision request (approval workflow state unchanged).', decisionNotes: note.slice(0, 4000), reviewedBy: context.user.id } });
  if (story.ownerUserId) {
    await zite.platformNotifications.create({ record: { notificationTitle: 'Revision requested for your submission', notificationMessage: `Your submission “${story.storyTitle ?? 'your story'}” needs revisions. Editor feedback: ${data.feedback}${checklistText}`, recipientUserId: story.ownerUserId, notificationType: 'Submission', targetUrl: APP_URL() + '/', read: false } }).catch(() => null);
  }
  await writeStaffAudit(context.user.id, { action: 'Requested editorial revision', targetUserId: story.ownerUserId ?? story.id, newState: 'Revision requested (case remains Open)', reason: data.feedback.slice(0, 400) });
  return { recorded: true, workflowUnchanged: true };
});

export const editorialRecommendApproval = signedInFn({
  method: 'POST',
  description: 'Records an editor recommendation for approval for leadership without finalizing publication',
}).validator(z.object({ caseId: z.string().trim().min(1), notes: z.string().trim().min(5).max(2000) })).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'editorial.recommend_approval');
  const item = await zite.moderationAndAudit.findOne({ id: data.caseId });
  if (!item || item.caseStatus !== 'Open' || item.caseType !== 'Story Submission') throw new ZiteError('NOT_FOUND', 'Open submission case not found.');
  let story = item.targetType === 'Story' ? await zite.stories.findOne({ id: item.targetId ?? '' }) : undefined;
  if (!story && item.targetType === 'Chapter') {
    const chapter = await zite.chapters.findOne({ id: item.targetId ?? '' });
    story = chapter ? await zite.stories.findOne({ id: chapter.storyId ?? '' }) : undefined;
  }
  if (!story) throw new ZiteError('NOT_FOUND', 'Story not found.');
  const note = `Recommended approval by ${actor.roles[0] ?? 'staff'} (${context.user.id}): ${data.notes}`;
  await zite.moderationAndAudit.update({ id: item.id, record: { decisionNotes: [String(item.decisionNotes ?? ''), note].filter(Boolean).join('\n').slice(-4000) } });
  await zite.moderationAndAudit.create({ record: { targetType: 'Story', targetId: story.id, caseType: 'Story Submission', caseStatus: 'Closed', reasonAndEvidence: 'Editorial recommendation for approval (not a final decision).', decisionNotes: note.slice(0, 4000), reviewedBy: context.user.id } });
  const leaders = await leadershipUserIds();
  const finalizers = (await findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]))
    .filter((row: any) => ['Owner', 'Co-owner', 'Admin', 'Chief Editor'].includes(effectiveRole(row) ?? ''))
    .map((row: any) => String(row.userId ?? ''));
  await notifyStaff([...leaders, ...finalizers], 'Submission recommended for approval', `${story.storyTitle ?? 'A story'} was recommended for approval by ${context.user.email ?? context.user.id}. Notes: ${data.notes}`, APP_URL() + '/admin');
  await writeStaffAudit(context.user.id, { action: 'Recommended submission approval', targetUserId: story.ownerUserId ?? story.id, newState: 'Recommended (awaiting final approval)', reason: data.notes.slice(0, 400) });
  return { recorded: true, finalised: false };
});

/* ------------------------------------------------------------------ */
/* Staff notifications & private staff updates                        */
/* ------------------------------------------------------------------ */

export const listStaffDirectory = signedInFn({
  method: 'GET',
  description: 'Lists appointed staff (user id, display name, working role) for task assignment and escalation — never email addresses',
}).handler(async ({ context }) => {
  // Usable by active staff who assign tasks or escalate cases. The response is
  // deliberately privacy-reduced: no email addresses are returned here. Email
  // addresses stay restricted to Owner, Co-owner and explicitly authorized
  // staff managers through listStaffMembers (Staff Management).
  await requireStaffPermission(context.user.id, ['staff.tasks', 'platform.overview', 'editorial.view_submissions', 'moderation.view_reports']);
  const rows = await findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]);
  const directory = staffUserDirectory();
  const [users, roleRows] = await Promise.all([directory, Promise.resolve(rows)]);
  const byId = new Map(users.map(user => [user.id, user]));
  const grouped = new Map<string, any[]>();
  for (const row of roleRows as any[]) {
    const role = effectiveRole(row);
    if (!role || ['Author', 'Reader'].includes(role)) continue;
    grouped.set(String(row.userId ?? ''), [...(grouped.get(String(row.userId ?? '')) ?? []), row]);
  }
  const entries = [...grouped.entries()].map(([userId, rowsForUser]) => buildStaffDirectoryEntry({
    userId,
    name: byId.get(userId)?.name ?? '',
    primaryRole: effectiveRole(rowsForUser[0] ?? {}) ?? '',
    roles: effectiveRoles(rowsForUser),
  })).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  return entries
    .map(entry => ({
      ...entry,
      department: String(grouped.get(entry.userId)?.[0]?.department ?? ''),
      status: resolveStaffStatus(grouped.get(entry.userId)?.[0] ?? {}),
    }))
    .sort((a, b) => a.primaryRole.localeCompare(b.primaryRole) || a.name.localeCompare(b.name));
});

export const getPlatformConfiguration = signedInFn({
  method: 'GET',
  description: 'Reads platform configuration settings for the configuration page',
}).handler(async ({ context }) => {
  await requireStaffPermission(context.user.id, ['platform.settings', 'platform.overview']);
  const synced = await hasCapability('platformSettings');
  if (!synced) return { synced: false, settings: [] as any[], message: NOT_SYNCED_MESSAGE };
  const rows = await findAllRows(tableClient('platformSettings'), { limit: 500 }).catch(() => [] as any[]);
  return {
    synced: true,
    settings: (rows as any[]).map(row => ({ id: String(row.id), key: String(row.settingKey ?? ''), value: String(row.settingValue ?? ''), category: String(row.settingCategory ?? 'General'), label: String(row.settingLabel ?? ''), description: String(row.settingDescription ?? ''), updatedBy: String(row.updatedByUserId ?? ''), updatedAt: row.updatedAt ?? '' })),
    message: '',
  };
});

export const savePlatformSetting = signedInFn({
  method: 'POST',
  description: 'Saves one platform configuration value for the configuration page',
}).validator(z.object({
  key: z.string().trim().min(2).max(120),
  value: z.string().max(4000),
  category: z.enum(['General', 'Reading', 'Genre Catalogue', 'Homepage', 'Recommendation Sections', 'Appearance', 'Notifications', 'Security']),
  label: z.string().trim().max(160).default(''),
  description: z.string().max(600).default(''),
})).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, 'platform.settings');
  if (!(await hasCapability('platformSettings'))) throw new ZiteError('CONFLICT', NOT_SYNCED_MESSAGE);
  const existing = await tableClient('platformSettings').findOne({ filters: { settingKey: data.key } }).catch(() => undefined);
  const optional = { updatedByUserId: context.user.id, updatedAt: new Date().toISOString(), settingLabel: data.label, settingDescription: data.description };
  if (existing) {
    await updateWithOptionalFields(tableClient('platformSettings'), existing.id, { settingValue: data.value, settingCategory: data.category }, optional);
  } else {
    await createWithOptionalFields(tableClient('platformSettings'), { settingKey: data.key, settingValue: data.value, settingCategory: data.category }, optional);
  }
  const action = existing ? 'Updated platform setting' : 'Created platform setting';
  await writeStaffAudit(context.user.id, { action, targetUserId: context.user.id, previousState: existing ? String(existing.settingValue ?? '') : 'Not set', newState: `${data.key} = ${data.value}`, reason: data.description || 'Platform configuration change' });
  void actor;
  return { saved: true };
});

export const getStaffNotificationList = signedInFn({
  method: 'GET',
  description: 'Returns recent staff-relevant notifications for the signed-in staff member',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const rows = await findAllRows(zite.platformNotifications, { filters: { recipientUserId: context.user.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 60 }).catch(() => [] as any[]);
  return (rows as any[]).map(row => ({ id: String(row.id), title: String(row.notificationTitle ?? ''), message: String(row.notificationMessage ?? ''), type: String(row.notificationType ?? 'System'), read: Boolean(row.read), targetUrl: String(row.targetUrl ?? ''), createdAt: row.createdAt ?? '' }));
});

export const staffPermissionCatalog = signedInFn({
  method: 'GET',
  description: 'Returns the permission catalogue and role permission matrix for authenticated, active staff',
}).handler(async ({ context }) => {
  // Authenticated + active staff only: roles come from effectiveRoles, so
  // pending (invited, not yet accepted), suspended and retired appointments are
  // rejected, as are ordinary readers/authors or accounts with no staff row.
  await requireNotRestricted(context.user.id);
  const staff = await staffContextFor(context.user.id);
  if (!isActiveStaff(staff.roles)) {
    throw new ZiteError('FORBIDDEN', 'The staff permission catalogue is available only to active staff.');
  }
  return {
    groups: PERMISSION_GROUPS,
    matrix: permissionMatrix(),
    roleDefaults: Object.fromEntries(Object.entries(ROLE_PERMISSIONS).filter(([role]) => role !== 'Admin')),
    allPermissions: ALL_PERMISSIONS,
    dashboardLabels: DASHBOARD_LABELS,
    dashboardPaths: DASHBOARD_PATHS,
  };
});

export const assignReport = signedInFn({
  method: 'POST',
  description: 'Assigns an open platform report to a delegated moderator or supervisor and records the assignment',
}).validator(z.object({ reportId: z.string().trim().min(1), reviewerUserId: z.string().trim().min(1) })).handler(async ({ data, context }) => {
  const actor = await requireStaffPermission(context.user.id, ['moderation.assign_tasks', 'platform.manage_staff']);
  const report = await zite.platformReports.findOne({ id: data.reportId });
  if (!report) throw new ZiteError('NOT_FOUND', 'Report not found.');
  if (['Resolved', 'Dismissed'].includes(String(report.status ?? ''))) throw new ZiteError('CONFLICT', 'Resolved or dismissed reports cannot be reassigned.');
  const targetRoles = effectiveRoles(await roleRowsFor(data.reviewerUserId));
  const eligible = targetRoles.some(role => ['Owner', 'Co-owner', 'Secondary Admin', 'Admin', 'Supermoderator', 'Moderator'].includes(role));
  if (!eligible) throw new ZiteError('BAD_REQUEST', 'Reports can only be assigned to moderation staff.');
  await zite.platformReports.update({ id: report.id, record: { assignedReviewerUserId: data.reviewerUserId, status: report.status === 'New' ? 'Under Investigation' : report.status } });
  await notifyStaff([data.reviewerUserId], 'A report was assigned to you', `${report.reportReference ?? 'A report'} (${report.category ?? 'report'}) is assigned to you for review.`, APP_URL() + '/');
  await writeStaffAudit(context.user.id, { action: 'Assigned moderation report', targetUserId: data.reviewerUserId, previousState: `Assigned to ${String(report.assignedReviewerUserId ?? 'nobody')}`, newState: `Assigned to ${data.reviewerUserId}`, reason: 'Report assignment from moderation supervision' });
  void actor;
  return { assigned: true };
});
