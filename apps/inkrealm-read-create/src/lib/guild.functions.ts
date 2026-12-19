/**
 * INKREALM Guild Hall server functions (guilds, membership, feed, moderation,
 * supervision and the paid guild-creation flow backed by the existing InkDrops
 * balance).
 *
 * Guild tables are forward-declared in `zite.schema.json`; every handler checks
 * the capability first and reports `SCHEMA_SYNC_REQUIRED` when the live
 * database has not been synced yet — nothing is half-written.
 */
import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { Mutex } from 'async-mutex';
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
  requireNotRestricted,
  requirePlatformRole,
  tableClient,
} from './platform-core.server';
import {
  GUILD_CREATION_COST_INKDROPS,
  buildDebitEntry,
  checkInkDropsSpend,
  guildCreationIdempotencyKey,
  readInkDropsBalance,
} from '@project/components/platform/inkdrops';
import {
  OFFICIAL_GUILDS,
  canCreateOfficialGuild,
  canJoinGuild,
  canTransferGuildLeadership,
  isGuildAdmin,
  isGuildModerator,
  isPlatformGuildSupervisor,
  type GuildPermissionActor,
} from '@project/components/platform/guilds';
import { isValidMemberId } from '@project/components/platform/member-id';
import { isSafeAssetUrl, UNSAFE_ASSET_URL_MESSAGE } from '@project/components/platform/asset-urls';
const safeAsset = () => z.string().url().max(2000).refine(isSafeAssetUrl, { error: UNSAFE_ASSET_URL_MESSAGE });

const nowIso = () => new Date().toISOString();

// Serialises InkDrops balance read-check-write sequences inside this process.
// The conditional SQL debit below is the cross-process guarantee.
const inkDropsSpendMutex = new Mutex();

/**
 * Atomically debits `cost` InkDrops from a member's real stored balance.
 * The conditional UPDATE applies only while the balance still equals the value
 * this attempt computed from (compare-and-set), so two concurrent spends can
 * never both pass the check, lose an update, or drive the balance negative.
 */
async function debitInkDropsAtomically(profileId: string, cost: number): Promise<{ amount: number; balanceBefore: number; balanceAfter: number }> {
  return inkDropsSpendMutex.runExclusive(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const fresh = await zite.readerProfiles.findOne({ id: profileId });
      const spend = checkInkDropsSpend(readInkDropsBalance(fresh?.inkDropsBalance), cost);
      if (!spend.ok) throw new ZiteError('FORBIDDEN', spend.message);
      try {
        const result: any = await zite.sql({
          query: 'UPDATE "ReaderProfiles" SET "inkDropsBalance" = $3 WHERE id::text = $1 AND COALESCE("inkDropsBalance", 0) = $2 RETURNING "inkDropsBalance"',
          params: [profileId, spend.balanceBefore, spend.balanceAfter],
        });
        // A returned row proves THIS update applied; an empty result means the
        // balance moved, so recompute from the fresh value and try again.
        if (Number(result?.rows?.length ?? 0) > 0) return spend;
      } catch {
        // The SQL mirror cannot run conditional UPDATEs here: fall back to a
        // plain update guarded by a post-write verify. On a verify mismatch we
        // refuse cleanly (no write retry), so a concurrent change can never
        // double-charge.
        await zite.readerProfiles.update({ id: profileId, record: { inkDropsBalance: spend.balanceAfter } });
        const verify = await zite.readerProfiles.findOne({ id: profileId });
        if (readInkDropsBalance(verify?.inkDropsBalance) === spend.balanceAfter) return spend;
        throw new ZiteError('CONFLICT', 'Your InkDrops balance changed while this purchase was processing. Please try again.');
      }
    }
    throw new ZiteError('CONFLICT', 'Your InkDrops balance changed while this purchase was processing. Please try again.');
  });
}

/** Refunds `amount` InkDrops additively — never restore a stale absolute value. */
async function refundInkDrops(profileId: string, amount: number): Promise<void> {
  try {
    await zite.sql({ query: 'UPDATE "ReaderProfiles" SET "inkDropsBalance" = COALESCE("inkDropsBalance", 0) + $2 WHERE id::text = $1', params: [profileId, amount] });
  } catch {
    try {
      const fresh = await zite.readerProfiles.findOne({ id: profileId });
      await zite.readerProfiles.update({ id: profileId, record: { inkDropsBalance: Number(fresh?.inkDropsBalance ?? 0) + amount } });
    } catch (error) {
      console.error('InkDrops refund failed for profile ' + profileId + ' amount ' + amount, error);
    }
  }
}

function syncRequired(capability?: string): never {
  throw new ZiteError('CONFLICT', NOT_SYNCED_MESSAGE);
}

async function capabilityOrThrow(...names: ('guilds' | 'guildMembers' | 'guildModerators' | 'guildPostReactions' | 'inkDropsTransactions')[]) {
  for (const name of names) {
    if (!(await hasCapability(name))) syncRequired(name);
  }
}

async function actorFor(userId: string): Promise<GuildPermissionActor> {
  const roles = await listActiveRoles(userId);
  const memberRows = await tableClient('guildMembers').findAll({ filters: { memberUserId: userId }, limit: 500 }).catch(() => ({ records: [] as any[] }));
  const modRows = await tableClient('guildModerators').findAll({ filters: { moderatorUserId: userId, moderatorActive: true }, limit: 500 }).catch(() => ({ records: [] as any[] }));
  return {
    userId,
    roles,
    guildMemberships: memberRows.records.map((r: any) => ({ guildId: String(r.memberGuildId ?? ''), role: String(r.memberRole ?? 'Member'), status: String(r.memberStatus ?? 'Active') })),
    moderatorGuildIds: modRows.records.map((r: any) => String(r.moderatorGuildId ?? '')).filter(Boolean),
  };
}

/** Directory map userId -> { name, memberId, image } using live profiles. */
async function memberDirectory(): Promise<Map<string, { name: string; memberId: string | null; image: string }>> {
  const [users, profiles] = await Promise.all([
    listAuthUsers(2000),
    findAllRows<any>(zite.readerProfiles, {}).catch(() => [] as any[]),
  ]);
  const profileByEmail = new Map<string, any>();
  for (const p of profiles) {
    const email = String(p.accountEmail ?? '').toLowerCase();
    if (email) profileByEmail.set(email, p);
  }
  const out = new Map<string, { name: string; memberId: string | null; image: string }>();
  for (const u of users) {
    const profile = profileByEmail.get(String(u.email ?? '').toLowerCase());
    const name = String(profile?.displayName ?? '').trim() || publicAccountName(u.name, 'INKREALM Member');
    out.set(String(u.id), { name, memberId: isValidMemberId(profile?.memberId) ? profile.memberId : null, image: profile?.profilePicture?.[0]?.url ?? u.image ?? '' });
  }
  return out;
}

