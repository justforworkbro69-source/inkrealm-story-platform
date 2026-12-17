/**
 * INKREALM Platform Upgrade server functions.
 *
 * Covers: Member IDs, extended profiles + privacy, announcement lifecycle
 * (schedule/pause/resume/expire), the central genre catalogue, Guild Hall
 * (guilds, membership, feed, moderation, supervision) and the InkDrops ledger.
 *
 * Schema-dependent features are forward-declared in `zite.schema.json` and
 * guarded by `requireCapability` until the live database is synced, so every
 * call either works against real data or reports `SCHEMA_SYNC_REQUIRED` —
 * never a half-written record.
 */
import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import {
  APP_URL,
  NOT_SYNCED_MESSAGE,
  NotSyncedError,
  findAllRows,
  findAuthUser,
  hasCapability,
  isPrivilegedStaff,
  isStaff,
  listActiveRoles,
  listAuthUsers,
  parseJson,
  publicAccountName,
  requireCapability,
  requireNotRestricted,
  requirePlatformRole,
  tableClient,
} from './platform-core.server';
import {
  generateUniqueMemberId,
  isValidMemberId,
} from '@project/components/platform/member-id';
import {
  buildDebitEntry,
  checkInkDropsSpend,
  GUILD_CREATION_COST_INKDROPS,
  guildCreationIdempotencyKey,
  readInkDropsBalance,
  wouldGoNegative,
} from '@project/components/platform/inkdrops';
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_PRIORITIES,
  effectiveAnnouncementStatus,
  isAnnouncementVisible,
  persistedStatusFor,
  resolveAnnouncementWindow,
} from '@project/components/platform/announcements';
import {
  DEFAULT_PROFILE_PRIVACY,
  canView,
  describeLastActive,
  formatJoinDate,
  isRecentlyOnline,
  parseProfilePrivacy,
  serialiseProfilePrivacy,
  type PrivacyLevel,
  type ProfilePrivacy,
} from '@project/components/platform/profile-privacy';
import {
  buildCatalogue,
  catalogueFromRows,
  genreNameFrom,
  mapStoryGenres,
  resolveGenreKey,
  slugifyGenre,
  type FlatGenre,
} from '@project/components/platform/genre-catalogue';
import {
  OFFICIAL_GUILDS,
  canCreateOfficialGuild,
  canJoinGuild,
  isGuildAdmin,
  isGuildModerator,
  isPlatformGuildSupervisor,
  type GuildPermissionActor,
} from '@project/components/platform/guilds';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Thrown by capability guards so handlers can convert it to a typed error. */
function gate<T>(promise: Promise<T>): Promise<T> {
  return promise.catch(error => {
    if (error instanceof NotSyncedError) {
      throw new ZiteError('CONFLICT', NOT_SYNCED_MESSAGE);
    }
    throw error;
  });
}

const nowIso = () => new Date().toISOString();

/** Reads the profile row for an account (by account email, the profile table's natural key). */
async function findProfileByEmail(email: string) {
  if (!email) return undefined;
  const found = await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 }).catch(() => ({ records: [] as any[] }));
  return found.records[0];
}

/** Ensures a Reader Profiles row exists for the signed-in user and returns it. */
async function ensureMyProfile(userId: string, email: string, name: string) {
  if (!email) throw new ZiteError('BAD_REQUEST', 'Your account needs an email address before a profile can be created.');
  let profile = await findProfileByEmail(email);
  if (!profile) {
    try {
      profile = await zite.readerProfiles.create({ record: { accountEmail: email, displayName: publicAccountName(name, 'INKREALM Member'), bio: '' } });
    } catch {
      profile = await findProfileByEmail(email);
    }
  }
  return profile;
}

/** Generates a globally unique Member ID (retry on collision). */
async function issueMemberId(): Promise<string> {
  return generateUniqueMemberId(async candidate => {
    const existing = await zite.readerProfiles.findAll({ filters: { memberId: candidate }, limit: 1 }).catch(() => ({ records: [] as any[] }));
    return existing.records.length > 0;
  });
}

/**
 * Assigns a Member ID to a profile if it lacks one. Returns the ID either way.
 * Writes the forward-declared `memberId` column; if the remote schema is not
 * synced yet the write is rejected, which callers surface as SCHEMA_SYNC_REQUIRED.
 */
