/**
 * INKREALM community server functions — ONE community system with two
 * interfaces: Inkwells (readers, Read & Create) and Guild Hall Community
 * (staff). Both read and write the same Guilds / Guild Members / Guild
 * Moderators / Guild Hall Posts / Guild Hall Replies / Guild Post Reactions /
 * Platform Reports / Platform Notifications records.
 */
import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { Mutex } from 'async-mutex';
import { findAllRows, findAuthUser, parseJson, publicAccountName, requireNotRestricted } from './platform-core.server';
import {
  GUILD_CREATION_COST_INKDROPS,
  buildDebitEntry,
  checkInkDropsSpend,
  guildCreationIdempotencyKey,
  readInkDropsBalance,
} from '@project/components/platform/inkdrops';
import { GUILD_CATEGORIES, OFFICIAL_GUILDS, canJoinGuild, canManageInkwellBanner, canTransferGuildLeadership, isGuildAdmin, isGuildModerator, isPlatformGuildSupervisor } from '@project/components/platform/guilds';
import {
  assignedGuildIds,
  auditGuild,
  communityAccess,
  requireAccess,
  directoryFor,
  guildActor,
  guildShape,
  inkwellUrl,
  loadGuild,
  membershipKey,
  notifyGuildMembers,
  notifyMember,
  nowIso,
  refreshGuildCounts,
  verifyImageAsset,
  type GuildRow,
} from './community.server';

const categoryEnum = z.enum(GUILD_CATEGORIES);
const focal = z.number().min(0).max(100);
const PAGE = 20;
const MEMBER_PAGE = 40;
const POST_CATEGORIES = ['Guild Announcement', 'Guild Discussion', 'Guild Question', 'Guild Event', 'Featured Story'] as const;
const REACTIONS = ['Like', 'Love', 'Insightful', 'Support', 'Funny'] as const;

// Serialises spend sequences in this instance; the post-write verify below is the cross-instance guard.
const inkDropsSpendMutex = new Mutex();

async function profileForEmail(email: string) {
  if (!email) return undefined;
  return (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, fields: ['inkDropsBalance', 'displayName'], limit: 1 })).records[0];
}

/** Debits InkDrops with a verified write. `zite.sql` is read-only, so the balance is written through the table client and re-read to confirm. */
async function debitInkDrops(profileId: string, cost: number) {
  const fresh = await zite.readerProfiles.findOne({ id: profileId, fields: ['inkDropsBalance'] });
  const spend = checkInkDropsSpend(readInkDropsBalance(fresh?.inkDropsBalance), cost);
  if (!spend.ok) throw new ZiteError('FORBIDDEN', spend.message);
  await zite.readerProfiles.update({ id: profileId, record: { inkDropsBalance: spend.balanceAfter } as any });
  const verify = await zite.readerProfiles.findOne({ id: profileId, fields: ['inkDropsBalance'] });
  if (readInkDropsBalance(verify?.inkDropsBalance) !== spend.balanceAfter) {
    throw new ZiteError('CONFLICT', 'Your InkDrops balance changed while this was processing. Please try again.');
  }
  return spend;
}

/** Refunds additively from the freshest value, never a stale absolute balance. */
async function refundInkDrops(profileId: string, amount: number) {
  try {
    const fresh = await zite.readerProfiles.findOne({ id: profileId, fields: ['inkDropsBalance'] });
    await zite.readerProfiles.update({ id: profileId, record: { inkDropsBalance: Number(fresh?.inkDropsBalance ?? 0) + amount } as any });
  } catch (error) {
    console.error('InkDrops refund failed for profile ' + profileId + ' amount ' + amount, error);
  }
}

/** Seeds the eight official Inkwells once (idempotent by slug). */
async function ensureOfficialGuilds(existing: GuildRow[]) {
  const slugs = new Set(existing.map(g => String(g.guildSlug ?? '')));
  const missing = OFFICIAL_GUILDS.filter(def => !slugs.has(def.key));
  if (!missing.length) return false;
  await zite.guilds.bulkCreate({
    matchOn: ['guildSlug'],
    records: missing.map(def => ({
      guildName: def.name, guildSlug: def.key, guildCategory: def.category, guildDescription: def.description, guildRules: def.rules,
      guildStatus: 'Active', guildOfficial: true, guildFeatured: true, creatorUserId: 'inkrealm-official', memberCount: 0, postCount: 0,
      introQuestions: JSON.stringify(def.questions), lastActivityAt: nowIso(),
    })) as any,
  });
  return true;
}

function sortGuilds<T extends ReturnType<typeof guildShape>>(list: T[], sort: string) {
  const copy = [...list];
  if (sort === 'name') return copy.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'newest') return copy.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  if (sort === 'recent') return copy.sort((a, b) => String(b.lastActivityAt ?? '').localeCompare(String(a.lastActivityAt ?? '')));
  return copy.sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount);
}

// ---------------------------------------------------------------------------
// Inkwells discovery
// ---------------------------------------------------------------------------
export const listInkwells = publicFn({
  method: 'GET',
  description: 'Inkwells discovery: featured, official, popular, recent, recommended and joined communities with search and category filters',
}).validator(z.object({
  search: z.string().trim().max(120).default(''),
  category: z.union([categoryEnum, z.literal('All')]).default('All'),
  sort: z.enum(['popular', 'recent', 'newest', 'name']).default('popular'),
})).handler(async ({ data, context }) => {
  const viewerId = context.user?.id ?? '';
  let rows = await findAllRows<GuildRow>(zite.guilds, {});
  if (await ensureOfficialGuilds(rows).catch(error => { console.error('Official Inkwell seeding failed', error); return false; })) {
    rows = await findAllRows<GuildRow>(zite.guilds, {});
  }
  const memberships = viewerId
    ? (await zite.guildMembers.findAll({ filters: { memberUserId: viewerId, memberStatus: 'Active' }, fields: ['memberGuildId', 'memberRole', 'memberPreferences'], limit: 500 })).records
    : [];
  const joinedIds = new Map(memberships.map(m => [String(m.memberGuildId), m.memberRole || 'Member']));
  const visible = rows
    .filter(g => (g.guildStatus || 'Active') === 'Active' || (viewerId && g.creatorUserId === viewerId))
    .map(g => ({ ...guildShape(g), joinedRole: joinedIds.get(g.id) ?? null }));

  const q = data.search.toLowerCase();
  const results = sortGuilds(
    visible.filter(g => (data.category === 'All' || g.category === data.category) && (!q || `${g.name} ${g.description} ${g.category}`.toLowerCase().includes(q))),
    data.sort,
  );
  const joined = visible.filter(g => g.joinedRole);
  const interest = new Set<string>([
    ...joined.map(g => g.category),
    ...memberships.flatMap(m => parseJson<{ genres?: string[] }>(m.memberPreferences, {}).genres ?? []),
  ]);
  const notJoined = visible.filter(g => !g.joinedRole);
  const recommended = sortGuilds(notJoined.filter(g => interest.has(g.category)), 'popular');
  const categoryCounts = GUILD_CATEGORIES.map(c => ({ category: c, count: visible.filter(g => g.category === c).length }));

  return {
    signedIn: Boolean(viewerId),
    total: visible.length,
    categoryCounts,
    results,
    sections: {
      featured: sortGuilds(visible.filter(g => g.featured), 'popular').slice(0, 6),
      official: visible.filter(g => g.official).slice(0, 12),
      popular: sortGuilds(visible, 'popular').slice(0, 8),
      recent: sortGuilds(visible, 'recent').slice(0, 8),
      recommended: (recommended.length ? recommended : sortGuilds(notJoined, 'popular')).slice(0, 6),
      joined: sortGuilds(joined, 'recent'),
    },
  };
});

