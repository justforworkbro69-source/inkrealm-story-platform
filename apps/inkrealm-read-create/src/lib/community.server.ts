/**
 * Inkwells / Guild Hall Community — shared server helpers.
 * Both the reader-facing Inkwells and the staff Guild Hall Community use these,
 * so they always read and write the same records.
 */
import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { APP_URL, findAllRows, listActiveRoles, parseJson, publicAccountName } from './platform-core.server';
import { isValidMemberId } from '@project/components/platform/member-id';
import { isPlatformGuildSupervisor, type GuildPermissionActor } from '@project/components/platform/guilds';

export const nowIso = () => new Date().toISOString();
export const membershipKey = (guildId: string, userId: string) => `${guildId}:${userId}`;
export const inkwellUrl = (guildId: string) => `${APP_URL()}/?inkwell=${encodeURIComponent(guildId)}`;

export type GuildRow = NonNullable<Awaited<ReturnType<typeof zite.guilds.findOne>>>;

/** Card/detail shape — every image comes from THIS guild's own record. */
export function guildShape(g: GuildRow) {
  return {
    id: g.id,
    name: g.guildName ?? 'Untitled Inkwell',
    slug: g.guildSlug ?? '',
    category: g.guildCategory || 'General',
    description: g.guildDescription ?? '',
    rules: g.guildRules ?? '',
    banner: g.guildBanner?.[0]?.url ?? '',
    bannerFocalX: clampPct(g.bannerFocalX),
    bannerFocalY: clampPct(g.bannerFocalY),
    emblem: g.guildEmblem?.[0]?.url ?? '',
    status: g.guildStatus || 'Active',
    official: Boolean(g.guildOfficial),
    featured: Boolean(g.guildFeatured),
    creatorUserId: g.creatorUserId ?? '',
    memberCount: Number(g.memberCount ?? 0),
    postCount: Number(g.postCount ?? 0),
    introQuestions: parseQuestions(g.introQuestions),
    createdAt: g.createdAt ?? null,
    lastActivityAt: g.lastActivityAt ?? g.createdAt ?? null,
  };
}
export type GuildCard = ReturnType<typeof guildShape>;

function clampPct(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 50;
}
function parseQuestions(raw: unknown): string[] {
  const list = parseJson<unknown>(raw, []);
  return Array.isArray(list) ? list.map(String).filter(Boolean).slice(0, 5) : [];
}