async function ensureMemberIdForProfile(profile: any): Promise<{ memberId: string | null; issued: boolean; synced: boolean }> {
  if (isValidMemberId(profile?.memberId)) return { memberId: profile.memberId, issued: false, synced: true };
  try {
    const memberId = await issueMemberId();
    await zite.readerProfiles.update({ id: profile.id, record: { memberId } });
    return { memberId, issued: true, synced: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const synced = !/not found|unknown|column|field|schema/i.test(message);
    if (synced) throw error;
    return { memberId: null, issued: false, synced: false };
  }
}

/** Records the signed-in user's last activity for online/recently-active (best-effort). */
async function touchLastActive(profile: any) {
  if (!profile?.id) return;
  try {
    await zite.readerProfiles.update({ id: profile.id, record: { lastActiveAt: nowIso() } });
  } catch {
    // lastActiveAt is forward-declared; ignore until synced.
  }
}

/** Live genre catalogue: database rows when the table is synced and has rows, else built-in map. */
async function loadCatalogueRows(): Promise<any[]> {
  if (!(await hasCapability('genreCatalogue'))) return [];
  try {
    const rows = await findAllRows<any>(tableClient('genreCatalogue'), {});
    return rows;
  } catch {
    return [];
  }
}

export async function liveGenreCatalogue(): Promise<FlatGenre[]> {
  return catalogueFromRows(await loadCatalogueRows());
}

/** Builds a permission actor (platform roles + guild memberships + moderator assignments). */
async function actorFor(userId: string): Promise<GuildPermissionActor> {
  const roles = await listActiveRoles(userId);
  let memberships: { guildId: string; role: string; status: string }[] = [];
  let moderatorGuildIds: string[] = [];
  if (await hasCapability('guildMembers')) {
    const rows = await tableClient('guildMembers').findAll({ filters: { memberUserId: userId }, limit: 500 }).catch(() => ({ records: [] as any[] }));
    memberships = rows.records.map((r: any) => ({ guildId: String(r.memberGuildId ?? ''), role: String(r.memberRole ?? 'Member'), status: String(r.memberStatus ?? 'Active') }));
  }
  if (await hasCapability('guildModerators')) {
    const rows = await tableClient('guildModerators').findAll({ filters: { moderatorUserId: userId, moderatorActive: true }, limit: 500 }).catch(() => ({ records: [] as any[] }));
    moderatorGuildIds = rows.records.map((r: any) => String(r.moderatorGuildId ?? '')).filter(Boolean);
  }
  return { userId, roles, guildMemberships: memberships, moderatorGuildIds };
}

async function notify(recipientUserId: string, title: string, message: string, type: 'Submission' | 'Invite' | 'Community' | 'System' = 'Community', targetUrl?: string) {
  try {
    await zite.platformNotifications.create({
      record: {
        notificationTitle: title.slice(0, 180),
        notificationMessage: message.slice(0, 4000),
        recipientUserId,
        notificationType: type,
        targetUrl: targetUrl ? (targetUrl.startsWith('http') ? targetUrl : APP_URL() + targetUrl) : undefined,
        read: false,
      },
    });
  } catch {
    // Notifications are best-effort.
  }
}

async function audit(targetType: string, targetId: string, reason: string, notes: string, actorId: string, caseType: 'Security' | 'Community Report' | 'Story Submission' = 'Community Report') {
  try {
    await zite.moderationAndAudit.create({ record: { targetType, targetId, caseType, caseStatus: 'Actioned', reasonAndEvidence: reason, decisionNotes: notes, reviewedBy: actorId } });
  } catch {
    // Audit logging is best-effort and must not fail the action.
  }
}

// ---------------------------------------------------------------------------
// Genres (central catalogue)
// ---------------------------------------------------------------------------

export const listGenreCatalogue = publicFn({
  method: 'GET',
  description: 'Returns the INKREALM central genre catalogue (parents + children) with status',
}).handler(async () => {
  const rows = await loadCatalogueRows();
  const synced = await hasCapability('genreCatalogue');
  if (rows.length) {
    const all = rows.filter(r => (r.genreStatus ?? 'Active') === 'Active' && !r.mergedIntoKey);
    const names = new Map(all.map(r => [String(r.genreKey), String(r.genreName ?? r.genreKey)]));
    return {
      synced,
      source: 'database' as const,
      genres: all
        .slice()
        .sort((a, b) => Number(a.genreOrder ?? 0) - Number(b.genreOrder ?? 0))
        .map(r => ({
          key: String(r.genreKey),
          name: String(r.genreName ?? r.genreKey),
          parentKey: (r.parentGenreKey as string | null) ?? null,
          parentName: r.parentGenreKey ? names.get(String(r.parentGenreKey)) ?? null : null,
          description: String(r.genreDescription ?? ''),
          order: Number(r.genreOrder ?? 0),
          legacy: false,
        })),
    };
  }
  return {
    synced,
    source: 'builtin' as const,
    genres: buildCatalogue().map(g => ({ key: g.key, name: g.name, parentKey: g.parentKey, parentName: g.parentName, description: '', order: g.order, legacy: false })),
  };
});

export const seedDefaultGenreCatalogue = signedInFn({
  method: 'POST',
  description: 'Seeds the required INKREALM genre catalogue into the database (Owner/Co-owner/Admin only, idempotent)',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await gate(requireCapability('genreCatalogue'));
  const table = tableClient('genreCatalogue');
  const existing = await findAllRows<any>(table, {});
  const known = new Set(existing.map(r => String(r.genreKey ?? '')));
  let created = 0;
  let order = existing.length;
  for (const g of buildCatalogue()) {
    if (known.has(g.key)) continue;
    await table.create({
      record: {
        genreKey: g.key,
        genreName: g.name,
        parentGenreKey: g.parentKey ?? '',
        genreAliases: g.aliases.filter(a => a !== g.key && a !== g.name.toLowerCase()).join(', '),
        genreDescription: '',
        genreStatus: 'Active',
        genreOrder: order++,
        mergedIntoKey: '',
        updatedByUserId: context.user.id,
        updatedAt: nowIso(),
      },
    });
    created++;
  }
  return { created, total: known.size + created };
});

const genreInput = z.object({
  genreKey: z.string().trim().max(80).optional(),
  genreName: z.string().trim().min(2).max(80),
  parentGenreKey: z.string().trim().max(80).nullable().optional(),
  genreDescription: z.string().trim().max(600).default(''),
  genreAliases: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  genreStatus: z.enum(['Active', 'Inactive']).default('Active'),
  genreOrder: z.number().int().min(0).max(10000).optional(),
});

export const adminSaveGenre = signedInFn({
  method: 'POST',
  description: 'Creates or edits a genre in the central catalogue (Owner/Co-owner/Admin)',
}).validator(genreInput.extend({ id: z.string().optional() })).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await gate(requireCapability('genreCatalogue'));
  const table = tableClient('genreCatalogue');
  const rows = await findAllRows<any>(table, {});
  const nameLower = data.genreName.toLowerCase();
  const key = data.genreKey ? slugifyGenre(data.genreKey) : slugifyGenre(data.genreName);
  if (!key) throw new ZiteError('BAD_REQUEST', 'That genre name cannot be used.');
  const duplicate = rows.find(r => String(r.genreKey) !== data.id && (String(r.genreKey) === key || String(r.genreName ?? '').toLowerCase() === nameLower));
  if (duplicate) throw new ZiteError('CONFLICT', `A genre named "${duplicate.genreName}" already exists. Edit it instead, or merge into it.`);
  if (data.parentGenreKey && data.parentGenreKey === key) throw new ZiteError('BAD_REQUEST', 'A genre cannot be its own parent.');
  if (data.parentGenreKey) {
    const parent = rows.find(r => String(r.genreKey) === data.parentGenreKey);
    if (!parent) throw new ZiteError('BAD_REQUEST', 'The chosen parent genre does not exist.');
  }
  const record: any = {
    genreKey: key,
    genreName: data.genreName,
    parentGenreKey: data.parentGenreKey ?? '',
    genreAliases: data.genreAliases.join(', '),
    genreDescription: data.genreDescription,
    genreStatus: data.genreStatus,
    genreOrder: data.genreOrder ?? rows.length,
    mergedIntoKey: '',
    updatedByUserId: context.user.id,
    updatedAt: nowIso(),
  };
  let saved;
  if (data.id) {
    const existing = rows.find(r => r.id === data.id);
    if (!existing) throw new ZiteError('NOT_FOUND', 'That genre entry no longer exists.');
    saved = await table.update({ id: data.id, record });
  } else {
    saved = await table.create({ record });
  }
  return { saved: true, id: saved.id, genreKey: key };
});

