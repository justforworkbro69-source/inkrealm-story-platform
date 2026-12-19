/**
 * INKREALM Platform Core (server-only) — capabilities that must behave
 * correctly BOTH before and after the new schema tables are synced.
 *
 * Every new table/field added to `zite.schema.json` is forward-declared; remote
 * sync (`zitejs sync`) provisions it. Until a sync runs, reads of a new table
 * fail on the backend ("table not found"). The helpers here probe once per
 * process, cache the answer, and let every feature either use the real table or
 * return a precise, honest "not synced yet" state instead of throwing.
 */
import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { createTableClient } from 'zitejs/runtime';
import { effectiveRoles, resolveStaffStatus } from '@project/components/platform/permissions';

export type Capability = 'guilds' | 'guildMembers' | 'guildModerators' | 'guildPostReactions' | 'genreCatalogue' | 'inkDropsTransactions' | 'staffTasks' | 'platformSettings';

const TABLE_CLASS: Record<Capability, string> = {
  guilds: 'Guilds',
  guildMembers: 'GuildMembers',
  guildModerators: 'GuildModerators',
  guildPostReactions: 'GuildPostReactions',
  genreCatalogue: 'GenreCatalogue',
  inkDropsTransactions: 'InkDropsTransactions',
  staffTasks: 'StaffTasks',
  platformSettings: 'PlatformSettings',
};

const clients: Partial<Record<Capability, any>> = {};
const capabilityState: Partial<Record<Capability, boolean>> = {};

export function tableClient(capability: Capability): any {
  if (!clients[capability]) clients[capability] = createTableClient<any, any>(TABLE_CLASS[capability]);
  return clients[capability];
}

/** True when the remote database has the table (i.e. a schema sync ran). Cached per process. */
export async function hasCapability(capability: Capability): Promise<boolean> {
  if (capabilityState[capability] !== undefined) return capabilityState[capability]!;
  try {
    await tableClient(capability).findAll({ limit: 1 });
    capabilityState[capability] = true;
  } catch {
    capabilityState[capability] = false;
  }
  return capabilityState[capability]!;
}

/** Clears cached capability probes (used by tests). */
export function resetCapabilityCache() {
  for (const k of Object.keys(capabilityState)) delete (capabilityState as any)[k];
}

export const NOT_SYNCED_MESSAGE =
  'This feature needs the INKREALM schema update to be applied to the live database (run zitejs sync with a database token). No data was changed.';

export class NotSyncedError extends Error {
  code = 'SCHEMA_SYNC_REQUIRED';
  constructor(public capability: Capability) {
    super(NOT_SYNCED_MESSAGE);
    this.name = 'NotSyncedError';
  }
}

/** Returns the client for a capability, or throws a typed, user-readable error. */
export async function requireCapability(capability: Capability): Promise<boolean> {
  if (!(await hasCapability(capability))) throw new NotSyncedError(capability);
  return true;
}

/**
 * Reads a forward-declared column that may not exist remotely yet. On a record
 * from an existing table, extra fields simply read as `undefined` until the
 * remote schema has them — writes of an unknown column are rejected by the
 * backend, so writes go through `writeWithOptionalFields`.
 */
export function optionalField<T = unknown>(record: any, field: string): T | undefined {
  return record ? (record[field] as T | undefined) : undefined;
}

/** Writes only fields that exist on the remote table; retries without optional extras on rejection. */
export async function createWithOptionalFields(table: any, base: Record<string, unknown>, optional: Record<string, unknown> = {}) {
  const known: Record<string, unknown> = {};
  const extras: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(optional)) {
    if (v === undefined) continue;
    extras[k] = v;
  }
  try {
    return await table.create({ record: { ...base, ...extras } });
  } catch (error) {
    if (!Object.keys(extras).length) throw error;
    return await table.create({ record: base });
  }
}

export async function updateWithOptionalFields(table: any, id: string, base: Record<string, unknown>, optional: Record<string, unknown>) {
  const extras: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(optional)) {
    if (v === undefined) continue;
    extras[k] = v;
  }
  try {
    return await table.update({ id, record: { ...base, ...extras } });
  } catch (error) {
    if (!Object.keys(extras).length) throw error;
    return await table.update({ id, record: base });
  }
}

/** Fetches every row of a table (paged). */
export async function findAllRows<T = any>(table: any, options: Record<string, unknown> = {}): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;
  for (;;) {
    const page = await table.findAll({ ...options, limit: 2000, offset });
    rows.push(...((page.records ?? []) as T[]));
    if (!page.hasMore || (page.records ?? []).length < 2000) return rows;
    offset += 2000;
  }
}

/** Zite auth users live on app 9rjvb9rssf; both apps share the identity directory. */
export const PRIMARY_APP_ID = '9rjvb9rssf';

export async function findAuthUser(userId: string): Promise<any | undefined> {
  if (!userId) return undefined;
  try {
    const found = await zite.auth.findAllUsers({ appIds: [PRIMARY_APP_ID], filters: { id: userId }, limit: 1 });
    return found.records[0];
  } catch {
    return undefined;
  }
}