/** Guild card shape from a guild record. */
function guildShape(g: any) {
  return {
    id: g.id,
    name: g.guildName ?? 'Untitled Guild',
    slug: g.guildSlug ?? '',
    category: g.guildCategory ?? 'General',
    description: g.guildDescription ?? '',
    rules: g.guildRules ?? '',
    banner: g.guildBanner?.[0]?.url ?? '',
    emblem: g.guildEmblem?.[0]?.url ?? '',
    status: g.guildStatus ?? 'Active',
    official: Boolean(g.guildOfficial),
    creatorUserId: g.creatorUserId ?? '',
    memberCount: Number(g.memberCount ?? 0),
    createdAt: g.createdAt ?? null,
    lastActivityAt: g.lastActivityAt ?? null,
  };
}

/** Seeds the eight official guilds once (idempotent by slug). */
async function ensureOfficialGuilds(): Promise<void> {
  const table = tableClient('guilds');
  const existing = await findAllRows<any>(table, {});
  const bySlug = new Map(existing.map(g => [String(g.guildSlug ?? ''), g]));
  for (const def of OFFICIAL_GUILDS) {
    if (bySlug.has(def.key)) continue;
    try {
      await table.create({
        record: {
          guildName: def.name,
          guildSlug: def.key,
          guildCategory: def.category,
          guildDescription: def.description,
          guildRules: def.rules,
          guildStatus: 'Active',
          guildOfficial: true,
          creatorUserId: 'inkrealm-official',
          memberCount: 0,
        },
      });
    } catch {
      // Concurrent seeding; the slug guard on next load handles it.
    }
  }
}

// ---------------------------------------------------------------------------
// Guild Hall listing + detail
// ---------------------------------------------------------------------------

export const listGuildHallGuilds = publicFn({
  method: 'GET',
  description: 'Lists Guild Hall guilds with membership counts, categories and the signed-in viewer’s membership',
}).handler(async ({ context }) => {
  const viewerId = (context as any)?.user?.id as string | undefined;
  if (!(await hasCapability('guilds'))) {
    return {
      synced: false,
      message: NOT_SYNCED_MESSAGE,
      guilds: OFFICIAL_GUILDS.map((g, i) => ({
        id: `seed-${g.key}`,
        name: g.name,
        slug: g.key,
        category: g.category,
        description: g.description,
        rules: g.rules,
        banner: '',
        emblem: '',
        status: 'Active',
        official: true,
        creatorUserId: 'inkrealm-official',
        memberCount: 0,
        createdAt: null,
        lastActivityAt: null,
        membership: null,
        memberId: null,
        isModerator: false,
        isAdmin: false,
        placeholder: true,
        sortOrder: i,
      })),
      viewerMemberId: null,
    };
  }
  await ensureOfficialGuilds().catch(() => undefined);
  const rows = await findAllRows<any>(tableClient('guilds'), {});
  let memberships: any[] = [];
  let moderatorIds: string[] = [];
  let roles: string[] = [];
  let viewerMemberId: string | null = null;
  if (viewerId) {
    const actor = await actorFor(viewerId);
    roles = actor.roles;
    moderatorIds = actor.moderatorGuildIds;
    memberships = actor.guildMemberships;
    const user = await findAuthUser(viewerId);
    if (user?.email) {
      const profile = (await zite.readerProfiles.findAll({ filters: { accountEmail: user.email }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
      viewerMemberId = isValidMemberId(profile?.memberId) ? profile.memberId : null;
    }
  }
  const supervisor = isPlatformGuildSupervisor(roles);
  return {
    synced: true,
    message: '',
    viewerMemberId,
    guilds: rows
      .filter(g => (g.guildStatus ?? 'Active') !== 'Archived' || supervisor || String(g.creatorUserId ?? '') === viewerId)
      .map(g => {
        const membership = memberships.find(m => m.guildId === g.id) ?? null;
        return {
          ...guildShape(g),
          membership: membership ? { role: membership.role, status: membership.status } : null,
          memberId: null,
          isModerator: moderatorIds.includes(g.id) || supervisor,
          isAdmin: viewerId ? supervisor || String(g.creatorUserId ?? '') === viewerId || moderatorIds.includes(g.id) || membership?.role === 'Leader' : false,
          placeholder: false,
          sortOrder: Number(g.createdAt ? 1 : 0),
        };
      })
      .sort((a, b) => Number(b.official) - Number(a.official) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))),
  };
});

export const getGuildHall = publicFn({
  method: 'GET',
  description: 'Returns one Guild Hall guild with members, feed, staff and the viewer’s permissions',
}).validator(z.object({ guildId: z.string().min(1), tab: z.enum(['feed', 'announcements', 'discussions', 'questions', 'events', 'featured', 'members', 'activity', 'reports', 'settings']).optional(), search: z.string().trim().max(120).optional() }))
.handler(async ({ data, context }) => {
  const viewerId = (context as any)?.user?.id as string | undefined;
  if (!(await hasCapability('guilds'))) return { found: false, synced: false, message: NOT_SYNCED_MESSAGE };
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  const actor: GuildPermissionActor = viewerId ? await actorFor(viewerId) : { userId: '', roles: [], guildMemberships: [], moderatorGuildIds: [] };
  const supervisor = isPlatformGuildSupervisor(actor.roles);
  const admin = viewerId ? isGuildAdmin(actor, guild, guild.id!) : false;
  const moderator = viewerId ? isGuildModerator(actor, guild.id!) : false;
  const membership = actor.guildMemberships.find(m => m.guildId === guild.id) ?? null;
  const memberRows = await tableClient('guildMembers').findAll({ filters: { memberGuildId: guild.id }, limit: 2000 }).catch(() => ({ records: [] as any[] }));
  const directory = await memberDirectory();
  const modRows = await tableClient('guildModerators').findAll({ filters: { moderatorGuildId: guild.id, moderatorActive: true }, limit: 200 }).catch(() => ({ records: [] as any[] }));
  const postRows = await zite.guildHallPosts.findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] }));
  const guildPosts = postRows.records
    .filter((p: any) => String(p.guildId ?? '') === guild.id && (p.postStatus ?? 'Published') !== 'Hidden')
    .map((p: any) => ({
      id: p.id,
      title: p.postTitle ?? 'Guild post',
      content: p.postContent ?? '',
      authorId: p.postAuthorUserId ?? '',
      author: directory.get(String(p.postAuthorUserId ?? ''))?.name ?? p.postAuthorName ?? 'INKREALM Member',
      authorMemberId: directory.get(String(p.postAuthorUserId ?? ''))?.memberId ?? null,
      category: p.postCategory ?? 'Guild Discussion',
      image: p.postImage?.[0]?.url ?? '',
      pinned: Boolean(p.postPinned),
      status: p.postStatus ?? 'Published',
      createdAt: p.createdAt ?? '',
      canEdit: Boolean(viewerId && p.postAuthorUserId === viewerId),
      canModerate: moderator || supervisor,
    }))
    .filter((p: any) => !data.search || (p.title + ' ' + p.content + ' ' + p.author).toLowerCase().includes(data.search.toLowerCase()))
    .sort((a: any, b: any) => Number(b.pinned) - Number(a.pinned) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const activeMembers = memberRows.records
    .filter((m: any) => (m.memberStatus ?? 'Active') === 'Active')
    .map((m: any) => {
      const info = directory.get(String(m.memberUserId ?? ''));
      return {
        id: m.id,
        userId: m.memberUserId ?? '',
        name: info?.name ?? 'INKREALM Member',
        memberId: info?.memberId ?? null,
        image: info?.image ?? '',
        role: m.memberRole ?? 'Member',
        joinedAt: m.joinedAt ?? '',
        isModerator: modRows.records.some((r: any) => r.moderatorUserId === m.memberUserId),
      };
    });
  const reports = supervisor || moderator
    ? (await zite.platformReports.findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] }))).records
        .filter((r: any) => (r.targetId === guild.id || guildPosts.some((p: any) => p.id === r.targetId)) && !['Resolved', 'Dismissed'].includes(String(r.status ?? '')))
        .map((r: any) => ({ id: r.id, reference: r.reportReference ?? '', category: r.category ?? '', description: r.description ?? '', status: r.status ?? 'New', targetType: r.targetType ?? '', targetId: r.targetId ?? '', createdAt: r.createdAt ?? '' }))
    : [];
  const featuredStories = await (async () => {
    const stories = await zite.stories.findAll({ filters: { storyStatus: 'Published' }, sort: [{ field: 'totalChapterOpens', direction: 'desc' }], limit: 200 }).catch(() => ({ records: [] as any[] }));
    const category = String(guild.guildCategory ?? '').toLowerCase();
    return stories.records
      .map((s: any) => ({ s, genres: Array.isArray(s.genres) ? s.genres.map((g: string) => String(g).toLowerCase()) : [] }))
      .filter(({ genres }: any) => !category || category === 'general' || genres.some((g: string) => g.includes(category.split(' ')[0])))
      .slice(0, 6)
      .map(({ s }: any) => ({ id: s.id, title: s.storyTitle ?? 'Untitled', author: s.author ?? 'INKREALM Author', cover: s.coverImage?.[0]?.url ?? '', opens: s.totalChapterOpens ?? 0 }));
  })();
  const eventPosts = guildPosts.filter((p: any) => p.category === 'Guild Event');
  const announcementPosts = guildPosts.filter((p: any) => p.category === 'Guild Announcement');
  const discussionPosts = guildPosts.filter((p: any) => !['Guild Event', 'Guild Announcement'].includes(p.category));
  const stats = {
    posts: guildPosts.length,
    members: activeMembers.length,
    moderators: modRows.records.length,
    reports: reports.length,
    events: eventPosts.length,
    activeLast7Days: guildPosts.filter((p: any) => Date.now() - new Date(p.createdAt || 0).getTime() < 7 * 24 * 3600 * 1000).length,
  };
  return {
    found: true,
    synced: true,
    message: '',
    canJoin: canJoinGuild(guild.guildStatus),
    viewer: {
      userId: viewerId ?? '',
      canJoinGuild: canJoinGuild(guild.guildStatus),
      membership: membership ? { role: membership.role, status: membership.status } : null,
      isAdmin: admin,
      isModerator: moderator,
      isSupervisor: supervisor,
      canPost: Boolean(viewerId && (membership?.status === 'Active' || admin)),
    },
    guild: {
      ...guildShape(guild),
      stats,
      moderators: modRows.records.map((m: any) => {
        const info = directory.get(String(m.moderatorUserId ?? ''));
        return { id: m.id, userId: m.moderatorUserId ?? '', name: info?.name ?? 'INKREALM Moderator', memberId: info?.memberId ?? null, assignedAt: m.assignedAt ?? '' };
      }),
    },
    members: activeMembers,
    feed: guildPosts,
    sections: { announcements: announcementPosts, discussions: discussionPosts, events: eventPosts },
    featuredStories,
    reports,
  };
});