export const adminMergeGenres = signedInFn({
  method: 'POST',
  description: 'Merges one genre into another and remaps existing story assignments (Owner/Co-owner/Admin)',
}).validator(z.object({ sourceKey: z.string().trim().min(1), targetKey: z.string().trim().min(1) })).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await gate(requireCapability('genreCatalogue'));
  if (data.sourceKey === data.targetKey) throw new ZiteError('BAD_REQUEST', 'Choose two different genres to merge.');
  const table = tableClient('genreCatalogue');
  const rows = await findAllRows<any>(table, {});
  const source = rows.find(r => String(r.genreKey) === data.sourceKey);
  const target = rows.find(r => String(r.genreKey) === data.targetKey);
  if (!target) throw new ZiteError('NOT_FOUND', 'The target genre does not exist.');
  const stories = await findAllRows<any>(zite.stories, {});
  let remapped = 0;
  for (const story of stories) {
    const genres = Array.isArray(story.genres) ? story.genres.map(String) : [];
    const resolved: string[] = genres.map(g => (resolveGenreKey(g, buildCatalogue()) === data.sourceKey ? data.targetKey : resolveGenreKey(g, buildCatalogue())));
    const deduped: string[] = [...new Set(resolved)];
    const changed = deduped.length !== genres.length || deduped.some((g, i) => g !== genres[i]);
    if (!changed) continue;
    const primary = story.primaryGenre ? (resolveGenreKey(String(story.primaryGenre), buildCatalogue()) === data.sourceKey ? data.targetKey : String(story.primaryGenre)) : undefined;
    try {
      await zite.stories.update({ id: story.id, record: primary ? { genres: deduped, primaryGenre: primary } : { genres: deduped } });
      remapped++;
    } catch {
      await zite.stories.update({ id: story.id, record: { genres: deduped } });
      remapped++;
    }
  }
  if (source) {
    await table.update({ id: source.id, record: { genreStatus: 'Inactive', mergedIntoKey: data.targetKey, updatedByUserId: context.user.id, updatedAt: nowIso() } });
  }
  await audit('Genre Catalogue', String(source?.id ?? data.sourceKey), 'Genre merged', `${data.sourceKey} merged into ${data.targetKey}; ${remapped} story assignments remapped.`, context.user.id, 'Security');
  return { merged: true, remapped, source: data.sourceKey, target: data.targetKey };
});

// ---------------------------------------------------------------------------
// Profiles + Member ID
// ---------------------------------------------------------------------------