export async function listAuthUsers(limit = 2000): Promise<any[]> {
  // Pages through the account directory with offset pagination and a seen-id
  // guard (a driver that silently ignores `offset` stops the loop instead of
  // repeating rows) so callers are not silently truncated at one page.
  const pageSize = Math.max(1, Math.min(2000, limit));
  const seen = new Set<string>();
  const users: any[] = [];
  for (let page = 0; page < 25; page++) {
    let batch: any[];
    try {
      const found = await zite.auth.findAllUsers({ appIds: [PRIMARY_APP_ID], limit: pageSize, ...(page > 0 ? { offset: page * pageSize } : {}) });
      batch = (found.records ?? []) as any[];
    } catch {
      if (page === 0) return [];
      break;
    }
    let added = 0;
    for (const user of batch) {
      const id = String(user?.id ?? '');
      if (id && !seen.has(id)) { seen.add(id); users.push(user); added += 1; }
    }
    if (batch.length < pageSize || added === 0) break;
  }
  return users;
}

/**
 * Active roles for an account. Role rows stored under an existing select
 * option with a delegated `staffDesignation`/`[staff:…]` note resolve to their
 * exact staff role, and suspended staff rows contribute no authority.
 */
export async function listActiveRoles(userId: string): Promise<string[]> {
  try {
    const rows = await zite.platformRoles.findAll({ filters: { userId, active: true }, limit: 50 });
    return effectiveRoles(rows.records as any[]);
  } catch {
    return [];
  }
}

/** Active roles WITHOUT staff suspension filtering, for staff-management views. */
export async function listActiveRoleRows(userId: string): Promise<any[]> {
  try {
    const rows = await zite.platformRoles.findAll({ filters: { userId, active: true }, limit: 50 });
    return rows.records as any[];
  } catch {
    return [];
  }
}

export { resolveStaffStatus };

export async function isStaff(userId: string): Promise<boolean> {
  const roles = await listActiveRoles(userId);
  return roles.some(r => ['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor'].includes(r));
}

export async function isPrivilegedStaff(userId: string): Promise<boolean> {
  const roles = await listActiveRoles(userId);
  return roles.some(r => ['Owner', 'Co-owner', 'Admin'].includes(r));
}

/** Reads a JSON blob column defensively. */
export function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw && typeof raw === 'object') return raw as T;
  const text = String(raw ?? '').trim();
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export type PlatformRoleName = 'Owner' | 'Co-owner' | 'Secondary Admin' | 'Chief Editor' | 'Supermoderator' | 'Admin' | 'Moderator' | 'Editor' | 'Author' | 'Reader';

/** Server-side role gate. Returns the highest role held; throws FORBIDDEN otherwise. */
export async function requirePlatformRole(userId: string, allowed: string[]): Promise<string> {
  const roles = await listActiveRoles(userId);
  const familyAllowed: Record<string, string[]> = {
    Admin: ['Admin', 'Secondary Admin'],
    Editor: ['Editor', 'Chief Editor'],
    Moderator: ['Moderator', 'Supermoderator'],
  };
  const satisfied = roles.some(role => allowed.includes(role) || (familyAllowed[role] ?? []).some(member => allowed.includes(member)) || Object.entries(familyAllowed).some(([base, family]) => family.includes(role) && allowed.includes(base)));
  if (!satisfied) {
    throw new ZiteError('FORBIDDEN', 'You do not have permission to perform this action.');
  }
  if (roles.includes('Owner')) return 'Owner';
  if (roles.includes('Co-owner')) return 'Co-owner';
  if (roles.includes('Secondary Admin')) return 'Admin';
  if (roles.includes('Admin')) return 'Admin';
  if (roles.includes('Chief Editor')) return 'Chief Editor';
  if (roles.includes('Supermoderator')) return 'Supermoderator';
  if (roles.includes('Moderator')) return 'Moderator';
  if (roles.includes('Editor')) return 'Editor';
  return roles[0] ?? 'Reader';
}

/** Blocks restricted accounts (Owner/Co-owner are never restricted). */
export async function requireNotRestricted(userId: string): Promise<void> {
  const roles = await listActiveRoles(userId);
  if (roles.some(r => r === 'Owner' || r === 'Co-owner')) return;
  const rows = await zite.accountEnforcement.findAll({ filters: { targetUserId: userId, status: 'Active' }, limit: 100 }).catch(() => ({ records: [] as any[] }));
  const now = Date.now();
  const active = rows.records.find((r: any) =>
    ['Suspension', 'Temporary Ban', 'Permanent Ban'].includes(r.enforcementType ?? '') &&
    (r.enforcementType === 'Permanent Ban' || !r.expiresAt || new Date(r.expiresAt).getTime() > now));
  if (active) {
    throw new ZiteError('FORBIDDEN', 'Your INKREALM account is under an active ' + (active.enforcementType ?? 'restriction') + '. Use the account restriction notice to submit an appeal.');
  }
}

/** Shapes a public display name from an account, never leaking the email address. */
export function publicAccountName(name: unknown, fallback: string): string {
  const candidate = String(name ?? '').trim();
  return candidate && !candidate.includes('@') ? candidate : fallback;
}

export const APP_URL = () => String((typeof process !== 'undefined' && process.env?.ZITE_APP_URL) || '').replace(/\/$/, '');