// ---------------------------------------------------------------------------
// Individual community page
// ---------------------------------------------------------------------------
export const getInkwell = publicFn({
  method: 'GET',
  description: 'Returns one Inkwell with leadership, member preview, pinned posts, announcements, events, featured stories and the viewer’s permissions',
}).validator(z.object({ guildId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  const viewerId = context.user?.id ?? '';
  const guild = await loadGuild(data.guildId);
  const scope = viewerId ? await guildActor(viewerId, guild.id) : null;
  const supervisor = scope?.supervisor ?? false;
  const status = guild.guildStatus || 'Active';
  if (status !== 'Active' && !supervisor && guild.creatorUserId !== viewerId) throw new ZiteError('NOT_FOUND', 'That Inkwell is not available right now.');
  const admin = scope ? isGuildAdmin(scope.actor, guild, guild.id) : false;
  const moderator = scope ? isGuildModerator(scope.actor, guild.id) : false;
  const membership = scope?.membership;
  const activeMember = membership?.memberStatus === 'Active';

  const [leaders, mods, memberPreview, special, stories, reports] = await Promise.all([
    zite.guildMembers.findAll({ filters: { memberGuildId: guild.id, memberStatus: 'Active', memberRole: { in: ['Leader', 'Moderator'] } }, fields: ['memberUserId', 'memberRole'], limit: 50 }),
    zite.guildModerators.findAll({ filters: { moderatorGuildId: guild.id, moderatorActive: true }, fields: ['moderatorUserId'], limit: 50 }),
    zite.guildMembers.findAll({ filters: { memberGuildId: guild.id, memberStatus: 'Active' }, fields: ['memberUserId'], sort: [{ field: 'joinedAt', direction: 'desc' }], limit: 12 }),
    zite.guildHallPosts.findAll({ filters: { guildId: guild.id, postStatus: 'Published', postCategory: { in: ['Guild Announcement', 'Guild Event'] } }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 20 }),
    zite.stories.findAll({ filters: { storyStatus: 'Published' }, fields: ['storyTitle', 'author', 'coverImage', 'genres', 'totalChapterOpens'], sort: [{ field: 'totalChapterOpens', direction: 'desc' }], limit: 200 }).catch(() => ({ records: [] as any[] })),
    moderator
      ? zite.platformReports.findAll({ filters: { targetUrl: { contains: `inkwell=${guild.id}` }, status: { notIn: ['Resolved', 'Dismissed'] } }, sort: [{ field: 'reportReference', direction: 'desc' }], limit: 100 }).catch(() => ({ records: [] as any[] }))
      : Promise.resolve({ records: [] as any[] }),
  ]);
  const leadershipIds = [
    ...(guild.creatorUserId && !guild.creatorUserId.startsWith('inkrealm') ? [guild.creatorUserId] : []),
    ...leaders.records.map(r => String(r.memberUserId)),
    ...mods.records.map(r => String(r.moderatorUserId)),
  ];
  const directory = await directoryFor([...leadershipIds, ...memberPreview.records.map(r => String(r.memberUserId)), ...special.records.map(p => String(p.postAuthorUserId ?? ''))]);
  const roleOf = (uid: string) => uid === guild.creatorUserId ? 'Founder' : leaders.records.find(r => r.memberUserId === uid)?.memberRole === 'Leader' ? 'Leader' : 'Moderator';
  const category = String(guild.guildCategory || 'General').toLowerCase();
  const featuredStories = (stories.records as any[])
    .filter(s => category === 'general' || (Array.isArray(s.genres) ? s.genres : []).some((g: string) => String(g).toLowerCase().includes(category.split(/[ &]/)[0])))
    .slice(0, 6)
    .map(s => ({ id: s.id, title: s.storyTitle ?? 'Untitled', author: s.author ?? 'INKREALM Author', cover: s.coverImage?.[0]?.url ?? '', opens: Number(s.totalChapterOpens ?? 0) }));
  const postLite = (p: any) => ({ id: p.id, title: p.postTitle ?? '', content: p.postContent ?? '', author: directory.get(String(p.postAuthorUserId ?? ''))?.name ?? p.postAuthorName ?? 'INKREALM Member', createdAt: p.createdAt ?? '', eventDate: p.eventDate ?? null });

  return {
    guild: guildShape(guild),
    viewer: {
      signedIn: Boolean(viewerId),
      membership: membership ? { id: membership.id, role: membership.memberRole || 'Member', status: membership.memberStatus || 'Active', preferences: parseJson<{ notifications?: boolean; genres?: string[] }>(membership.memberPreferences, {}) } : null,
      canJoin: canJoinGuild(status) && !activeMember && membership?.memberStatus !== 'Suspended',
      canPost: Boolean(viewerId && (activeMember || admin)),
      canAnnounce: moderator,
      isAdmin: admin,
      isModerator: moderator,
      isSupervisor: supervisor,
      isCreator: Boolean(viewerId && guild.creatorUserId === viewerId),
      // Only the platform Owner/Co-owner may see and use the banner upload control.
      canManageInkwellBanner: scope ? canManageInkwellBanner(scope.access.roles) : false,
    },
    leadership: [...new Set(leadershipIds)].map(uid => ({ userId: uid, role: roleOf(uid), ...(directory.get(uid) ?? { name: 'INKREALM Member', memberId: null, image: '' }) })),
    memberPreview: memberPreview.records.map(r => ({ userId: String(r.memberUserId), ...(directory.get(String(r.memberUserId)) ?? { name: 'INKREALM Member', memberId: null, image: '' }) })),
    announcements: special.records.filter(p => p.postCategory === 'Guild Announcement').slice(0, 5).map(postLite),
    events: special.records.filter(p => p.postCategory === 'Guild Event').slice(0, 8).map(postLite),
    featuredStories,
    reports: reports.records.map((r: any) => ({ id: r.id, reference: r.reportReference ?? '', category: r.category ?? '', description: r.description ?? '', status: r.status ?? 'New', targetType: r.targetType ?? '', targetId: r.targetId ?? '' })),
  };
});

/** Paginated posts for one section of an Inkwell, with reaction and reply counts. */
export const listInkwellPosts = publicFn({
  method: 'GET',
  description: 'Lists one page of an Inkwell’s posts (discussions, announcements or events) with reactions and reply counts',
}).validator(z.object({
  guildId: z.string().min(1),
  section: z.enum(['discussions', 'announcements', 'events', 'all']).default('discussions'),
  search: z.string().trim().max(120).default(''),
  offset: z.number().int().min(0).default(0),
}))
.handler(async ({ data, context }) => {
  const viewerId = context.user?.id ?? '';
  const guild = await loadGuild(data.guildId);
  const scope = viewerId ? await guildActor(viewerId, guild.id) : null;
  const moderator = scope ? isGuildModerator(scope.actor, guild.id) : false;
  const categoryFilter = data.section === 'announcements' ? 'Guild Announcement' : data.section === 'events' ? 'Guild Event' : data.section === 'discussions' ? { notIn: ['Guild Announcement', 'Guild Event'] } : undefined;
  const filters: Record<string, unknown> = { guildId: guild.id, postStatus: moderator ? { in: ['Published', 'Hidden'] } : 'Published' };
  if (categoryFilter) filters.postCategory = categoryFilter;
  if (data.search) filters.postTitle = { contains: data.search };
  const page = await zite.guildHallPosts.findAll({
    filters: filters as any,
    sort: [{ field: 'postPinned', direction: 'desc' }, { field: 'createdAt', direction: 'desc' }],
    offset: data.offset,
    limit: PAGE,
  });
  const ids = page.records.map(p => p.id);
  const [reactions, replies, directory] = await Promise.all([
    ids.length ? findAllRows<any>(zite.guildPostReactions, { filters: { reactionTargetId: { in: ids }, reactionTargetType: 'Post' }, fields: ['reactionTargetId', 'reactionType', 'reactionUserId'] }) : Promise.resolve([]),
    ids.length ? findAllRows<any>(zite.guildHallReplies, { filters: { replyPostId: { in: ids }, replyStatus: 'Visible' }, fields: ['replyPostId'] }) : Promise.resolve([]),
    directoryFor(page.records.map(p => String(p.postAuthorUserId ?? ''))),
  ]);
  return {
    hasMore: page.hasMore,
    nextOffset: data.offset + page.records.length,
    posts: page.records.map(p => {
      const mine = reactions.filter(r => r.reactionTargetId === p.id);
      const counts: Record<string, number> = {};
      for (const r of mine) counts[r.reactionType] = (counts[r.reactionType] ?? 0) + 1;
      const info = directory.get(String(p.postAuthorUserId ?? ''));
      return {
        id: p.id,
        title: p.postTitle ?? '',
        content: p.postContent ?? '',
        category: p.postCategory ?? 'Guild Discussion',
        authorId: p.postAuthorUserId ?? '',
        author: info?.name ?? p.postAuthorName ?? 'INKREALM Member',
        authorImage: info?.image ?? '',
        authorMemberId: info?.memberId ?? null,
        image: p.postImage?.[0]?.url ?? '',
        pinned: Boolean(p.postPinned),
        hidden: p.postStatus === 'Hidden',
        eventDate: p.eventDate ?? null,
        createdAt: p.createdAt ?? '',
        edited: Boolean(p.postUpdatedAt && p.createdAt && new Date(p.postUpdatedAt).getTime() - new Date(p.createdAt).getTime() > 60_000),
        reactions: counts,
        myReaction: mine.find(r => r.reactionUserId === viewerId)?.reactionType ?? null,
        replyCount: replies.filter(r => r.replyPostId === p.id).length,
        canEdit: Boolean(viewerId && p.postAuthorUserId === viewerId),
        canModerate: moderator,
      };
    }),
  };
});

export const listInkwellMembers = publicFn({
  method: 'GET',
  description: 'Lists one page of an Inkwell’s active members with their community role',
}).validator(z.object({ guildId: z.string().min(1), offset: z.number().int().min(0).default(0) }))
.handler(async ({ data, context }) => {
  const guild = await loadGuild(data.guildId);
  const scope = context.user ? await guildActor(context.user.id, guild.id) : null;
  const admin = scope ? isGuildAdmin(scope.actor, guild, guild.id) : false;
  const page = await zite.guildMembers.findAll({
    filters: { memberGuildId: guild.id, memberStatus: admin ? { in: ['Active', 'Suspended'] } : 'Active' },
    fields: ['memberUserId', 'memberRole', 'memberStatus', 'joinedAt'],
    sort: [{ field: 'joinedAt', direction: 'asc' }],
    offset: data.offset,
    limit: MEMBER_PAGE,
  });
  const directory = await directoryFor(page.records.map(m => String(m.memberUserId)));
  return {
    canManage: admin,
    canTransfer: scope ? canTransferGuildLeadership(scope.actor, guild, guild.id) : false,
    hasMore: page.hasMore,
    nextOffset: data.offset + page.records.length,
    members: page.records.map(m => ({
      membershipId: m.id,
      userId: String(m.memberUserId),
      role: String(m.memberUserId) === guild.creatorUserId ? 'Founder' : m.memberRole || 'Member',
      status: m.memberStatus || 'Active',
      joinedAt: m.joinedAt ?? '',
      ...(directory.get(String(m.memberUserId)) ?? { name: 'INKREALM Member', memberId: null, image: '' }),
    })),
  };
});

// ---------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------
export const joinGuild = signedInFn({
  method: 'POST',
  description: 'Joins an Inkwell with optional introduction answers and interests (one membership per reader)',
}).validator(z.object({
  guildId: z.string().min(1),
  answers: z.array(z.object({ question: z.string().trim().max(200), answer: z.string().trim().max(1000) })).max(10).default([]),
  preferences: z.object({ notifications: z.boolean().default(true), genres: z.array(z.string().trim().min(1).max(60)).max(10).default([]) }).default({ notifications: true, genres: [] }),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  if (!canJoinGuild(guild.guildStatus)) throw new ZiteError('FORBIDDEN', 'This Inkwell is not accepting members right now.');
  const key = membershipKey(guild.id, context.user.id);
  const existing = await zite.guildMembers.findOne({ filters: { membershipKey: key } });
  if (existing?.memberStatus === 'Active') return { joined: true, alreadyMember: true };
  if (existing?.memberStatus === 'Suspended') throw new ZiteError('FORBIDDEN', 'Your membership in this Inkwell is suspended. Contact its moderators.');
  // Upsert on the membership key: repeated clicks can never create a second membership row.
  await zite.guildMembers.bulkCreate({
    matchOn: ['membershipKey'],
    records: [{
      membershipKey: key, memberGuildId: guild.id, memberUserId: context.user.id, memberRole: 'Member', memberStatus: 'Active',
      interestAnswers: JSON.stringify(data.answers.filter(a => a.answer)), memberPreferences: JSON.stringify(data.preferences), joinedAt: nowIso(), lastActiveAt: nowIso(),
    }] as any,
  });
  await refreshGuildCounts(guild.id);
  if (guild.creatorUserId && guild.creatorUserId !== context.user.id) {
    await notifyMember(guild.id, guild.creatorUserId, 'A new member joined your Inkwell', `${publicAccountName(context.user.name, 'An INKREALM reader')} joined ${guild.guildName ?? 'your Inkwell'}.`);
  }
  return { joined: true, alreadyMember: false };
});

export const leaveGuild = signedInFn({
  method: 'POST',
  description: 'Leaves an Inkwell',
}).validator(z.object({ guildId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  if (guild.creatorUserId === context.user.id) throw new ZiteError('FORBIDDEN', 'Founders cannot leave their own Inkwell. Transfer leadership first, or ask platform staff to reassign it.');
  const existing = await zite.guildMembers.findOne({ filters: { membershipKey: membershipKey(guild.id, context.user.id) } });
  if (!existing || existing.memberStatus !== 'Active') return { left: true };
  await zite.guildMembers.update({ id: existing.id, record: { memberStatus: 'Removed', memberRole: 'Member', lastActiveAt: nowIso() } as any });
  const mod = await zite.guildModerators.findOne({ filters: { moderatorGuildId: guild.id, moderatorUserId: context.user.id, moderatorActive: true } });
  if (mod) await zite.guildModerators.update({ id: mod.id, record: { moderatorActive: false } as any });
  await refreshGuildCounts(guild.id);
  return { left: true };
});

export const updateGuildPreferences = signedInFn({
  method: 'POST',
  description: 'Updates a member’s introduction answers, interests and notification preference inside an Inkwell',
}).validator(z.object({
  guildId: z.string().min(1),
  answers: z.array(z.object({ question: z.string().trim().max(200), answer: z.string().trim().max(1000) })).max(10).optional(),
  preferences: z.object({ notifications: z.boolean(), genres: z.array(z.string().trim().min(1).max(60)).max(10) }).optional(),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const existing = await zite.guildMembers.findOne({ filters: { membershipKey: membershipKey(data.guildId, context.user.id) } });
  if (!existing || existing.memberStatus !== 'Active') throw new ZiteError('NOT_FOUND', 'Join this Inkwell before updating your preferences.');
  const record: Record<string, unknown> = { lastActiveAt: nowIso() };
  if (data.answers) record.interestAnswers = JSON.stringify(data.answers);
  if (data.preferences) record.memberPreferences = JSON.stringify(data.preferences);
  await zite.guildMembers.update({ id: existing.id, record: record as any });
  return { saved: true };
});

// ---------------------------------------------------------------------------
// Create an Inkwell — 10 InkDrops, charged once, only when creation succeeds
// ---------------------------------------------------------------------------
export const getGuildCreationQuote = signedInFn({
  method: 'GET',
  description: 'Returns the InkDrops cost to create an Inkwell and the signed-in reader’s verified balance',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const profile = await profileForEmail(String(context.user.email ?? '').trim());
  const balance = readInkDropsBalance(profile?.inkDropsBalance);
  const spend = checkInkDropsSpend(balance, GUILD_CREATION_COST_INKDROPS);
  const access = await communityAccess(context.user.id).catch(() => null);
  return {
    cost: GUILD_CREATION_COST_INKDROPS,
    balance: balance ?? 0,
    // The banner upload control is shown in the create flow only to these roles.
    canManageInkwellBanner: access ? canManageInkwellBanner(access.roles) : false,
    hasProfile: Boolean(profile),
    canAfford: spend.ok,
    message: !profile ? 'Complete your member profile before creating an Inkwell.' : spend.ok ? `You have ${balance} InkDrops.` : spend.message,
  };
});

export const createMemberGuild = signedInFn({
  method: 'POST',
  description: 'Creates a reader Inkwell with its own banner and emblem for 10 InkDrops, deducted once and recorded in the InkDrops ledger',
}).validator(z.object({
  name: z.string().trim().min(3).max(80),
  category: categoryEnum.default('General'),
  description: z.string().trim().min(10).max(2000),
  rules: z.string().trim().max(4000).default(''),
  banner: z.string().max(2000).optional(),
  bannerFocalX: focal.default(50),
  bannerFocalY: focal.default(50),
  emblem: z.string().max(2000).optional(),
  introQuestions: z.array(z.string().trim().min(3).max(200)).max(5).default([]),
  requestKey: z.string().trim().min(8).max(120),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const userId = context.user.id;
  const key = guildCreationIdempotencyKey(userId, data.requestKey);

  return inkDropsSpendMutex.runExclusive(async () => {
    // Idempotent replay: a retried submission returns the original Inkwell and never charges again.
    const prior = await zite.inkDropsTransactions.findOne({ filters: { idempotencyKey: key } });
    if (prior) return { created: true, idempotentReplay: true, guildId: prior.referenceGuildId ?? null, charged: 0, balance: Number(prior.transactionBalanceAfter ?? 0) };

    const profile = await profileForEmail(String(context.user.email ?? '').trim());
    if (!profile) throw new ZiteError('BAD_REQUEST', 'Complete your member profile before creating an Inkwell.');
    const spendCheck = checkInkDropsSpend(readInkDropsBalance(profile.inkDropsBalance), GUILD_CREATION_COST_INKDROPS);
    if (!spendCheck.ok) throw new ZiteError('FORBIDDEN', spendCheck.message);
    const clash = await zite.guilds.findOne({ filters: { guildName: data.name }, fields: ['id'] });
    if (clash) throw new ZiteError('CONFLICT', 'An Inkwell with that name already exists. Choose another name.');
    // Only the platform Owner/Co-owner may set an Inkwell banner — checked
    // before charging so a rejected banner never deducts InkDrops.
    if (data.banner) {
      const access = await communityAccess(userId);
      requireAccess(access.canManageInkwellBanner, 'Only the platform Owner and Co-owner can upload an Inkwell banner. Your Inkwell can be created without one.');
    }
    // Verify images BEFORE charging: an invalid upload fails with nothing deducted.
    const banner = data.banner ? await verifyImageAsset(data.banner, 'banner', 'new') : null;
    const emblem = data.emblem ? await verifyImageAsset(data.emblem, 'emblem', 'new') : null;

    const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'inkwell';
    let guild: GuildRow;
    try {
      guild = await zite.guilds.create({ record: {
        guildName: data.name, guildSlug: `${slug}-${Math.random().toString(36).slice(2, 7)}`, guildCategory: data.category,
        guildDescription: data.description, guildRules: data.rules, guildBanner: banner, bannerFocalX: data.bannerFocalX, bannerFocalY: data.bannerFocalY,
        guildEmblem: emblem, guildStatus: 'Active', guildOfficial: false, guildFeatured: false, creatorUserId: userId, memberCount: 1, postCount: 0,
        introQuestions: JSON.stringify(data.introQuestions), lastActivityAt: nowIso(),
      } as any });
    } catch (error) {
      console.error('Inkwell creation failed before charging', error);
      throw new ZiteError('CONFLICT', 'Your Inkwell could not be created. No InkDrops were deducted — please try again.');
    }

    // The Inkwell exists — now charge. Any failure from here rolls the Inkwell back and refunds.
    let spend: Awaited<ReturnType<typeof debitInkDrops>>;
    try {
      spend = await debitInkDrops(profile.id, GUILD_CREATION_COST_INKDROPS);
    } catch (error) {
      await zite.guilds.delete({ id: guild.id }).catch(e => console.error('Rollback of Inkwell failed', guild.id, e));
      throw error;
    }
    try {
      const entry = buildDebitEntry({ userId, amount: spend.amount, balanceBefore: spend.balanceBefore, balanceAfter: spend.balanceAfter, key, reason: `Created Inkwell "${data.name}"` });
      await zite.inkDropsTransactions.create({ record: {
        transactionReference: key, transactionUserId: userId, transactionAmount: entry.amount, transactionType: 'Debit',
        transactionReason: entry.reason, transactionBalanceAfter: entry.balanceAfter, idempotencyKey: key, referenceGuildId: guild.id,
      } as any });
      await zite.guildMembers.bulkCreate({ matchOn: ['membershipKey'], records: [{
        membershipKey: membershipKey(guild.id, userId), memberGuildId: guild.id, memberUserId: userId, memberRole: 'Leader', memberStatus: 'Active', joinedAt: nowIso(), lastActiveAt: nowIso(),
      }] as any });
      // Rename the stored assets to carry this Inkwell's real id.
      if (banner || emblem) {
        await zite.guilds.update({ id: guild.id, record: {
          ...(banner ? { guildBanner: [{ url: banner[0].url, filename: banner[0].filename.replace('-new-', `-${guild.id}-`) }] } : {}),
          ...(emblem ? { guildEmblem: [{ url: emblem[0].url, filename: emblem[0].filename.replace('-new-', `-${guild.id}-`) }] } : {}),
        } as any }).catch(() => undefined);
      }
    } catch (error) {
      console.error('Inkwell finalisation failed; refunding', error);
      await refundInkDrops(profile.id, spend.amount);
      await zite.guilds.delete({ id: guild.id }).catch(() => undefined);
      throw new ZiteError('CONFLICT', 'Your Inkwell could not be finished, so no InkDrops were deducted. Please try again.');
    }
    await auditGuild(guild.id, 'Inkwell created', `${data.name}; charged ${spend.amount} InkDrops`, userId);
    return { created: true, idempotentReplay: false, guildId: guild.id, charged: spend.amount, balance: spend.balanceAfter };
  });
});

export const getMyInkDropsLedger = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in member’s real InkDrops balance and transaction history',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const profile = await profileForEmail(String(context.user.email ?? '').trim());
  const balance = readInkDropsBalance(profile?.inkDropsBalance);
  const rows = await zite.inkDropsTransactions.findAll({ filters: { transactionUserId: context.user.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 100 });
  return {
    balance: balance ?? 0,
    hasBalance: balance !== null,
    ledgerSynced: true as boolean,
    transactions: rows.records.map(t => ({ id: t.id, reference: t.transactionReference ?? '', amount: Number(t.transactionAmount ?? 0), type: t.transactionType ?? 'Debit', reason: t.transactionReason ?? '', balanceAfter: t.transactionBalanceAfter ?? null, createdAt: t.createdAt ?? '' })),
  };
});

// ---------------------------------------------------------------------------
// Posts, replies, reactions, reports
// ---------------------------------------------------------------------------
async function postInGuild(postId: string) {
  const post = await zite.guildHallPosts.findOne({ id: postId });
  if (!post || !post.guildId) throw new ZiteError('NOT_FOUND', 'That post is not available.');
  return post;
}

export const createGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Publishes a post in an Inkwell (members); announcements and events are for Inkwell moderators',
}).validator(z.object({
  guildId: z.string().min(1),
  title: z.string().trim().min(2).max(180),
  content: z.string().trim().min(1).max(8000),
  category: z.enum(POST_CATEGORIES).default('Guild Discussion'),
  eventDate: z.string().datetime().optional(),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  if (!canJoinGuild(guild.guildStatus)) throw new ZiteError('FORBIDDEN', 'This Inkwell is not open for new posts right now.');
  const { actor, membership } = await guildActor(context.user.id, guild.id);
  const admin = isGuildAdmin(actor, guild, guild.id);
  if (!(membership?.memberStatus === 'Active' || admin)) throw new ZiteError('FORBIDDEN', 'Join this Inkwell before posting.');
  const announcing = data.category === 'Guild Announcement' || data.category === 'Guild Event';
  if (announcing && !isGuildModerator(actor, guild.id)) throw new ZiteError('FORBIDDEN', 'Only this Inkwell’s leaders and moderators can publish announcements and events.');
  if (data.category === 'Guild Event' && !data.eventDate) throw new ZiteError('BAD_REQUEST', 'Events need a date and time.');
  const created = await zite.guildHallPosts.create({ record: {
    postTitle: data.title, postContent: data.content, postAuthorUserId: context.user.id, postAuthorName: publicAccountName(context.user.name, 'INKREALM Member'),
    postCategory: data.category, postStatus: 'Published', guildId: guild.id, postPinned: false, postUpdatedAt: nowIso(), eventDate: data.eventDate ?? null,
  } as any });
  await refreshGuildCounts(guild.id);
  if (announcing) {
    const label = data.category === 'Guild Event' ? 'New event' : 'New announcement';
    await notifyGuildMembers(guild.id, context.user.id, `${label} in ${guild.guildName ?? 'your Inkwell'}`, data.title);
  }
  return { created: true, id: created.id };
});

export const updateGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Edits an Inkwell post (its author) or pins/unpins it (Inkwell moderators)',
}).validator(z.object({ postId: z.string().min(1), title: z.string().trim().min(2).max(180).optional(), content: z.string().trim().min(1).max(8000).optional(), pinned: z.boolean().optional() }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const post = await postInGuild(data.postId);
  const { actor } = await guildActor(context.user.id, post.guildId!);
  const moderator = isGuildModerator(actor, post.guildId!);
  const author = post.postAuthorUserId === context.user.id;
  if (data.pinned !== undefined && !moderator) throw new ZiteError('FORBIDDEN', 'Only Inkwell moderators can pin posts.');
  if ((data.title !== undefined || data.content !== undefined) && !author) throw new ZiteError('FORBIDDEN', 'You can only edit your own posts.');
  const record: Record<string, unknown> = {};
  if (data.title !== undefined) record.postTitle = data.title;
  if (data.content !== undefined) record.postContent = data.content;
  if (data.title !== undefined || data.content !== undefined) record.postUpdatedAt = nowIso();
  if (data.pinned !== undefined) record.postPinned = data.pinned;
  await zite.guildHallPosts.update({ id: post.id, record: record as any });
  return { saved: true };
});

export const deleteGuildFeedPost = signedInFn({
  method: 'POST',
  description: 'Deletes an Inkwell post (its author or Inkwell moderators)',
}).validator(z.object({ postId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const post = await postInGuild(data.postId);
  const { actor } = await guildActor(context.user.id, post.guildId!);
  const moderator = isGuildModerator(actor, post.guildId!);
  if (post.postAuthorUserId !== context.user.id && !moderator) throw new ZiteError('FORBIDDEN', 'You can only delete your own posts.');
  await zite.guildHallPosts.delete({ id: post.id });
  if (moderator && post.postAuthorUserId !== context.user.id) await auditGuild(post.guildId!, 'Inkwell post removed by moderator', `Post ${post.id}: ${post.postTitle ?? ''}`, context.user.id);
  await refreshGuildCounts(post.guildId!);
  return { deleted: true };
});

export const listGuildFeedReplies = publicFn({
  method: 'GET',
  description: 'Lists visible replies to an Inkwell post with reactions, threaded by parent reply',
}).validator(z.object({ postId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  const viewerId = context.user?.id ?? '';
  const post = await postInGuild(data.postId);
  if (post.postStatus !== 'Published') return { replies: [] };
  const rows = await zite.guildHallReplies.findAll({ filters: { replyPostId: post.id, replyStatus: 'Visible' }, sort: [{ field: 'createdAt', direction: 'asc' }], limit: 300 });
  const ids = rows.records.map(r => r.id);
  const [reactions, directory, scope] = await Promise.all([
    ids.length ? findAllRows<any>(zite.guildPostReactions, { filters: { reactionTargetId: { in: ids }, reactionTargetType: 'Reply' }, fields: ['reactionTargetId', 'reactionType', 'reactionUserId'] }) : Promise.resolve([]),
    directoryFor(rows.records.map(r => String(r.replyAuthorUserId ?? ''))),
    viewerId ? guildActor(viewerId, post.guildId!) : Promise.resolve(null),
  ]);
  const moderator = scope ? isGuildModerator(scope.actor, post.guildId!) : false;
  return {
    replies: rows.records.map(r => {
      const mine = reactions.filter(x => x.reactionTargetId === r.id);
      const counts: Record<string, number> = {};
      for (const x of mine) counts[x.reactionType] = (counts[x.reactionType] ?? 0) + 1;
      const info = directory.get(String(r.replyAuthorUserId ?? ''));
      return {
        id: r.id, content: r.replyContent ?? '', authorId: r.replyAuthorUserId ?? '', author: info?.name ?? r.replyAuthorName ?? 'INKREALM Member', authorImage: info?.image ?? '',
        parentReplyId: r.parentReplyId || null, createdAt: r.createdAt ?? '', reactions: counts, myReaction: mine.find(x => x.reactionUserId === viewerId)?.reactionType ?? null,
        canDelete: Boolean(viewerId && (r.replyAuthorUserId === viewerId || moderator)),
      };
    }),
  };
});

export const createGuildFeedReply = signedInFn({
  method: 'POST',
  description: 'Replies to an Inkwell post or to another reply on the same post',
}).validator(z.object({ postId: z.string().min(1), content: z.string().trim().min(1).max(4000), parentReplyId: z.string().optional() }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const post = await postInGuild(data.postId);
  if (post.postStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'That post is not available.');
  const { actor, membership } = await guildActor(context.user.id, post.guildId!);
  if (!(membership?.memberStatus === 'Active' || isGuildModerator(actor, post.guildId!))) throw new ZiteError('FORBIDDEN', 'Join this Inkwell before replying.');
  let parentAuthor = '';
  if (data.parentReplyId) {
    const parent = await zite.guildHallReplies.findOne({ id: data.parentReplyId });
    if (!parent || parent.replyPostId !== post.id || parent.replyStatus !== 'Visible') throw new ZiteError('BAD_REQUEST', 'The reply you are answering is not on this post.');
    parentAuthor = parent.replyAuthorUserId ?? '';
  }
  const created = await zite.guildHallReplies.create({ record: {
    replyContent: data.content, replyPostId: post.id, replyAuthorUserId: context.user.id, replyAuthorName: publicAccountName(context.user.name, 'INKREALM Member'),
    replyStatus: 'Visible', parentReplyId: data.parentReplyId ?? null, replyGuildId: post.guildId,
  } as any });
  const who = publicAccountName(context.user.name, 'A reader');
  const targets = new Set([post.postAuthorUserId ?? '', parentAuthor].filter(uid => uid && uid !== context.user.id));
  for (const uid of targets) await notifyMember(post.guildId!, uid, 'New reply in your Inkwell thread', `${who} replied to “${post.postTitle ?? 'a post'}”.`);
  return { created: true, id: created.id };
});

export const deleteGuildFeedReply = signedInFn({
  method: 'POST',
  description: 'Removes an Inkwell reply (its author or Inkwell moderators)',
}).validator(z.object({ replyId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const reply = await zite.guildHallReplies.findOne({ id: data.replyId });
  if (!reply) throw new ZiteError('NOT_FOUND', 'That reply no longer exists.');
  const post = await postInGuild(String(reply.replyPostId ?? ''));
  const { actor } = await guildActor(context.user.id, post.guildId!);
  if (reply.replyAuthorUserId !== context.user.id && !isGuildModerator(actor, post.guildId!)) throw new ZiteError('FORBIDDEN', 'You can only remove your own replies.');
  // Hide instead of delete so threaded children keep a valid parent.
  await zite.guildHallReplies.update({ id: reply.id, record: { replyStatus: 'Hidden' } as any });
  return { deleted: true };
});

export const reactToGuildContent = signedInFn({
  method: 'POST',
  description: 'Sets, changes or removes the reader’s single reaction on an Inkwell post or reply',
}).validator(z.object({ targetId: z.string().min(1), targetType: z.enum(['Post', 'Reply']), reaction: z.enum(REACTIONS) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  let guildId = '';
  let authorId = '';
  let title = '';
  if (data.targetType === 'Post') {
    const post = await postInGuild(data.targetId);
    if (post.postStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'That post is not available.');
    guildId = post.guildId!; authorId = post.postAuthorUserId ?? ''; title = post.postTitle ?? '';
  } else {
    const reply = await zite.guildHallReplies.findOne({ id: data.targetId });
    if (!reply || reply.replyStatus !== 'Visible') throw new ZiteError('NOT_FOUND', 'That reply is not available.');
    const post = await postInGuild(String(reply.replyPostId ?? ''));
    guildId = post.guildId!; authorId = reply.replyAuthorUserId ?? ''; title = post.postTitle ?? '';
  }
  const { actor, membership } = await guildActor(context.user.id, guildId);
  if (!(membership?.memberStatus === 'Active' || isGuildModerator(actor, guildId))) throw new ZiteError('FORBIDDEN', 'Join this Inkwell to react.');
  const key = `${data.targetType}:${data.targetId}:${context.user.id}`;
  const existing = await zite.guildPostReactions.findOne({ filters: { reactionKey: key } });
  if (existing?.reactionType === data.reaction) {
    await zite.guildPostReactions.delete({ id: existing.id });
    return { reacted: false, reaction: null };
  }
  await zite.guildPostReactions.bulkCreate({ matchOn: ['reactionKey'], records: [{
    reactionKey: key, reactionTargetId: data.targetId, reactionTargetType: data.targetType, reactionUserId: context.user.id, reactionType: data.reaction, reactionGuildId: guildId,
  }] as any });
  if (!existing && authorId && authorId !== context.user.id) {
    await notifyMember(guildId, authorId, 'Someone reacted in your Inkwell', `${publicAccountName(context.user.name, 'A reader')} reacted “${data.reaction}” to your ${data.targetType === 'Post' ? 'post' : 'reply'} in “${title}”.`);
  }
  return { reacted: true, reaction: data.reaction };
});

export const reportGuildContent = signedInFn({
  method: 'POST',
  description: 'Reports an Inkwell, post or reply to its moderators and platform staff (stored in Platform Reports)',
}).validator(z.object({
  guildId: z.string().min(1),
  targetType: z.enum(['Guild', 'Guild Post', 'Guild Reply']),
  targetId: z.string().min(1),
  category: z.enum(['Harassment', 'Bullying', 'Threats', 'Hate or discrimination', 'Impersonation', 'Spam', 'Inappropriate content', 'Other']),
  description: z.string().trim().min(5).max(2000),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  let reportedUserId: string | null = guild.creatorUserId?.startsWith('inkrealm') ? null : guild.creatorUserId ?? null;
  if (data.targetType === 'Guild Post') {
    const post = await postInGuild(data.targetId);
    if (post.guildId !== guild.id) throw new ZiteError('BAD_REQUEST', 'That post is not in this Inkwell.');
    reportedUserId = post.postAuthorUserId ?? null;
  } else if (data.targetType === 'Guild Reply') {
    const reply = await zite.guildHallReplies.findOne({ id: data.targetId });
    if (!reply || reply.replyGuildId !== guild.id) throw new ZiteError('BAD_REQUEST', 'That reply is not in this Inkwell.');
    reportedUserId = reply.replyAuthorUserId ?? null;
  } else if (data.targetId !== guild.id) {
    throw new ZiteError('BAD_REQUEST', 'Report target does not match this Inkwell.');
  }
  if (reportedUserId === context.user.id) throw new ZiteError('BAD_REQUEST', 'You cannot report your own content.');
  const duplicate = await zite.platformReports.findOne({ filters: { reporterUserId: context.user.id, targetId: data.targetId, status: { notIn: ['Resolved', 'Dismissed'] } }, fields: ['id'] });
  if (duplicate) return { reported: true, duplicate: true };
  const reference = `IW-${Date.now().toString(36).toUpperCase()}`;
  await zite.platformReports.create({ record: {
    reportReference: reference, reporterUserId: context.user.id, reportedUserId, targetType: data.targetType, targetId: data.targetId,
    targetUrl: inkwellUrl(guild.id), category: data.category, description: data.description, status: 'New',
  } as any });
  return { reported: true, duplicate: false, reference };
});

// ---------------------------------------------------------------------------
// Inkwell management (leaders/moderators) — shared with Guild Hall Community
// ---------------------------------------------------------------------------
export const updateGuildSettings = signedInFn({
  method: 'POST',
  description: 'Updates an Inkwell’s name, category, description, rules and emblem (Inkwell admins or platform staff); banner fields are accepted only from the platform Owner/Co-owner (see updateInkwellBanner)',
}).validator(z.object({
  guildId: z.string().min(1),
  name: z.string().trim().min(3).max(80).optional(),
  category: categoryEnum.optional(),
  description: z.string().trim().max(2000).optional(),
  rules: z.string().trim().max(4000).optional(),
  banner: z.string().max(2000).optional(),
  removeBanner: z.boolean().optional(),
  bannerFocalX: focal.optional(),
  bannerFocalY: focal.optional(),
  emblem: z.string().max(2000).optional(),
  removeEmblem: z.boolean().optional(),
  introQuestions: z.array(z.string().trim().min(3).max(200)).max(5).optional(),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  const { actor, access } = await guildActor(context.user.id, guild.id);
  if (!isGuildAdmin(actor, guild, guild.id)) throw new ZiteError('FORBIDDEN', 'Only this Inkwell’s leaders, moderators or platform staff can change its settings.');
  // Banner artwork is Owner/Co-owner only. Guild founders/leaders, moderators
  // and staff holding `guild.manage_communities` may edit everything else here,
  // but any banner change (new image, removal, or a focal-point move) from
  // anyone else rejects the whole request before anything is written. A focal
  // value equal to the stored one is a no-op (older clients resend it with
  // emblem-only saves) and does not count as a banner change.
  const clampPct = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 50; };
  const touchesBanner = Boolean(data.banner) || data.removeBanner === true
    || (data.bannerFocalX !== undefined && data.bannerFocalX !== clampPct(guild.bannerFocalX))
    || (data.bannerFocalY !== undefined && data.bannerFocalY !== clampPct(guild.bannerFocalY));
  if (touchesBanner) requireAccess(access.canManageInkwellBanner, 'Only the platform Owner and Co-owner can change an Inkwell banner.');
  if (data.name && data.name.toLowerCase() !== String(guild.guildName ?? '').toLowerCase()) {
    const clash = await zite.guilds.findOne({ filters: { guildName: data.name }, fields: ['id'] });
    if (clash && clash.id !== guild.id) throw new ZiteError('CONFLICT', 'Another Inkwell already uses that name.');
  }
  const record: Record<string, unknown> = {};
  if (data.name !== undefined) record.guildName = data.name;
  if (data.category !== undefined) record.guildCategory = data.category;
  if (data.description !== undefined) record.guildDescription = data.description;
  if (data.rules !== undefined) record.guildRules = data.rules;
  if (data.introQuestions !== undefined) record.introQuestions = JSON.stringify(data.introQuestions);
  // Verified first; the current banner is only replaced once the new one passes.
  if (data.banner) record.guildBanner = await verifyImageAsset(data.banner, 'banner', guild.id);
  else if (data.removeBanner) record.guildBanner = [];
  if (data.bannerFocalX !== undefined) record.bannerFocalX = data.bannerFocalX;
  if (data.bannerFocalY !== undefined) record.bannerFocalY = data.bannerFocalY;
  if (data.emblem) record.guildEmblem = await verifyImageAsset(data.emblem, 'emblem', guild.id);
  else if (data.removeEmblem) record.guildEmblem = [];
  if (!Object.keys(record).length) return { saved: true };
  await zite.guilds.update({ id: guild.id, record: record as any });
  if (data.banner || data.removeBanner || data.emblem || data.removeEmblem) {
    await auditGuild(guild.id, 'Inkwell images changed', [data.banner && 'banner replaced', data.removeBanner && 'banner removed', data.emblem && 'emblem replaced', data.removeEmblem && 'emblem removed'].filter(Boolean).join(', '), context.user.id);
  }
  return { saved: true };
});

/**
 * Uploads, replaces, removes or repositions ONE Inkwell's banner.
 *
 * Platform Owner / Co-owner ONLY: not guild founders or Leaders, not scoped
 * moderators, and not staff holding `guild.manage_communities`. The uploaded
 * file is verified (Zite upload host, real image type, 5 MB limit) before
 * anything is written, the write is re-read and confirmed before success is
 * reported, and every change lands in the community audit trail. The banner
 * fields inside `updateGuildSettings` carry the same gate for older clients.
 */
export const updateInkwellBanner = signedInFn({
  method: 'POST',
  description: 'Uploads/replaces/removes an Inkwell banner with its focal point (platform Owner/Co-owner only)',
}).validator(z.object({
  guildId: z.string().min(1),
  banner: z.string().max(2000).optional(),
  removeBanner: z.boolean().optional(),
  bannerFocalX: focal.default(50),
  bannerFocalY: focal.default(50),
}))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.canManageInkwellBanner, 'Only the platform Owner and Co-owner can change an Inkwell banner.');
  const guild = await loadGuild(data.guildId);
  const record: Record<string, unknown> = { bannerFocalX: data.bannerFocalX, bannerFocalY: data.bannerFocalY };
  // Verified first; the current banner is only replaced once the new one passes.
  let expectedBannerUrl: string | null = null;
  if (data.banner) {
    const verified = await verifyImageAsset(data.banner, 'banner', guild.id);
    record.guildBanner = verified;
    expectedBannerUrl = verified[0]?.url ?? null;
  } else if (data.removeBanner) {
    record.guildBanner = [];
  }
  await zite.guilds.update({ id: guild.id, record: record as any });
  // Re-read and confirm what was actually saved before reporting success.
  const saved = guildShape(await loadGuild(guild.id));
  if (expectedBannerUrl !== null && saved.banner !== expectedBannerUrl) {
    throw new ZiteError('CONFLICT', 'The banner upload completed, but the saved Inkwell banner could not be confirmed. Please try again.');
  }
  if (data.removeBanner && !data.banner && saved.banner) {
    throw new ZiteError('CONFLICT', 'The banner could not be removed. Please try again.');
  }
  const action = data.banner ? 'Inkwell banner replaced' : data.removeBanner ? 'Inkwell banner removed' : 'Inkwell banner focal point changed';
  await auditGuild(guild.id, action, [data.banner && 'banner replaced', data.removeBanner && 'banner removed', `focal ${saved.bannerFocalX}%/${saved.bannerFocalY}%`].filter(Boolean).join(', '), context.user.id);
  return { saved: true, removed: Boolean(data.removeBanner && !data.banner), banner: saved.banner, bannerFocalX: saved.bannerFocalX, bannerFocalY: saved.bannerFocalY };
});

export const manageGuildMember = signedInFn({
  method: 'POST',
  description: 'Suspends, restores or removes an Inkwell member and changes their community role (Inkwell admins or platform staff)',
}).validator(z.object({ guildId: z.string().min(1), membershipId: z.string().min(1), action: z.enum(['Suspend', 'Restore', 'Remove', 'MakeModerator', 'RemoveModerator', 'MakeLeader']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  const { actor } = await guildActor(context.user.id, guild.id);
  if (!isGuildAdmin(actor, guild, guild.id)) throw new ZiteError('FORBIDDEN', 'Only this Inkwell’s leaders or platform staff can manage members.');
  if (data.action === 'MakeLeader' && !canTransferGuildLeadership(actor, guild, guild.id)) throw new ZiteError('FORBIDDEN', 'Only this Inkwell’s founder, leaders or platform staff can grant leadership.');
  const membership = await zite.guildMembers.findOne({ id: data.membershipId });
  if (!membership || membership.memberGuildId !== guild.id) throw new ZiteError('NOT_FOUND', 'That membership could not be found.');
  const memberUserId = String(membership.memberUserId ?? '');
  if (memberUserId === guild.creatorUserId && data.action !== 'MakeLeader') throw new ZiteError('FORBIDDEN', 'The Inkwell founder cannot be suspended, removed or demoted.');
  if (memberUserId === context.user.id) throw new ZiteError('BAD_REQUEST', 'You cannot change your own membership here.');
  if ((data.action === 'MakeLeader' || data.action === 'MakeModerator') && membership.memberStatus !== 'Active') throw new ZiteError('FORBIDDEN', 'Only an active member can be given a community role.');
  const setMod = async (active: boolean) => {
    const existing = await zite.guildModerators.findOne({ filters: { moderatorGuildId: guild.id, moderatorUserId: memberUserId } });
    if (existing) await zite.guildModerators.update({ id: existing.id, record: { moderatorActive: active, ...(active ? { assignedByUserId: context.user.id, assignedAt: nowIso() } : {}) } as any });
    else if (active) await zite.guildModerators.create({ record: { moderatorGuildId: guild.id, moderatorUserId: memberUserId, assignedByUserId: context.user.id, moderatorActive: true, assignedAt: nowIso() } as any });
  };
  if (data.action === 'Suspend') { await zite.guildMembers.update({ id: membership.id, record: { memberStatus: 'Suspended' } as any }); await setMod(false); }
  if (data.action === 'Restore') await zite.guildMembers.update({ id: membership.id, record: { memberStatus: 'Active' } as any });
  if (data.action === 'Remove') { await zite.guildMembers.update({ id: membership.id, record: { memberStatus: 'Removed', memberRole: 'Member' } as any }); await setMod(false); }
  if (data.action === 'MakeLeader') await zite.guildMembers.update({ id: membership.id, record: { memberRole: 'Leader' } as any });
  if (data.action === 'MakeModerator') { await setMod(true); await zite.guildMembers.update({ id: membership.id, record: { memberRole: 'Moderator' } as any }); }
  if (data.action === 'RemoveModerator') { await setMod(false); await zite.guildMembers.update({ id: membership.id, record: { memberRole: 'Member' } as any }); }
  await refreshGuildCounts(guild.id);
  await auditGuild(guild.id, `Inkwell member ${data.action}`, `Membership ${membership.id}`, context.user.id);
  const messages: Record<string, string> = {
    Suspend: 'Your membership has been suspended by the Inkwell’s moderators.', Restore: 'Your membership has been restored.', Remove: 'You have been removed from the Inkwell.',
    MakeModerator: 'You are now a moderator.', RemoveModerator: 'Your moderator role has ended.', MakeLeader: 'You are now a leader.',
  };
  await notifyMember(guild.id, memberUserId, `Update from ${guild.guildName ?? 'an Inkwell'}`, messages[data.action]);
  return { updated: true };
});

export const adminResolveGuildReport = signedInFn({
  method: 'POST',
  description: 'Resolves or dismisses an Inkwell content report (Inkwell moderators or platform staff)',
}).validator(z.object({ guildId: z.string().min(1), reportId: z.string().min(1), action: z.enum(['Resolve', 'Dismiss']), decision: z.string().trim().max(2000).default(''), hideTarget: z.boolean().default(false) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const guild = await loadGuild(data.guildId);
  const { actor } = await guildActor(context.user.id, guild.id);
  if (!isGuildModerator(actor, guild.id)) throw new ZiteError('FORBIDDEN', 'Only this Inkwell’s moderators or platform staff can review its reports.');
  const report = await zite.platformReports.findOne({ id: data.reportId });
  if (!report || !String(report.targetUrl ?? '').includes(`inkwell=${guild.id}`)) throw new ZiteError('NOT_FOUND', 'That report is not for this Inkwell.');
  await zite.platformReports.update({ id: report.id, record: { status: data.action === 'Resolve' ? 'Resolved' : 'Dismissed', decision: data.decision, assignedReviewerUserId: context.user.id, resolvedAt: nowIso() } as any });
  if (data.hideTarget && data.action === 'Resolve') {
    if (report.targetType === 'Guild Post') {
      const post = await zite.guildHallPosts.findOne({ id: String(report.targetId ?? '') });
      if (post?.guildId === guild.id) await zite.guildHallPosts.update({ id: post.id, record: { postStatus: 'Hidden' } as any });
    } else if (report.targetType === 'Guild Reply') {
      const reply = await zite.guildHallReplies.findOne({ id: String(report.targetId ?? '') });
      if (reply?.replyGuildId === guild.id) await zite.guildHallReplies.update({ id: reply.id, record: { replyStatus: 'Hidden' } as any });
    }
  }
  await auditGuild(guild.id, `Inkwell report ${data.action.toLowerCase()}d`, `Report ${data.reportId}: ${data.decision}`, context.user.id);
  if (report.reporterUserId) await notifyMember(guild.id, report.reporterUserId, 'Your report was reviewed', `Report ${report.reportReference ?? ''} in ${guild.guildName ?? 'an Inkwell'} was ${data.action === 'Resolve' ? 'resolved' : 'reviewed and closed'}.`);
  return { updated: true };
});

// ---------------------------------------------------------------------------
// Guild Hall Community (staff) — same records
// ---------------------------------------------------------------------------
export const listGuildsForSupervision = signedInFn({
  method: 'GET',
  description: 'Guild Hall Community directory: every Inkwell with banner, creator, members, status, moderators, reported content and activity',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.canView, 'Guild Hall Community is reserved for authorized staff.');
  const scope = access.moderateAll ? null : new Set(await assignedGuildIds(context.user.id));
  const [allRows, moderators, reports] = await Promise.all([
    findAllRows<GuildRow>(zite.guilds, {}),
    findAllRows<any>(zite.guildModerators, { filters: { moderatorActive: true }, fields: ['moderatorGuildId', 'moderatorUserId'] }),
    findAllRows<any>(zite.platformReports, { filters: { targetUrl: { contains: 'inkwell=' }, status: { notIn: ['Resolved', 'Dismissed'] } }, fields: ['targetUrl'] }),
  ]);
  const rows = scope ? allRows.filter(g => scope.has(g.id)) : allRows;
  const directory = await directoryFor([...rows.map(g => g.creatorUserId ?? ''), ...moderators.map(m => String(m.moderatorUserId))]);
  return {
    synced: true,
    access: { manageAll: access.manageAll, moderateAll: access.moderateAll, canAssignModerators: access.canAssignModerators, leadership: access.leadership, canManageInkwellBanner: access.canManageInkwellBanner },
    message: '',
    guilds: rows.map(g => {
      const shape = guildShape(g);
      const mods = moderators.filter(m => m.moderatorGuildId === g.id);
      return {
        ...shape,
        creatorName: shape.creatorUserId.startsWith('inkrealm') ? 'INKREALM Official' : directory.get(shape.creatorUserId)?.name ?? 'INKREALM Member',
        moderators: mods.map(m => ({ userId: String(m.moderatorUserId), name: directory.get(String(m.moderatorUserId))?.name ?? 'INKREALM Moderator', memberId: directory.get(String(m.moderatorUserId))?.memberId ?? null })),
        reportedContent: reports.filter(r => String(r.targetUrl ?? '').includes(`inkwell=${g.id}`)).length,
      };
    }),
  };
});

const officialGuildInput = z.object({
  name: z.string().trim().min(3).max(80),
  category: categoryEnum.default('General'),
  description: z.string().trim().min(10).max(2000),
  rules: z.string().trim().max(4000).default(''),
  banner: z.string().max(2000).optional(),
  emblem: z.string().max(2000).optional(),
});

export const adminCreateOfficialGuild = signedInFn({
  method: 'POST',
  description: 'Creates an official INKREALM Inkwell (Owner/Co-owner/Admin only, no InkDrops cost)',
}).validator(officialGuildInput)
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.manageAll, 'Creating official Inkwells requires community management permission.');
  if (data.banner) requireAccess(access.canManageInkwellBanner, 'Only the platform Owner and Co-owner can upload an Inkwell banner.');
  const clash = await zite.guilds.findOne({ filters: { guildName: data.name }, fields: ['id'] });
  if (clash) throw new ZiteError('CONFLICT', 'An Inkwell with that name already exists.');
  const banner = data.banner ? await verifyImageAsset(data.banner, 'banner', 'official') : [];
  const emblem = data.emblem ? await verifyImageAsset(data.emblem, 'emblem', 'official') : [];
  const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'inkwell';
  const created = await zite.guilds.create({ record: {
    guildName: data.name, guildSlug: slug, guildCategory: data.category, guildDescription: data.description, guildRules: data.rules,
    guildBanner: banner, guildEmblem: emblem, bannerFocalX: 50, bannerFocalY: 50, guildStatus: 'Active', guildOfficial: true, guildFeatured: false,
    creatorUserId: 'inkrealm-official', memberCount: 0, postCount: 0, lastActivityAt: nowIso(),
  } as any });
  await auditGuild(created.id, 'Official Inkwell created', data.name, context.user.id);
  return { created: true, id: created.id };
});

export const adminSetGuildStatus = signedInFn({
  method: 'POST',
  description: 'Suspends, restores or archives an Inkwell (Owner/Co-owner/Admin only)',
}).validator(z.object({ guildId: z.string().min(1), status: z.enum(['Active', 'Suspended', 'Archived']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  const guild = await loadGuild(data.guildId);
  const touchesArchive = data.status === 'Archived' || guild.guildStatus === 'Archived';
  requireAccess(touchesArchive ? access.manageAll : access.moderateAll, touchesArchive ? 'Archiving or un-archiving requires community management permission.' : 'Suspending or restoring Inkwells requires guild moderation permission.');
  if ((guild.guildStatus || 'Active') === data.status) return { updated: false, status: data.status };
  await zite.guilds.update({ id: guild.id, record: { guildStatus: data.status } as any });
  await auditGuild(guild.id, `Inkwell status set to ${data.status}`, String(guild.guildName ?? ''), context.user.id, { from: guild.guildStatus || 'Active', to: data.status });
  if (guild.creatorUserId) await notifyMember(guild.id, guild.creatorUserId, `Your Inkwell is now ${data.status}`, `Platform staff set ${guild.guildName ?? 'your Inkwell'} to ${data.status}.`);
  return { updated: true, status: data.status };
});

export const adminSetGuildFeatured = signedInFn({
  method: 'POST',
  description: 'Features or un-features an Inkwell on the discovery page (Owner/Co-owner/Admin only)',
}).validator(z.object({ guildId: z.string().min(1), featured: z.boolean() }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  requireAccess((await communityAccess(context.user.id)).manageAll, 'Featuring Inkwells requires community management permission.');
  const guild = await loadGuild(data.guildId);
  await zite.guilds.update({ id: guild.id, record: { guildFeatured: data.featured } as any });
  await auditGuild(guild.id, data.featured ? 'Inkwell featured' : 'Inkwell un-featured', String(guild.guildName ?? ''), context.user.id);
  return { updated: true };
});

export const adminAssignGuildModerator = signedInFn({
  method: 'POST',
  description: 'Assigns or removes a moderator scoped to one Inkwell (Owner/Co-owner/Admin only)',
}).validator(z.object({ guildId: z.string().min(1), userId: z.string().min(1), action: z.enum(['Assign', 'Remove']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  const guild = await loadGuild(data.guildId);
  const inScope = access.moderateAll || (await assignedGuildIds(context.user.id)).includes(guild.id);
  requireAccess(access.canAssignModerators && inScope, 'You can only assign moderators for Inkwells in your assigned scope.');
  if (data.userId === context.user.id && !access.leadership) throw new ZiteError('FORBIDDEN', 'You cannot change your own moderator assignment.');
  if (!(await findAuthUser(data.userId))) throw new ZiteError('NOT_FOUND', 'That member account does not exist.');
  const existing = await zite.guildModerators.findOne({ filters: { moderatorGuildId: guild.id, moderatorUserId: data.userId } });
  if (data.action === 'Assign') {
    if (existing) await zite.guildModerators.update({ id: existing.id, record: { moderatorActive: true, assignedByUserId: context.user.id, assignedAt: nowIso() } as any });
    else await zite.guildModerators.create({ record: { moderatorGuildId: guild.id, moderatorUserId: data.userId, assignedByUserId: context.user.id, moderatorActive: true, assignedAt: nowIso() } as any });
  } else if (existing) {
    await zite.guildModerators.update({ id: existing.id, record: { moderatorActive: false } as any });
  }
  await auditGuild(guild.id, `Inkwell moderator ${data.action}`, `User ${data.userId}`, context.user.id, { affectedUserId: data.userId });
  if (data.action === 'Assign') await notifyMember(guild.id, data.userId, `You are a moderator of ${guild.guildName ?? 'an Inkwell'}`, 'Platform staff assigned you as a moderator of this Inkwell.');
  return { updated: true };
});

export const getGuildModerationContext = signedInFn({
  method: 'GET',
  description: 'Returns the Inkwells a moderator can act on and, for platform staff, candidate moderators',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  const supervisor = access.moderateAll;
  const modRows = await zite.guildModerators.findAll({ filters: { moderatorUserId: context.user.id, moderatorActive: true }, fields: ['moderatorGuildId'], limit: 200 });
  const modIds = new Set(modRows.records.map(r => String(r.moderatorGuildId)));
  const rows = await findAllRows<GuildRow>(zite.guilds, {});
  const users = access.canAssignModerators ? (await zite.auth.findAllUsers({ appIds: ['9rjvb9rssf'], limit: 500 }).catch(() => ({ records: [] as any[] }))).records as any[] : [];
  return {
    synced: true,
    guilds: rows.filter(g => supervisor || modIds.has(g.id) || g.creatorUserId === context.user.id).map(guildShape),
    candidates: users.map(u => ({ id: String(u.id), name: publicAccountName(u.name, 'INKREALM Member'), memberId: null as string | null })),
  };
});