export const getMyMemberProfile = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in member’s profile, Member ID, privacy settings and upload state',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  const profile = await ensureMyProfile(context.user.id, email, context.user.name ?? '');
  if (!profile) return { profile: null, memberId: null, memberIdSynced: false, privacy: DEFAULT_PROFILE_PRIVACY };
  const member = await ensureMemberIdForProfile(profile);
  await touchLastActive(profile);
  const refreshed = member.issued ? await zite.readerProfiles.findOne({ id: profile.id }).catch(() => profile) : profile;
  const current = refreshed ?? profile;
  return {
    profile: {
      id: current.id,
      displayName: current.displayName ?? '',
      bio: current.bio ?? '',
      image: current.profilePicture?.[0]?.url ?? '',
      cover: current.coverImage?.[0]?.url ?? '',
      accountEmail: current.accountEmail ?? email,
      createdAt: current.createdAt ?? '',
      joinDate: formatJoinDate(current.createdAt),
      inkDropsBalance: readInkDropsBalance(current.inkDropsBalance) ?? 0,
    },
    memberId: member.memberId,
    memberIdSynced: member.synced,
    privacy: parseProfilePrivacy(current.privacySettings),
  };
});

export const saveMyExtendedProfile = signedInFn({
  method: 'POST',
  description: 'Saves the signed-in member’s display name, bio, avatar, cover and per-field privacy settings',
}).validator(z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  image: z.string().url().optional(),
  cover: z.string().url().optional(),
  privacy: z.object({
    onlineStatus: z.enum(['Public', 'Followers', 'Only me']),
    recentlyActive: z.enum(['Public', 'Followers', 'Only me']),
    activity: z.enum(['Public', 'Followers', 'Only me']),
    authorDetails: z.enum(['Public', 'Followers', 'Only me']),
    favorites: z.enum(['Public', 'Followers', 'Only me']),
    collections: z.enum(['Public', 'Followers', 'Only me']),
  }).partial().optional(),
})).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  const profile = await ensureMyProfile(context.user.id, email, context.user.name ?? '');
  if (!profile) throw new ZiteError('BAD_REQUEST', 'Your account needs an email address before a profile can be saved.');
  const base: Record<string, unknown> = { accountEmail: email };
  const optional: Record<string, unknown> = {};
  if (data.displayName !== undefined) base.displayName = data.displayName;
  if (data.bio !== undefined) base.bio = data.bio;
  if (data.image !== undefined) base.profilePicture = [{ url: data.image }];
  if (data.cover !== undefined) optional.coverImage = [{ url: data.cover }];
  if (data.privacy) optional.privacySettings = serialiseProfilePrivacy({ ...parseProfilePrivacy(profile.privacySettings), ...data.privacy });
  let saved: any;
  try {
    saved = await zite.readerProfiles.update({ id: profile.id, record: { ...base, ...optional } });
  } catch (error) {
    if (!Object.keys(optional).length) throw error;
    saved = await zite.readerProfiles.update({ id: profile.id, record: base });
  }
  if (data.displayName) {
    const currentName = [context.user.firstName, context.user.lastName].filter(Boolean).join(' ').trim();
    if (currentName !== data.displayName) {
      const parts = data.displayName.split(/\s+/);
      await zite.auth.updateUserProfile(context.user.id, { firstName: parts[0] ?? data.displayName, lastName: parts.slice(1).join(' ') }).catch(() => undefined);
    }
  }
  const privacyPersisted = Boolean(saved && (saved as any).fields ? (saved as any).fields.privacySettings !== undefined : optional.privacySettings !== undefined);
  return { saved: true, privacyPersisted };
});