export async function loadGuild(guildId: string): Promise<GuildRow> {
  const guild = await zite.guilds.findOne({ id: guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That Inkwell does not exist.');
  return guild;
}

/** Permission actor scoped to one guild (3 small reads, not whole tables). */
export async function guildActor(userId: string, guildId: string) {
  const [roles, membership, modRow] = await Promise.all([
    listActiveRoles(userId),
    zite.guildMembers.findOne({ filters: { membershipKey: membershipKey(guildId, userId) } }).catch(() => undefined),
    zite.guildModerators.findOne({ filters: { moderatorGuildId: guildId, moderatorUserId: userId, moderatorActive: true } }).catch(() => undefined),
  ]);
  const actor: GuildPermissionActor = {
    userId,
    roles,
    guildMemberships: membership ? [{ guildId, role: membership.memberRole || 'Member', status: membership.memberStatus || 'Active' }] : [],
    moderatorGuildIds: modRow ? [guildId] : [],
  };
  return { actor, membership, supervisor: isPlatformGuildSupervisor(roles) };
}

export type DirectoryEntry = { name: string; memberId: string | null; image: string };

/** Public names/avatars for a specific set of users only. Never exposes emails. */
export async function directoryFor(userIds: string[]): Promise<Map<string, DirectoryEntry>> {
  const ids = [...new Set(userIds.filter(id => id && !id.startsWith('inkrealm')))].slice(0, 200);
  const out = new Map<string, DirectoryEntry>();
  if (!ids.length) return out;
  const users = (await zite.auth.findAllUsers({ filters: { id: { in: ids } } as any, limit: ids.length }).catch(() => ({ records: [] as any[] }))).records as any[];
  const emails = users.map(u => String(u.email ?? '')).filter(Boolean);
  const profiles = emails.length
    ? (await zite.readerProfiles.findAll({ filters: { accountEmail: { in: emails } }, fields: ['displayName', 'accountEmail', 'profilePicture'], limit: emails.length }).catch(() => ({ records: [] as any[] }))).records
    : [];
  const byEmail = new Map(profiles.map((p: any) => [String(p.accountEmail ?? '').toLowerCase(), p]));
  for (const u of users) {
    const p: any = byEmail.get(String(u.email ?? '').toLowerCase());
    out.set(String(u.id), {
      name: String(p?.displayName ?? '').trim() || publicAccountName(u.name, 'INKREALM Member'),
      memberId: isValidMemberId(p?.memberId) ? p.memberId : null,
      image: p?.profilePicture?.[0]?.url ?? u.image ?? '',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Image assets (banners + emblems) — verified server-side
// ---------------------------------------------------------------------------
const UPLOAD_HOSTS = new Set(['uploads.zite.com', 'eu-uploads.zite.com']);
const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
export const MAX_BANNER_BYTES = 5 * 1024 * 1024;
export const MAX_EMBLEM_BYTES = 2 * 1024 * 1024;

/**
 * Accepts only files uploaded through INKREALM storage, then checks the stored
 * file's real type and size. Throws BAD_REQUEST before anything is written, so a
 * rejected upload never touches the community's current image.
 */
export async function verifyImageAsset(rawUrl: string, kind: 'banner' | 'emblem', guildId: string) {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new ZiteError('BAD_REQUEST', `That ${kind} image link is not valid. Please upload the image again.`); }
  if (url.protocol !== 'https:' || !UPLOAD_HOSTS.has(url.hostname)) {
    throw new ZiteError('BAD_REQUEST', `Upload the ${kind} image from your device — links to other websites are not accepted.`);
  }
  const ext = url.pathname.split('.').pop()?.toLowerCase() ?? '';
  if (url.pathname.includes('.') && !IMAGE_EXTENSIONS.has(ext)) {
    throw new ZiteError('BAD_REQUEST', `The ${kind} must be a PNG, JPG or WebP image.`);
  }
  let type = '';
  let size = 0;
  try {
    const res = await fetch(url.toString(), { method: 'HEAD' });
    if (!res.ok) throw new Error(`HEAD ${res.status}`);
    type = String(res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    size = Number(res.headers.get('content-length') ?? 0);
  } catch (error) {
    console.error('Image verification failed', kind, error);
    throw new ZiteError('BAD_REQUEST', `We couldn't verify the uploaded ${kind}. Please upload it again.`);
  }
  if (!IMAGE_TYPES[type]) throw new ZiteError('BAD_REQUEST', `The ${kind} must be a PNG, JPG or WebP image.`);
  const max = kind === 'banner' ? MAX_BANNER_BYTES : MAX_EMBLEM_BYTES;
  if (size > max) throw new ZiteError('BAD_REQUEST', `The ${kind} is too large. The limit is ${Math.round(max / 1024 / 1024)} MB.`);
  // Filename carries the guild id so every stored asset is traceable to its own community.
  return [{ url: url.toString(), filename: `inkwell-${guildId || 'new'}-${kind}.${IMAGE_TYPES[type]}` }];
}

// ---------------------------------------------------------------------------
// Counts, notifications, audit
// ---------------------------------------------------------------------------
export async function refreshGuildCounts(guildId: string) {
  try {
    const [members, posts] = await Promise.all([
      findAllRows<any>(zite.guildMembers, { filters: { memberGuildId: guildId, memberStatus: 'Active' }, fields: ['id'] }),
      findAllRows<any>(zite.guildHallPosts, { filters: { guildId, postStatus: 'Published' }, fields: ['id'] }),
    ]);
    await zite.guilds.update({ id: guildId, record: { memberCount: members.length, postCount: posts.length, lastActivityAt: nowIso() } as any });
  } catch (error) {
    console.error('Inkwell count refresh failed', guildId, error);
  }
}

function wantsNotifications(member: { memberPreferences?: string } | undefined) {
  return parseJson<{ notifications?: boolean }>(member?.memberPreferences, {}).notifications !== false;
}

/** Notifies one member about activity in a guild, honouring their Inkwell notification preference. */
export async function notifyMember(guildId: string, recipientUserId: string, title: string, message: string) {
  if (!recipientUserId || recipientUserId.startsWith('inkrealm')) return;
  const member = await zite.guildMembers.findOne({ filters: { membershipKey: membershipKey(guildId, recipientUserId) }, fields: ['memberPreferences', 'memberStatus'] }).catch(() => undefined);
  if (member && !wantsNotifications(member)) return;
  await zite.platformNotifications.create({ record: { notificationTitle: title, notificationMessage: message, recipientUserId, notificationType: 'Community', targetUrl: inkwellUrl(guildId), read: false } })
    .catch(error => console.error('Community notification failed', error));
}

/** Fans an announcement/event out to every active member who has notifications on. */
export async function notifyGuildMembers(guildId: string, excludeUserId: string, title: string, message: string) {
  try {
    const members = await findAllRows<any>(zite.guildMembers, { filters: { memberGuildId: guildId, memberStatus: 'Active' }, fields: ['memberUserId', 'memberPreferences'] });
    const recipients = members.filter(m => m.memberUserId && m.memberUserId !== excludeUserId && wantsNotifications(m)).map(m => String(m.memberUserId));
    for (let i = 0; i < recipients.length; i += 100) {
      await zite.platformNotifications.bulkCreate({
        records: recipients.slice(i, i + 100).map(recipientUserId => ({ notificationTitle: title, notificationMessage: message, recipientUserId, notificationType: 'Community', targetUrl: inkwellUrl(guildId), read: false })),
      });
    }
  } catch (error) {
    console.error('Community fan-out notification failed', guildId, error);
  }
}

export async function auditGuild(targetId: string, reason: string, notes: string, actorId: string) {
  await zite.moderationAndAudit.create({ record: { targetType: 'Guild', targetId, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: reason, decisionNotes: notes, reviewedBy: actorId } as any })
    .catch(error => console.error('Community audit write failed', error));
}