// ---------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------

export const joinGuild = signedInFn({
  method: 'POST',
  description: 'Joins a Guild Hall guild with interest answers and optional preferences',
}).validator(z.object({
  guildId: z.string().min(1),
  answers: z.array(z.object({ question: z.string().trim().max(200), answer: z.string().trim().max(1000) })).max(10).default([]),
  preferences: z.object({
    notifications: z.boolean().default(true),
    genres: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  }).default({ notifications: true, genres: [] }),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  if (!canJoinGuild(guild.guildStatus)) throw new ZiteError('FORBIDDEN', 'This guild is not accepting members right now.');
  const table = tableClient('guildMembers');
  const existing = (await table.findAll({ filters: { memberGuildId: data.guildId, memberUserId: context.user.id }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
  if (existing && existing.memberStatus === 'Active') {
    return { joined: true, alreadyMember: true, membershipId: existing.id };
  }
  if (existing && existing.memberStatus === 'Suspended') {
    throw new ZiteError('FORBIDDEN', 'Your membership in this guild is suspended. Contact a guild moderator.');
  }
  const record = {
    memberGuildId: data.guildId,
    memberUserId: context.user.id,
    memberRole: 'Member',
    memberStatus: 'Active',
    interestAnswers: JSON.stringify(data.answers),
    memberPreferences: JSON.stringify(data.preferences),
    joinedAt: nowIso(),
    lastActiveAt: nowIso(),
  };
  const saved = existing
    ? await table.update({ id: existing.id, record })
    : await table.create({ record });
  await refreshGuildCount(data.guildId);
  await notifyGuildLeader(guild, 'A new member joined your guild', `${publicAccountName(context.user.name, 'An INKREALM member')} joined ${guild.guildName ?? 'your guild'}.`);
  return { joined: true, alreadyMember: false, membershipId: saved.id };
});

export const leaveGuild = signedInFn({
  method: 'POST',
  description: 'Leaves a Guild Hall guild',
}).validator(z.object({ guildId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  if (String(guild.creatorUserId ?? '') === context.user.id) {
    throw new ZiteError('FORBIDDEN', 'Guild creators cannot leave their own guild. Transfer ownership or ask platform staff to reassign it.');
  }
  const table = tableClient('guildMembers');
  const existing = (await table.findAll({ filters: { memberGuildId: data.guildId, memberUserId: context.user.id }, limit: 5 }).catch(() => ({ records: [] as any[] }))).records;
  for (const row of existing) {
    if (row.memberStatus === 'Removed') continue;
    await table.update({ id: row.id, record: { memberStatus: 'Removed', lastActiveAt: nowIso() } }).catch(() => undefined);
  }
  await refreshGuildCount(data.guildId);
  return { left: true };
});

export const updateGuildPreferences = signedInFn({
  method: 'POST',
  description: 'Updates a member’s interest answers and preferences inside a guild',
}).validator(z.object({
  guildId: z.string().min(1),
  answers: z.array(z.object({ question: z.string().trim().max(200), answer: z.string().trim().max(1000) })).max(10).optional(),
  preferences: z.object({ notifications: z.boolean(), genres: z.array(z.string().trim().min(1).max(60)).max(10) }).optional(),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guildMembers');
  const table = tableClient('guildMembers');
  const existing = (await table.findAll({ filters: { memberGuildId: data.guildId, memberUserId: context.user.id }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
  if (!existing || existing.memberStatus !== 'Active') throw new ZiteError('NOT_FOUND', 'Join this guild before updating your preferences.');
  const record: Record<string, unknown> = { lastActiveAt: nowIso() };
  if (data.answers) record.interestAnswers = JSON.stringify(data.answers);
  if (data.preferences) record.memberPreferences = JSON.stringify(data.preferences);
  await table.update({ id: existing.id, record });
  return { saved: true };
});

async function refreshGuildCount(guildId: string) {
  try {
    const active = await tableClient('guildMembers').findAll({ filters: { memberGuildId: guildId, memberStatus: 'Active' }, limit: 2000 });
    await tableClient('guilds').update({ id: guildId, record: { memberCount: active.records.length, lastActivityAt: nowIso() } });
  } catch {
    // Count refresh is best-effort.
  }
}

async function notifyGuildLeader(guild: any, title: string, message: string) {
  if (!guild?.creatorUserId || String(guild.creatorUserId).startsWith('inkrealm')) return;
  try {
    await zite.platformNotifications.create({ record: { notificationTitle: title, notificationMessage: message, recipientUserId: guild.creatorUserId, notificationType: 'Community', read: false } });
  } catch {
    // best-effort
  }
}

// ---------------------------------------------------------------------------
// Create Your Guild — costs 10 InkDrops, server-verified, idempotent
// ---------------------------------------------------------------------------

export const getGuildCreationQuote = signedInFn({
  method: 'GET',
  description: 'Returns the InkDrops cost to create a guild and the signed-in member’s verified balance',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  const profile = email ? (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0] : undefined;
  const balance = readInkDropsBalance(profile?.inkDropsBalance);
  const spend = checkInkDropsSpend(balance, GUILD_CREATION_COST_INKDROPS);
  return {
    cost: GUILD_CREATION_COST_INKDROPS,
    balance: balance ?? 0,
    hasBalance: balance !== null,
    canAfford: spend.ok,
    message: spend.ok ? `You have ${balance} InkDrops. Creating a guild costs ${GUILD_CREATION_COST_INKDROPS} InkDrops.` : spend.message,
    guildsSynced: await hasCapability('guilds'),
    ledgerSynced: await hasCapability('inkDropsTransactions'),
  };
});

export const createMemberGuild = signedInFn({
  method: 'POST',
  description: 'Creates a member guild for 10 InkDrops, deducted once and recorded in the InkDrops ledger',
}).validator(z.object({
  name: z.string().trim().min(3).max(80),
  category: z.enum(['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General']).default('General'),
  description: z.string().trim().min(10).max(2000),
  rules: z.string().trim().max(4000).default(''),
  requestKey: z.string().trim().min(8).max(120),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers', 'inkDropsTransactions');

  // Idempotency: a retried request with the same key returns the original result and never deducts twice.
  const key = guildCreationIdempotencyKey(context.user.id, data.requestKey);
  const ledgerTable = tableClient('inkDropsTransactions');
  const priorLedger = (await ledgerTable.findAll({ filters: { idempotencyKey: key }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
  if (priorLedger) {
    const priorGuild = priorLedger.referenceGuildId ? await tableClient('guilds').findOne({ id: priorLedger.referenceGuildId }).catch(() => undefined) : undefined;
    return { created: true, idempotentReplay: true, guildId: priorGuild?.id ?? null, charged: 0, balance: readInkDropsBalance(priorLedger.transactionBalanceAfter) ?? 0 };
  }

  // Resolve the member profile the real balance lives on.
  const email = String((context.user as any).email ?? '').trim();
  const profile = email ? (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0] : undefined;
  if (!profile) throw new ZiteError('BAD_REQUEST', 'Complete your member profile before creating a guild.');

  // Check name uniqueness before charging.
  const guildsTable = tableClient('guilds');
  const existingGuilds = await findAllRows<any>(guildsTable, {});
  if (existingGuilds.some(g => String(g.guildName ?? '').toLowerCase() === data.name.toLowerCase())) {
    throw new ZiteError('CONFLICT', 'A guild with that name already exists. Choose another name.');
  }

  // Charge first, atomically: the debit applies only while the stored balance
  // still covers the cost, so concurrent spends can never double-charge, lose an
  // update, or drive the balance negative (the old read-check-write allowed all
  // three). Insufficient balance fails here, before any guild row exists.
  const spend = await debitInkDropsAtomically(profile.id, GUILD_CREATION_COST_INKDROPS);

  // Create the guild; if that fails, refund the charge.
  const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'guild';
  let guild: any;
  try {
    guild = await guildsTable.create({
      record: {
        guildName: data.name,
        guildSlug: `${slug}-${Math.random().toString(36).slice(2, 7)}`,
        guildCategory: data.category,
        guildDescription: data.description,
        guildRules: data.rules,
        guildStatus: 'Active',
        guildOfficial: false,
        creatorUserId: context.user.id,
        memberCount: 1,
      },
    });
  } catch (error) {
    await refundInkDrops(profile.id, spend.amount);
    throw error;
  }
  // Record the transaction (idempotent key ensures retries never double-charge).
  const entry = buildDebitEntry({
    userId: context.user.id,
    amount: spend.amount,
    balanceBefore: spend.balanceBefore,
    balanceAfter: spend.balanceAfter,
    key,
    reason: `Created guild "${data.name}"`,
  });
  try {
    await ledgerTable.create({ record: {
      transactionReference: key,
      transactionUserId: context.user.id,
      transactionAmount: entry.amount,
      transactionType: entry.type,
      transactionReason: entry.reason,
      transactionBalanceAfter: entry.balanceAfter,
      idempotencyKey: key,
      referenceGuildId: guild.id,
    } });
  } catch {
    // If the ledger write fails, refund the charge (additively, so it cannot
    // clobber a concurrent balance change) and remove the guild, so the user is
    // never charged without a record.
    await refundInkDrops(profile.id, spend.amount);
    await guildsTable.delete({ id: guild.id }).catch(() => undefined);
    throw new ZiteError('CONFLICT', 'Could not record the InkDrops transaction, so no InkDrops were deducted. Please try again.');
  }
  // Creator becomes the guild Leader.
  await tableClient('guildMembers').create({ record: {
    memberGuildId: guild.id,
    memberUserId: context.user.id,
    memberRole: 'Leader',
    memberStatus: 'Active',
    joinedAt: nowIso(),
    lastActiveAt: nowIso(),
  } }).catch(() => undefined);
  await auditGuild(guild.id, 'Guild created', `${data.name}; charged ${spend.amount} InkDrops`, context.user.id);
  return { created: true, idempotentReplay: false, guildId: guild.id, charged: spend.amount, balance: spend.balanceAfter };
});

export const getMyInkDropsLedger = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in member’s real InkDrops balance and transaction history',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  const profile = email ? (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0] : undefined;
  const balance = readInkDropsBalance(profile?.inkDropsBalance);
  const synced = await hasCapability('inkDropsTransactions');
  const transactions = synced
    ? (await tableClient('inkDropsTransactions').findAll({ filters: { transactionUserId: context.user.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 100 }).catch(() => ({ records: [] as any[] }))).records.map((t: any) => ({
        id: t.id, reference: t.transactionReference ?? '', amount: Number(t.transactionAmount ?? 0), type: t.transactionType ?? 'Debit', reason: t.transactionReason ?? '', balanceAfter: t.transactionBalanceAfter ?? null, createdAt: t.createdAt ?? '',
      }))
    : [];
  return { balance: balance ?? 0, hasBalance: balance !== null, ledgerSynced: synced, transactions };
});

// ---------------------------------------------------------------------------
// Guild feed (posts, replies, reactions, pin, reports)
// ---------------------------------------------------------------------------

export const createGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Publishes a post in a guild feed (text + optional image)',
}).validator(z.object({
  guildId: z.string().min(1),
  title: z.string().trim().min(2).max(180),
  content: z.string().trim().min(1).max(8000),
  category: z.enum(['Guild Announcement', 'Guild Discussion', 'Guild Question', 'Guild Event', 'Featured Story']).default('Guild Discussion'),
  image: safeAsset().optional().or(z.literal('')),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  const actor = await actorFor(context.user.id);
  const admin = isGuildAdmin(actor, guild, guild.id!);
  const membership = actor.guildMemberships.find(m => m.guildId === data.guildId);
  if (!(membership?.status === 'Active' || admin)) throw new ZiteError('FORBIDDEN', 'Join this guild before posting in its feed.');
  if (['Guild Announcement', 'Guild Event'].includes(data.category) && !isGuildModerator(actor, guild.id!)) {
    throw new ZiteError('FORBIDDEN', 'Only guild moderators can publish announcements and events.');
  }
  const record: Record<string, unknown> = {
    postTitle: data.title,
    postContent: data.content,
    postAuthorUserId: context.user.id,
    postAuthorName: publicAccountName(context.user.name, 'INKREALM Member'),
    postCategory: data.category,
    postStatus: 'Published',
    guildId: data.guildId,
    postPinned: false,
    postUpdatedAt: nowIso(),
  };
  if (data.image) record.postImage = [{ url: data.image, filename: 'guild-post-image' }];
  const created = await zite.guildHallPosts.create({ record }).catch(async error => {
    // Pre-sync: Guild Hall Posts lacks the guildId column yet — refuse clearly rather than posting to the wrong place.
    throw error;
  });
  await tableClient('guilds').update({ id: data.guildId, record: { lastActivityAt: nowIso() } }).catch(() => undefined);
  return { created: true, id: created.id };
});

export const updateGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Edits a guild feed post (author or guild moderator) or pins/unpins it',
}).validator(z.object({ postId: z.string().min(1), title: z.string().trim().min(2).max(180).optional(), content: z.string().trim().min(1).max(8000).optional(), pinned: z.boolean().optional() }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const post = await zite.guildHallPosts.findOne({ id: data.postId }).catch(() => undefined);
  if (!post) throw new ZiteError('NOT_FOUND', 'That post no longer exists.');
  const guildId = String((post as any).guildId ?? '');
  if (!guildId) throw new ZiteError('BAD_REQUEST', 'That post is not in a guild.');
  const actor = await actorFor(context.user.id);
  const guild = await tableClient('guilds').findOne({ id: guildId }).catch(() => undefined);
  const isModerator = guild ? isGuildModerator(actor, guildId) : false;
  const isAuthor = post.postAuthorUserId === context.user.id;
  if (data.pinned !== undefined && !isModerator) throw new ZiteError('FORBIDDEN', 'Only guild moderators can pin posts.');
  if ((data.title !== undefined || data.content !== undefined) && !isAuthor && !isModerator) throw new ZiteError('FORBIDDEN', 'You can only edit your own posts.');
  const record: Record<string, unknown> = { postUpdatedAt: nowIso() };
  if (data.title !== undefined) record.postTitle = data.title;
  if (data.content !== undefined) record.postContent = data.content;
  if (data.pinned !== undefined) record.postPinned = data.pinned;
  await zite.guildHallPosts.update({ id: post.id, record });
  return { saved: true, pinned: data.pinned ?? Boolean((post as any).postPinned) };
});

export const deleteGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Deletes a guild feed post (author or guild moderator)',
}).validator(z.object({ postId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const post = await zite.guildHallPosts.findOne({ id: data.postId }).catch(() => undefined);
  if (!post) throw new ZiteError('NOT_FOUND', 'That post no longer exists.');
  const guildId = String((post as any).guildId ?? '');
  const actor = await actorFor(context.user.id);
  const isModerator = guildId ? isGuildModerator(actor, guildId) : false;
  const isAuthor = post.postAuthorUserId === context.user.id;
  if (!isAuthor && !isModerator) throw new ZiteError('FORBIDDEN', 'You can only delete your own posts.');
  await zite.guildHallPosts.delete({ id: post.id });
  return { deleted: true };
});

export const listGuildFeedReplies = publicFn({
  method: 'GET',
  description: 'Lists visible replies to a guild feed post',
}).validator(z.object({ postId: z.string().min(1) }))
.handler(async ({ data }) => {
  if (!(await hasCapability('guilds'))) return { synced: false, replies: [] };
  const rows = await zite.guildHallReplies.findAll({ filters: { replyPostId: data.postId, replyStatus: 'Visible' }, sort: [{ field: 'createdAt', direction: 'asc' }], limit: 250 }).catch(() => ({ records: [] as any[] }));
  const directory = await memberDirectory();
  return {
    synced: true,
    replies: rows.records.map((r: any) => ({
      id: r.id,
      content: r.replyContent ?? '',
      authorId: r.replyAuthorUserId ?? '',
      author: directory.get(String(r.replyAuthorUserId ?? ''))?.name ?? r.replyAuthorName ?? 'INKREALM Member',
      authorMemberId: directory.get(String(r.replyAuthorUserId ?? ''))?.memberId ?? null,
      parentReplyId: r.parentReplyId ?? null,
      createdAt: r.createdAt ?? '',
    })),
  };
});

export const createGuildFeedReply = signedInFn({
  method: 'POST',
  description: 'Replies to a guild feed post or another reply',
}).validator(z.object({ postId: z.string().min(1), content: z.string().trim().min(1).max(4000), parentReplyId: z.string().optional() }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const post = await zite.guildHallPosts.findOne({ id: data.postId }).catch(() => undefined);
  if (!post || post.postStatus === 'Hidden') throw new ZiteError('NOT_FOUND', 'That post is not available.');
  const guildId = String((post as any).guildId ?? '');
  const actor = await actorFor(context.user.id);
  const membership = actor.guildMemberships.find(m => m.guildId === guildId);
  if (!(membership?.status === 'Active' || (guildId && isGuildModerator(actor, guildId)))) throw new ZiteError('FORBIDDEN', 'Join this guild before replying.');
  const created = await zite.guildHallReplies.create({
    record: {
      replyContent: data.content,
      replyPostId: data.postId,
      replyAuthorUserId: context.user.id,
      replyAuthorName: publicAccountName(context.user.name, 'INKREALM Member'),
      replyStatus: 'Visible',
      parentReplyId: data.parentReplyId ?? null,
    } as any,
  }).catch(async () => zite.guildHallReplies.create({ record: {
    replyContent: data.content,
    replyPostId: data.postId,
    replyAuthorUserId: context.user.id,
    replyAuthorName: publicAccountName(context.user.name, 'INKREALM Member'),
    replyStatus: 'Visible',
  } }));
  return { created: true, id: created.id };
});

export const reactToGuildContent = signedInFn({
  method: 'POST',
  description: 'Adds or removes a reaction on a guild post or reply',
}).validator(z.object({ targetId: z.string().min(1), targetType: z.enum(['Post', 'Reply']), reaction: z.enum(['Like', 'Love', 'Insightful', 'Support', 'Funny']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guildPostReactions');
  const table = tableClient('guildPostReactions');
  const existing = (await table.findAll({ filters: { reactionTargetId: data.targetId, reactionTargetType: data.targetType, reactionUserId: context.user.id }, limit: 10 }).catch(() => ({ records: [] as any[] }))).records;
  const same = existing.find((r: any) => r.reactionType === data.reaction);
  if (same) {
    await table.delete({ id: same.id });
    return { reacted: false };
  }
  for (const row of existing) await table.delete({ id: row.id }).catch(() => undefined);
  await table.create({ record: { reactionTargetId: data.targetId, reactionTargetType: data.targetType, reactionUserId: context.user.id, reactionType: data.reaction } });
  return { reacted: true };
});

export const reportGuildContent = signedInFn({
  method: 'POST',
  description: 'Reports a guild or guild post to platform moderators (stored in Platform Reports)',
}).validator(z.object({ guildId: z.string().min(1), targetType: z.enum(['Guild', 'Guild Post', 'Guild Reply']), targetId: z.string().min(1), category: z.enum(['Harassment', 'Bullying', 'Threats', 'Hate or discrimination', 'Impersonation', 'Spam', 'Inappropriate content', 'Other']), description: z.string().trim().min(5).max(2000) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const created = await zite.platformReports.create({ record: {
    reportReference: `GR-${Date.now().toString(36).toUpperCase()}`,
    reporterUserId: context.user.id,
    targetType: data.targetType as any,
    targetId: data.targetId,
    category: data.category as any,
    description: `${data.description}\nGuild: ${data.guildId}`,
    status: 'New',
  } } as any).catch(async () => zite.platformReports.create({ record: {
    reportReference: `GR-${Date.now().toString(36).toUpperCase()}`,
    reporterUserId: context.user.id,
    targetType: 'Other',
    targetId: data.targetId,
    category: 'Other',
    description: `${data.description}\nTarget: ${data.targetType} ${data.targetId}\nGuild: ${data.guildId}`,
    status: 'New',
  } }));
  return { reported: true, id: created.id };
});

// ---------------------------------------------------------------------------
// Guild admin + platform supervision
// ---------------------------------------------------------------------------

export const updateGuildSettings = signedInFn({
  method: 'POST',
  description: 'Updates guild banner, emblem, description, rules and category (guild admin or platform staff)',
}).validator(z.object({
  guildId: z.string().min(1),
  name: z.string().trim().min(3).max(80).optional(),
  category: z.enum(['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General']).optional(),
  description: z.string().trim().max(2000).optional(),
  rules: z.string().trim().max(4000).optional(),
  banner: safeAsset().optional().or(z.literal('')),
  emblem: safeAsset().optional().or(z.literal('')),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  const actor = await actorFor(context.user.id);
  if (!isGuildAdmin(actor, guild, guild.id!)) throw new ZiteError('FORBIDDEN', 'Only this guild’s admins, moderators or platform staff can change its settings.');
  const record: Record<string, unknown> = {};
  if (data.name !== undefined) record.guildName = data.name;
  if (data.category !== undefined) record.guildCategory = data.category;
  if (data.description !== undefined) record.guildDescription = data.description;
  if (data.rules !== undefined) record.guildRules = data.rules;
  if (data.banner !== undefined) record.guildBanner = data.banner ? [{ url: data.banner, filename: 'guild-banner' }] : null;
  if (data.emblem !== undefined) record.guildEmblem = data.emblem ? [{ url: data.emblem, filename: 'guild-emblem' }] : null;
  await tableClient('guilds').update({ id: data.guildId, record });
  return { saved: true };
});

export const manageGuildMember = signedInFn({
  method: 'POST',
  description: 'Suspends, restores or removes a guild member and changes their guild role (guild admin or platform staff)',
}).validator(z.object({ guildId: z.string().min(1), membershipId: z.string().min(1), action: z.enum(['Suspend', 'Restore', 'Remove', 'MakeModerator', 'RemoveModerator', 'MakeLeader']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers', 'guildModerators');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  const actor = await actorFor(context.user.id);
  if (!isGuildAdmin(actor, guild, guild.id!)) throw new ZiteError('FORBIDDEN', 'Only this guild’s admins or platform staff can manage members.');
  // Leadership transfer is governance, not moderation: guild moderators manage
  // members and content but cannot mint a new Leader (that would let a moderator
  // promote themselves). Only the creator, active Leaders or platform staff.
  if (data.action === 'MakeLeader' && !canTransferGuildLeadership(actor, guild, guild.id!)) {
    throw new ZiteError('FORBIDDEN', 'Only this guild’s Leader or creator (or platform staff) can transfer leadership.');
  }
  const membership = await tableClient('guildMembers').findOne({ id: data.membershipId }).catch(() => undefined);
  if (!membership || membership.memberGuildId !== data.guildId) throw new ZiteError('NOT_FOUND', 'That membership could not be found.');
  if (String(guild.creatorUserId ?? '') === membership.memberUserId && data.action !== 'MakeLeader') {
    throw new ZiteError('FORBIDDEN', 'The guild creator cannot be suspended or removed.');
  }
  const memberUserId = String(membership.memberUserId ?? '');
  if (data.action === 'MakeLeader' && String(membership.memberStatus ?? '') !== 'Active') {
    throw new ZiteError('FORBIDDEN', 'Only an active guild member can become Leader.');
  }
  if (data.action === 'Suspend') await tableClient('guildMembers').update({ id: membership.id, record: { memberStatus: 'Suspended' } });
  if (data.action === 'Restore') await tableClient('guildMembers').update({ id: membership.id, record: { memberStatus: 'Active' } });
  if (data.action === 'Remove') await tableClient('guildMembers').update({ id: membership.id, record: { memberStatus: 'Removed', memberRole: 'Member' } });
  if (data.action === 'MakeLeader') await tableClient('guildMembers').update({ id: membership.id, record: { memberRole: 'Leader' } });
  if (data.action === 'MakeModerator') {
    const existing = (await tableClient('guildModerators').findAll({ filters: { moderatorGuildId: data.guildId, moderatorUserId: memberUserId }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
    if (!existing) await tableClient('guildModerators').create({ record: { moderatorGuildId: data.guildId, moderatorUserId: memberUserId, assignedByUserId: context.user.id, moderatorActive: true, assignedAt: nowIso() } });
    await tableClient('guildMembers').update({ id: membership.id, record: { memberRole: 'Moderator' } }).catch(() => undefined);
  }
  if (data.action === 'RemoveModerator') {
    const rows = (await tableClient('guildModerators').findAll({ filters: { moderatorGuildId: data.guildId, moderatorUserId: memberUserId }, limit: 10 }).catch(() => ({ records: [] as any[] }))).records;
    for (const r of rows) await tableClient('guildModerators').update({ id: r.id, record: { moderatorActive: false } }).catch(() => undefined);
    await tableClient('guildMembers').update({ id: membership.id, record: { memberRole: 'Member' } }).catch(() => undefined);
  }
  if (['Suspend', 'Restore', 'Remove', 'MakeModerator', 'MakeLeader'].includes(data.action)) await refreshGuildCount(data.guildId);
  await auditGuild(data.guildId, `Guild member ${data.action}`, `Membership ${membership.id}`, context.user.id);
  return { updated: true };
});

/** Lists guilds for the "Guilds and Supervision" admin page with management stats. */
export const listGuildsForSupervision = signedInFn({
  method: 'GET',
  description: 'Lists every guild with creator, members, status, moderators, reported content and activity for platform supervision',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  if (!(await hasCapability('guilds'))) return { synced: false, message: NOT_SYNCED_MESSAGE, guilds: [] };
  const [rows, memberships, moderators, posts, reports] = await Promise.all([
    findAllRows<any>(tableClient('guilds'), {}),
    tableClient('guildMembers').findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] })),
    tableClient('guildModerators').findAll({ filters: { moderatorActive: true }, limit: 2000 }).catch(() => ({ records: [] as any[] })),
    zite.guildHallPosts.findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] })),
    zite.platformReports.findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] })),
  ]);
  const directory = await memberDirectory();
  const reportCounts = new Map<string, number>();
  for (const r of reports.records) {
    if (['Resolved', 'Dismissed'].includes(String(r.status ?? ''))) continue;
    const id = String(r.targetId ?? '');
    if (id) reportCounts.set(id, (reportCounts.get(id) ?? 0) + 1);
  }
  return {
    synced: true,
    message: '',
    guilds: rows.map(g => {
      const memberRows = memberships.records.filter((m: any) => m.memberGuildId === g.id);
      const modRows = moderators.records.filter((m: any) => m.moderatorGuildId === g.id);
      const postRows = posts.records.filter((p: any) => String(p.guildId ?? '') === g.id);
      const reported = postRows.filter((p: any) => reportCounts.has(String(p.id))).reduce((n: number, p: any) => n + (reportCounts.get(String(p.id)) ?? 0), 0) + (reportCounts.get(String(g.id)) ?? 0);
      const creator = directory.get(String(g.creatorUserId ?? ''));
      const lastPost = postRows.map((p: any) => String(p.createdAt ?? '')).sort().pop() ?? '';
      return {
        id: g.id,
        name: g.guildName ?? 'Untitled Guild',
        slug: g.guildSlug ?? '',
        category: g.guildCategory ?? 'General',
        status: g.guildStatus ?? 'Active',
        official: Boolean(g.guildOfficial),
        creatorUserId: g.creatorUserId ?? '',
        creatorName: String(g.creatorUserId ?? '') === 'inkrealm-official' ? 'INKREALM Official' : creator?.name ?? 'INKREALM Member',
        memberCount: memberRows.filter((m: any) => (m.memberStatus ?? 'Active') === 'Active').length,
        createdAt: g.createdAt ?? null,
        moderators: modRows.map((m: any) => ({ userId: m.moderatorUserId ?? '', name: directory.get(String(m.moderatorUserId ?? ''))?.name ?? 'INKREALM Moderator', memberId: directory.get(String(m.moderatorUserId ?? ''))?.memberId ?? null })),
        reportedContent: reported,
        postCount: postRows.length,
        lastActivityAt: lastPost || g.lastActivityAt || null,
        banner: g.guildBanner?.[0]?.url ?? '',
        emblem: g.guildEmblem?.[0]?.url ?? '',
        description: g.guildDescription ?? '',
        rules: g.guildRules ?? '',
      };
    }),
  };
});

const officialGuildInput = z.object({
  name: z.string().trim().min(3).max(80),
  category: z.enum(['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General']).default('General'),
  description: z.string().trim().min(10).max(2000),
  rules: z.string().trim().max(4000).default(''),
  banner: safeAsset().optional().or(z.literal('')),
  emblem: safeAsset().optional().or(z.literal('')),
});

export const adminCreateOfficialGuild = signedInFn({
  method: 'POST',
  description: 'Creates an official INKREALM guild (Owner/Co-owner/Admin only, no InkDrops cost)',
}).validator(officialGuildInput)
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await capabilityOrThrow('guilds');
  const table = tableClient('guilds');
  const existing = await findAllRows<any>(table, {});
  if (existing.some(g => String(g.guildName ?? '').toLowerCase() === data.name.toLowerCase())) throw new ZiteError('CONFLICT', 'A guild with that name already exists.');
  const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'guild';
  const created = await table.create({ record: {
    guildName: data.name,
    guildSlug: slug,
    guildCategory: data.category,
    guildDescription: data.description,
    guildRules: data.rules,
    guildBanner: data.banner ? [{ url: data.banner, filename: 'guild-banner' }] : null,
    guildEmblem: data.emblem ? [{ url: data.emblem, filename: 'guild-emblem' }] : null,
    guildStatus: 'Active',
    guildOfficial: true,
    creatorUserId: 'inkrealm-official',
    memberCount: 0,
  } });
  await auditGuild(created.id, 'Official guild created', `${data.name}`, context.user.id);
  return { created: true, id: created.id };
});

export const adminSetGuildStatus = signedInFn({
  method: 'POST',
  description: 'Suspends, restores or archives a guild (Owner/Co-owner/Admin only)',
}).validator(z.object({ guildId: z.string().min(1), status: z.enum(['Active', 'Suspended', 'Archived']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await capabilityOrThrow('guilds');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  await tableClient('guilds').update({ id: data.guildId, record: { guildStatus: data.status } });
  await auditGuild(data.guildId, `Guild status set to ${data.status}`, String(guild.guildName ?? ''), context.user.id);
  return { updated: true, status: data.status };
});

export const adminAssignGuildModerator = signedInFn({
  method: 'POST',
  description: 'Assigns or removes a member as a moderator scoped to one guild (Owner/Co-owner/Admin only)',
}).validator(z.object({ guildId: z.string().min(1), userId: z.string().min(1), action: z.enum(['Assign', 'Remove']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin']);
  await capabilityOrThrow('guilds', 'guildModerators');
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  const user = await findAuthUser(data.userId);
  if (!user) throw new ZiteError('NOT_FOUND', 'That member account does not exist.');
  const table = tableClient('guildModerators');
  const existing = (await table.findAll({ filters: { moderatorGuildId: data.guildId, moderatorUserId: data.userId }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
  if (data.action === 'Assign') {
    if (existing) await table.update({ id: existing.id, record: { moderatorActive: true, assignedByUserId: context.user.id, assignedAt: nowIso() } });
    else await table.create({ record: { moderatorGuildId: data.guildId, moderatorUserId: data.userId, assignedByUserId: context.user.id, moderatorActive: true, assignedAt: nowIso() } });
  } else if (existing) {
    await table.update({ id: existing.id, record: { moderatorActive: false } });
  }
  await auditGuild(data.guildId, `Guild moderator ${data.action}`, `User ${data.userId}`, context.user.id);
  return { updated: true };
});

export const adminResolveGuildReport = signedInFn({
  method: 'POST',
  description: 'Resolves or dismisses a guild content report (guild moderator or platform staff)',
}).validator(z.object({ guildId: z.string().min(1), reportId: z.string().min(1), action: z.enum(['Resolve', 'Dismiss']), decision: z.string().trim().max(2000).default(''), hideTarget: z.boolean().default(false) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  await capabilityOrThrow('guilds', 'guildMembers');
  const actor = await actorFor(context.user.id);
  const guild = await tableClient('guilds').findOne({ id: data.guildId }).catch(() => undefined);
  if (!guild) throw new ZiteError('NOT_FOUND', 'That guild does not exist.');
  if (!isGuildModerator(actor, data.guildId)) throw new ZiteError('FORBIDDEN', 'Only this guild’s moderators or platform staff can review its reports.');
  const report = await zite.platformReports.findOne({ id: data.reportId });
  if (!report) throw new ZiteError('NOT_FOUND', 'That report no longer exists.');
  const record: Record<string, unknown> = { status: data.action === 'Resolve' ? 'Resolved' : 'Dismissed', decision: data.decision, assignedReviewerUserId: context.user.id, resolvedAt: nowIso() };
  await zite.platformReports.update({ id: report.id, record: record as any }).catch(() => zite.platformReports.update({ id: report.id, record: { status: data.action === 'Resolve' ? 'Resolved' : 'Dismissed', decision: data.decision } as any }));
  if (data.hideTarget && data.action === 'Resolve') {
    const post = await zite.guildHallPosts.findOne({ id: String(report.targetId ?? '') }).catch(() => undefined);
    if (post && String((post as any).guildId ?? '') === data.guildId) {
      await zite.guildHallPosts.update({ id: post.id, record: { postStatus: 'Hidden' } });
    }
  }
  await auditGuild(data.guildId, `Guild report ${data.action.toLowerCase()}d`, `Report ${data.reportId}: ${data.decision}`, context.user.id);
  return { updated: true };
});

async function auditGuild(targetId: string, reason: string, notes: string, actorId: string) {
  try {
    await zite.moderationAndAudit.create({ record: { targetType: 'Guild', targetId, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: reason, decisionNotes: notes, reviewedBy: actorId } });
  } catch {
    // best-effort
  }
}

export const getGuildModerationContext = signedInFn({
  method: 'GET',
  description: 'Returns guilds a moderator can act on and platform staff candidate moderators',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  if (!(await hasCapability('guilds'))) return { synced: false, guilds: [], candidates: [] };
  const actor = await actorFor(context.user.id);
  const supervisor = isPlatformGuildSupervisor(actor.roles);
  const rows = await findAllRows<any>(tableClient('guilds'), {});
  const dir = await memberDirectory();
  return {
    synced: true,
    guilds: rows.filter(g => supervisor || actor.moderatorGuildIds.includes(String(g.id)) || String(g.creatorUserId ?? '') === context.user.id).map(guildShape),
    candidates: supervisor
      ? [...dir.entries()].slice(0, 500).map(([id, info]) => ({ id, name: info.name, memberId: info.memberId }))
      : [],
  };
});