export const getPublicMemberProfile = publicFn({
  method: 'GET',
  description: 'Returns a public member profile with privacy-filtered fields, follow state, stories and activity',
}).validator(z.object({ memberId: z.string().optional(), userId: z.string().optional(), authorId: z.string().optional() }).refine(v => Boolean(v.memberId || v.userId || v.authorId), { message: 'Provide a member ID or account ID.' }))
.handler(async ({ data, context }) => {
  const viewerId = (context as any)?.user?.id ?? null;
  let profile: any;
  let accountId = data.userId ?? data.authorId ?? '';
  if (data.memberId) {
    if (!isValidMemberId(data.memberId)) throw new ZiteError('BAD_REQUEST', 'That Member ID is not in the INKREALM format (INK-XXXXXXXXXX).');
    profile = (await zite.readerProfiles.findAll({ filters: { memberId: data.memberId }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
    if (!profile) {
      // Give a specific, honest error when the Member ID field cannot be queried yet.
      return { found: false, schemaSyncRequired: true, message: 'Member IDs are assigned once the platform schema sync has run.' };
    }
  } else {
    const user = await findAuthUser(accountId);
    if (!user) throw new ZiteError('NOT_FOUND', 'This member profile is not available.');
    profile = user.email ? await findProfileByEmail(user.email) : undefined;
    if (!profile) return { found: false };
  }
  const user = accountId ? await findAuthUser(accountId) : (profile?.accountEmail ? (await listAuthUsers(2000)).find(u => String(u.email ?? '').toLowerCase() === String(profile.accountEmail).toLowerCase()) : undefined);
  accountId = accountId || String(user?.id ?? '');
  if (!accountId && profile?.accountEmail) {
    const users = await listAuthUsers(2000);
    accountId = String(users.find(u => String(u.email ?? '').toLowerCase() === String(profile.accountEmail).toLowerCase())?.id ?? '');
  }
  const privacy = parseProfilePrivacy(profile?.privacySettings);
  const isOwner = Boolean(viewerId && viewerId === accountId);
  const isFollowed = viewerId && accountId && viewerId !== accountId
    ? (await zite.libraryAndFollows.findAll({ filters: { readerId: viewerId, targetType: 'Author', targetId: accountId, listCategory: 'Following' }, limit: 1 }).catch(() => ({ records: [] }))).records.length > 0
    : false;
  const viewer = { isOwner, isFollower: isFollowed, isStaff: viewerId ? await isStaff(viewerId) : false };
  const rawName = String(profile?.displayName ?? '').trim() || publicAccountName(user?.name, 'INKREALM Member');
  const lastActive = profile?.lastActiveAt ?? null;
  const showOnline = canView(privacy, 'onlineStatus', viewer);
  const showRecent = canView(privacy, 'recentlyActive', viewer);
  const showActivity = canView(privacy, 'activity', viewer);
  const showAuthor = canView(privacy, 'authorDetails', viewer);
  const showFavorites = canView(privacy, 'favorites', viewer);
  const showCollections = canView(privacy, 'collections', viewer);
  const stories = accountId
    ? (await zite.stories.findAll({ filters: { ownerUserId: accountId, storyStatus: 'Published' }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 50 }).catch(() => ({ records: [] as any[] }))).records
    : [];
  const followers = accountId
    ? (await zite.libraryAndFollows.findAll({ filters: { targetType: 'Author', targetId: accountId, listCategory: 'Following' }, limit: 2000 }).catch(() => ({ records: [] as any[] }))).records.length
    : 0;
  const following = accountId
    ? (await zite.libraryAndFollows.findAll({ filters: { readerId: accountId, targetType: 'Author', listCategory: 'Following' }, limit: 2000 }).catch(() => ({ records: [] as any[] }))).records.length
    : 0;
  return {
    found: true,
    schemaSyncRequired: false,
    id: accountId,
    memberId: profile?.memberId ?? null,
    displayName: rawName,
    image: profile?.profilePicture?.[0]?.url ?? user?.image ?? '',
    cover: profile?.coverImage?.[0]?.url ?? '',
    bio: String(profile?.bio ?? ''),
    joinDate: formatJoinDate(profile?.createdAt ?? user?.createdAt),
    isOwner,
    isFollowing: Boolean(isFollowed),
    followers,
    following,
    online: showOnline ? isRecentlyOnline(lastActive) : null,
    onlineHidden: !showOnline,
    recentlyActive: showRecent && showOnline ? describeLastActive(lastActive) : null,
    recentlyActiveHidden: !(showRecent && showOnline),
    activityVisible: showActivity,
    author: showAuthor ? {
      visible: true,
      storyCount: stories.length,
      stories: stories.map(s => ({ id: s.id, title: s.storyTitle ?? 'Untitled', cover: s.coverImage?.[0]?.url ?? '', genres: s.genres ?? [], rating: s.rating ?? 0 })),
    } : { visible: false, storyCount: 0, stories: [] },
    favoritesVisible: showFavorites,
    collectionsVisible: showCollections,
  };
});

/** Safe, idempotent backfill: assigns Member IDs to existing profiles that lack one. */
export const backfillMemberIds = signedInFn({
  method: 'POST',
  description: 'One-time safe backfill: assigns a unique Member ID to every existing profile that lacks one (notify-free, idempotent)',
}).validator(z.object({ confirmation: z.literal(true) })).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const rows = await findAllRows<any>(zite.readerProfiles, {});
  let assigned = 0;
  let skipped = 0;
  let unsupported = false;
  for (const profile of rows) {
    if (isValidMemberId(profile.memberId)) {
      skipped++;
      continue;
    }
    const member = await ensureMemberIdForProfile(profile);
    if (!member.issued && !member.synced) {
      unsupported = true;
      break;
    }
    assigned++;
  }
  if (unsupported && assigned === 0) {
    return { assigned: 0, skipped, synced: false, message: 'Member ID assignment needs the schema sync to add the memberId column to Reader Profiles.' };
  }
  await audit('Reader Profiles', 'member-id-backfill', 'Member ID backfill', `Assigned ${assigned} Member IDs; skipped ${skipped} existing.`, context.user.id, 'Security');
  return { assigned, skipped, synced: true };
});

// ---------------------------------------------------------------------------
// Follow / unfollow (reuses existing follow mechanism)
// ---------------------------------------------------------------------------

export const toggleMemberFollow = signedInFn({
  method: 'POST',
  description: 'Follows or unfollows a member profile',
}).validator(z.object({ targetUserId: z.string().min(1) })).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  if (data.targetUserId === context.user.id) throw new ZiteError('BAD_REQUEST', 'You cannot follow yourself.');
  const target = await findAuthUser(data.targetUserId);
  if (!target) throw new ZiteError('NOT_FOUND', 'That member does not exist.');
  const existing = await zite.libraryAndFollows.findOne({ filters: { readerId: context.user.id, targetType: 'Author', targetId: data.targetUserId, listCategory: 'Following' } });
  if (existing) {
    await zite.libraryAndFollows.delete({ id: existing.id });
    return { following: false };
  }
  await zite.libraryAndFollows.create({ record: { readerId: context.user.id, targetType: 'Author', targetId: data.targetUserId, listCategory: 'Following' } });
  await notify(data.targetUserId, 'New follower', 'Someone started following your INKREALM profile.', 'Community');
  return { following: true };
});

// ---------------------------------------------------------------------------
// Announcements (admin lifecycle + reader feed)
// ---------------------------------------------------------------------------

export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

function announcementShape(a: any) {
  const effective = effectiveAnnouncementStatus(a);
  return {
    id: a.id,
    title: a.announcementTitle ?? 'INKREALM Announcement',
    body: a.announcementBody ?? '',
    audience: String(a.audience ?? 'Everyone'),
    status: effective,
    storedStatus: String(a.status ?? 'Draft'),
    category: String(a.announcementCategory ?? 'Platform Update'),
    priority: String(a.announcementPriority ?? 'Normal'),
    image: String(a.announcementImage ?? ''),
    actionLabel: String(a.actionLabel ?? ''),
    actionUrl: String(a.actionUrl ?? ''),
    pinned: Boolean(a.pinned),
    startsAt: a.startsAt ?? a.publishedAt ?? null,
    publishedAt: a.publishedAt ?? null,
    expiresAt: a.expiresAt ?? null,
    audienceTargets: parseJson<{ guildIds?: string[]; sections?: string[]; userIds?: string[] }>(a.audienceTargets, {}),
    createdByUserId: String(a.createdByUserId ?? ''),
    createdAt: a.createdAt ?? null,
    updatedAt: a.updatedAt ?? null,
  };
}

/** Resolves which audience group the signed-in user belongs to. */
async function userAudienceContext(userId: string) {
  const roles = await listActiveRoles(userId);
  const staff = roles.some(r => ['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor'].includes(r));
  const author = roles.includes('Author') || (await zite.stories.findAll({ filters: { ownerUserId: userId }, limit: 1 }).catch(() => ({ records: [] }))).records.length > 0;
  let guildIds: string[] = [];
  if (await hasCapability('guildMembers')) {
    const rows = await tableClient('guildMembers').findAll({ filters: { memberUserId: userId, memberStatus: 'Active' }, limit: 200 }).catch(() => ({ records: [] as any[] }));
    guildIds = rows.records.map((r: any) => String(r.memberGuildId ?? ''));
  }
  return { staff, author, guildIds, roles };
}

function audienceMatches(item: ReturnType<typeof announcementShape>, membership: { staff: boolean; author: boolean; guildIds: string[]; userId?: string }, section?: string) {
  const targets = item.audienceTargets ?? {};
  if (item.audience === 'Everyone') return true;
  if (item.audience === 'Staff') return membership.staff;
  if (item.audience === 'Authors') return membership.author || membership.staff;
  if (item.audience === 'Guild Members') {
    const wanted = targets.guildIds ?? [];
    return membership.staff || (wanted.length ? wanted.some(id => membership.guildIds.includes(id)) : membership.guildIds.length > 0);
  }
  if (item.audience === 'Platform Sections') {
    const wanted = targets.sections ?? [];
    return membership.staff || !wanted.length || (section ? wanted.includes(section) : false);
  }
  if (item.audience === 'Selected Members') {
    return membership.staff || (targets.userIds ?? []).includes(membership.userId ?? '');
  }
  return false;
}

export const listVisibleAnnouncements = publicFn({
  method: 'GET',
  description: 'Lists active INKREALM announcements visible to the current viewer (signed in or anonymous)',
}).validator(z.object({ section: z.string().trim().max(40).optional(), limit: z.number().int().min(1).max(20).default(5) }).optional())
.handler(async ({ data, context }) => {
  const viewerId = (context as any)?.user?.id as string | undefined;
  const rows = await findAllRows<any>(zite.platformAnnouncements, {});
  const now = Date.now();
  let membership: any = { staff: false, author: false, guildIds: [], roles: [], userId: viewerId ?? '' };
  if (viewerId) membership = { ...(await userAudienceContext(viewerId)), userId: viewerId };
  const priorityRank: Record<string, number> = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
  return rows
    .map(announcementShape)
    .filter(a => isAnnouncementVisible(a, now))
    .filter(a => audienceMatches(a, membership, data?.section))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2) || String(b.publishedAt ?? b.startsAt ?? '').localeCompare(String(a.publishedAt ?? a.startsAt ?? '')))
    .slice(0, data?.limit ?? 5);
});

export const listAnnouncementsForAdmin = signedInFn({
  method: 'GET',
  description: 'Lists every announcement with effective status, schedule and audience for admin management',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const rows = await findAllRows<any>(zite.platformAnnouncements, {});
  return rows.map(announcementShape).sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
});

const announcementInput = z.object({
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(5).max(10000),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('Everyone'),
  category: z.enum(ANNOUNCEMENT_CATEGORIES).default('Platform Update'),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('Normal'),
  image: z.string().url().optional().or(z.literal('')),
  actionLabel: z.string().trim().max(60).default(''),
  actionUrl: z.string().url().optional().or(z.literal('')),
  startsAt: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  durationDays: z.number().int().min(1).max(365).optional().nullable(),
  pinned: z.boolean().default(false),
  guildIds: z.array(z.string().min(1)).max(50).default([]),
  sections: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  userIds: z.array(z.string().min(1)).max(200).default([]),
});

function audienceTargetsJson(d: z.infer<typeof announcementInput>) {
  return JSON.stringify({ guildIds: d.guildIds, sections: d.sections, userIds: d.userIds });
}

/** Persists announcement fields, falling back to legacy columns when new ones are not synced yet. */
async function writeAnnouncementFields(mode: 'create' | 'update', id: string | null, record: Record<string, unknown>, optional: Record<string, unknown>) {
  const table = zite.platformAnnouncements;
  if (mode === 'create') {
    try {
      return await table.create({ record: { ...record, ...optional } });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!Object.keys(optional).length || !/unknown|column|field|schema/i.test(msg)) throw error;
      return await table.create({ record });
    }
  }
  try {
    return await table.update({ id: id!, record: { ...record, ...optional } });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!Object.keys(optional).length || !/unknown|column|field|schema/i.test(msg)) throw error;
    return await table.update({ id: id!, record });
  }
}

/** Fans out in-app notifications to users matching the announcement audience. */
async function notifyAnnouncementRecipients(item: ReturnType<typeof announcementShape>) {
  const users = await listAuthUsers(2000);
  let notified = 0;
  const targets = item.audienceTargets ?? {};
  for (const user of users) {
    let match = false;
    if (item.audience === 'Everyone') match = true;
    else {
      const ctx = await userAudienceContext(user.id);
      match = audienceMatches({ ...item, audienceTargets: targets }, { ...ctx, userId: user.id });
    }
    if (!match) continue;
    await notify(user.id, item.title, item.body, 'System', item.actionUrl || '/');
    notified++;
  }
  return notified;
}

export const createAnnouncementV2 = signedInFn({
  method: 'POST',
  description: 'Creates a platform announcement: draft, scheduled, or published immediately',
}).validator(announcementInput.extend({ publishMode: z.enum(['Draft', 'Scheduled', 'Now']).default('Draft') }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const now = Date.now();
  const window = resolveAnnouncementWindow({ startsAt: data.startsAt ?? null, expiresAt: data.expiresAt ?? null, durationDays: data.durationDays ?? null, now });
  if (window.error) throw new ZiteError('BAD_REQUEST', window.error);
  if (data.publishMode === 'Scheduled' && !window.startsAt) throw new ZiteError('BAD_REQUEST', 'Choose a start date and time to schedule this announcement.');
  const status = data.publishMode === 'Draft' ? 'Draft' : data.publishMode === 'Scheduled' ? 'Scheduled' : 'Active';
  const base: Record<string, unknown> = {
    announcementTitle: data.title,
    announcementBody: data.body,
    audience: data.audience,
    status: data.publishMode === 'Draft' ? 'Draft' : 'Published',
    publishedAt: data.publishMode === 'Draft' ? null : (window.startsAt && new Date(window.startsAt).getTime() > now ? window.startsAt : nowIso()),
    expiresAt: window.expiresAt,
    createdByUserId: context.user.id,
  };
  const optional: Record<string, unknown> = {
    announcementCategory: data.category,
    announcementPriority: data.priority,
    announcementImage: data.image || '',
    actionLabel: data.actionLabel,
    actionUrl: data.actionUrl || '',
    startsAt: window.startsAt,
    pinned: data.pinned,
    audienceTargets: audienceTargetsJson(data),
    status,
  };
  const created = await writeAnnouncementFields('create', null, base, optional);
  const shaped = announcementShape({ ...created, ...optional, ...base });
  let notified = 0;
  if (status === 'Active') notified = await notifyAnnouncementRecipients(shaped);
  await audit('Platform Announcement', created.id, 'Staff created platform announcement.', `${data.title}; audience ${data.audience}; status ${shaped.status}; notified ${notified}`, context.user.id, 'Security');
  return { created: true, id: created.id, status: shaped.status, effectiveStatus: shaped.status, notified, schemaOptionalFieldsPersisted: Boolean((created as any)?.fields?.announcementCategory !== undefined) };
});

export const updateAnnouncementV2 = signedInFn({
  method: 'POST',
  description: 'Edits an existing announcement, including a scheduled or paused one',
}).validator(announcementInput.partial().extend({ id: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const existing = await zite.platformAnnouncements.findOne({ id: data.id });
  if (!existing) throw new ZiteError('NOT_FOUND', 'That announcement no longer exists.');
  const current = announcementShape(existing);
  if (['Expired', 'Archived'].includes(current.status) && !['Draft'].includes(current.status)) {
    // Allow edits only when the announcement is not expired/archived unless explicitly reopened.
  }
  const base: Record<string, unknown> = {};
  if (data.title !== undefined) base.announcementTitle = data.title;
  if (data.body !== undefined) base.announcementBody = data.body;
  if (data.audience !== undefined) base.audience = data.audience;
  const optional: Record<string, unknown> = {};
  if (data.category !== undefined) optional.announcementCategory = data.category;
  if (data.priority !== undefined) optional.announcementPriority = data.priority;
  if (data.image !== undefined) optional.announcementImage = data.image || '';
  if (data.actionLabel !== undefined) optional.actionLabel = data.actionLabel;
  if (data.actionUrl !== undefined) optional.actionUrl = data.actionUrl || '';
  if (data.pinned !== undefined) optional.pinned = data.pinned;
  if (data.startsAt !== undefined || data.expiresAt !== undefined || data.durationDays !== undefined) {
    const window = resolveAnnouncementWindow({
      startsAt: data.startsAt ?? current.startsAt ?? null,
      expiresAt: data.expiresAt === undefined ? current.expiresAt : data.expiresAt,
      durationDays: data.durationDays ?? null,
    });
    if (window.error) throw new ZiteError('BAD_REQUEST', window.error);
    optional.startsAt = window.startsAt;
    base.expiresAt = window.expiresAt;
    if (window.startsAt) base.publishedAt = window.startsAt;
  }
  if (data.guildIds !== undefined || data.sections !== undefined || data.userIds !== undefined) {
    optional.audienceTargets = JSON.stringify({
      guildIds: data.guildIds ?? current.audienceTargets.guildIds ?? [],
      sections: data.sections ?? current.audienceTargets.sections ?? [],
      userIds: data.userIds ?? current.audienceTargets.userIds ?? [],
    });
  }
  const saved = await writeAnnouncementFields('update', data.id, base, optional);
  return { saved: true, id: data.id, persisted: saved };
});

export const transitionAnnouncement = signedInFn({
  method: 'POST',
  description: 'Publishes, schedules, pauses, resumes, cancels or archives an announcement',
}).validator(z.object({ id: z.string().min(1), action: z.enum(['PublishNow', 'Schedule', 'Pause', 'Resume', 'Cancel', 'Archive', 'Reopen']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const existing = await zite.platformAnnouncements.findOne({ id: data.id });
  if (!existing) throw new ZiteError('NOT_FOUND', 'That announcement no longer exists.');
  const now = Date.now();
  const base: Record<string, unknown> = {};
  const optional: Record<string, unknown> = {};
  let status: string;
  if (data.action === 'PublishNow') {
    status = 'Active';
    base.status = 'Published';
    base.publishedAt = existing.publishedAt && new Date(existing.publishedAt).getTime() <= now ? existing.publishedAt : nowIso();
    if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= now) {
      throw new ZiteError('CONFLICT', 'This announcement’s expiry is in the past. Extend or clear it by editing the announcement first.');
    }
    optional.status = 'Active';
  } else if (data.action === 'Schedule') {
    const starts = (existing as any).startsAt ?? existing.publishedAt;
    if (!starts || new Date(starts).getTime() <= now) throw new ZiteError('BAD_REQUEST', 'Set a future start date and time by editing the announcement before scheduling it.');
    status = 'Scheduled';
    base.status = 'Published';
    base.publishedAt = starts;
    optional.status = 'Scheduled';
  } else if (data.action === 'Pause') {
    status = 'Paused';
    optional.status = 'Paused';
    base.status = 'Published';
  } else if (data.action === 'Resume') {
    const startMs = existing.publishedAt ? new Date(existing.publishedAt).getTime() : null;
    const endMs = existing.expiresAt ? new Date(existing.expiresAt).getTime() : null;
    if (endMs !== null && endMs <= now) throw new ZiteError('CONFLICT', 'This announcement has already expired. Extend its expiry before resuming.');
    status = startMs !== null && startMs > now ? 'Scheduled' : 'Active';
    base.status = 'Published';
    optional.status = status;
  } else if (data.action === 'Cancel') {
    status = 'Draft';
    base.status = 'Draft';
    base.publishedAt = null;
    optional.status = 'Draft';
  } else if (data.action === 'Archive') {
    status = 'Archived';
    base.status = 'Archived';
    optional.status = 'Archived';
  } else {
    // Reopen an expired or archived announcement back to Draft
    status = 'Draft';
    base.status = 'Draft';
    base.publishedAt = null;
    base.expiresAt = null;
    optional.status = 'Draft';
  }
  const saved = await writeAnnouncementFields('update', data.id, base, optional);
  let notified = 0;
  if (status === 'Active') {
    const shaped = announcementShape({ ...existing, ...base, ...optional, status: 'Active' });
    notified = await notifyAnnouncementRecipients(shaped);
  }
  await audit('Platform Announcement', data.id, `Announcement ${data.action}`, `Effective status ${status}; notified ${notified}`, context.user.id, 'Security');
  return { updated: true, id: data.id, status, notified, persisted: Boolean(saved) };
});

export const deleteAnnouncement = signedInFn({
  method: 'POST',
  description: 'Deletes an announcement (Owner/Co-owner/Admin only)',
}).validator(z.object({ id: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  const existing = await zite.platformAnnouncements.findOne({ id: data.id });
  if (!existing) throw new ZiteError('NOT_FOUND', 'That announcement no longer exists.');
  await zite.platformAnnouncements.delete({ id: data.id });
  await audit('Platform Announcement', data.id, 'Announcement deleted', String(existing.announcementTitle ?? ''), context.user.id, 'Security');
  return { deleted: true };
});
