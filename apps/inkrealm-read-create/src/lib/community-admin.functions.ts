/**
 * Admin Control Center — community administration.
 *
 * Operates on the SAME records as Inkwells (readers) and Guild Hall Community
 * (staff): Guilds, Guild Members, Guild Moderators, Guild Hall Posts/Replies,
 * Platform Reports, Moderation and Audit, InkDrops Transactions. Every function
 * resolves the caller's authority server-side from Platform Roles
 * (roles + granted permissions) via `communityAccess`.
 */
import { signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import { requireNotRestricted, findAuthUser } from './platform-core.server';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import {
  assignedGuildIds,
  auditGuild,
  communityAccess,
  directoryFor,
  guildShape,
  loadGuild,
  membershipKey,
  notifyMember,
  nowIso,
  refreshGuildCounts,
  requireAccess,
  type CommunityAccess,
} from './community.server';

const PAGE_SIZE = 20;
const OPEN_STATUSES = ['New', 'Under Investigation', 'Awaiting Review', 'Escalated'];

async function staffScope(userId: string) {
  await requireNotRestricted(userId);
  const access = await communityAccess(userId);
  requireAccess(access.canView, 'This area is reserved for authorized community staff.');
  const scopeIds = access.moderateAll ? null : await assignedGuildIds(userId);
  return { access, scopeIds };
}

function inScope(scopeIds: string[] | null, guildId: string) {
  return scopeIds === null || scopeIds.includes(guildId);
}

function guildIdFromUrl(url: unknown) {
  return /inkwell=([^&#]+)/.exec(String(url ?? ''))?.[1] ?? '';
}

const accessView = (a: CommunityAccess) => ({
  roles: a.roles,
  leadership: a.leadership,
  isOwner: a.isOwner,
  manageAll: a.manageAll,
  moderateAll: a.moderateAll,
  canReviewReports: a.canReviewReports,
  canEscalate: a.canEscalate,
  canManagePosts: a.canManagePosts,
  canAssignModerators: a.canAssignModerators,
  canViewAudit: a.canViewAudit,
  canViewInkDrops: a.canViewInkDrops,
  canManageInkwellBanner: a.canManageInkwellBanner,
});

export const getCommunityAdminAccess = signedInFn({
  method: 'GET',
  description: 'Returns what the signed-in staff member may do in community administration',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  return { canView: access.canView, ...accessView(access) };
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
export const getCommunityAdminOverview = signedInFn({
  method: 'GET',
  description: 'Community dashboard: totals by status, memberships, new communities, reports, growth and recent management activity',
}).handler(async ({ context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  const ids = scopeIds ?? [];
  const scoped = scopeIds !== null;
  // With an assigned scope, every statistic is limited to those Inkwells.
  const gFilter = scoped ? `WHERE g.id::text = ANY($1)` : '';
  const params = scoped ? [ids] : [];
  const sql = (query: string, p: unknown[] = params) => zite.sql({ query, params: p as any[] }).then(r => r.rows as any[]);
  const [totals, members, reports, growth, activity, modCount] = await Promise.all([
    sql(`SELECT COUNT(*) AS "total",
        COUNT(*) FILTER (WHERE COALESCE(g."guildStatus",'Active') = 'Active') AS "active",
        COUNT(*) FILTER (WHERE g."guildOfficial" = true) AS "official",
        COUNT(*) FILTER (WHERE g."guildStatus" = 'Suspended') AS "suspended",
        COUNT(*) FILTER (WHERE g."guildStatus" = 'Archived') AS "archived",
        COUNT(*) FILTER (WHERE g.created_at >= now() - interval '30 days') AS "new30"
      FROM "Guilds" g ${gFilter}`),
    sql(`SELECT COUNT(*) FILTER (WHERE m."memberStatus" = 'Active') AS "active", COUNT(*) AS "all"
      FROM "GuildMembers" m ${scoped ? `WHERE m."memberGuildId" = ANY($1)` : ''}`),
    sql(`SELECT r."status" AS status, r."targetUrl" AS url FROM "PlatformReports" r
      WHERE r."targetType" IN ('Guild','Guild Post','Guild Reply')`, []),
    sql(`SELECT to_char(date_trunc('week', g.created_at), 'YYYY-MM-DD') AS "week", COUNT(*) AS "count"
      FROM "Guilds" g WHERE g.created_at >= now() - interval '12 weeks' ${scoped ? `AND g.id::text = ANY($1)` : ''}
      GROUP BY 1 ORDER BY 1`),
    sql(`SELECT a.id, a."reasonAndEvidence" AS action, a."targetId" AS "guildId", a."reviewedBy" AS actor, a."caseType" AS "caseType", a.created_at AS "at"
      FROM "ModerationAndAudit" a WHERE a."targetType" = 'Guild' ${scoped ? `AND a."targetId" = ANY($1)` : ''}
      ORDER BY a.created_at DESC LIMIT 12`),
    sql(`SELECT COUNT(*) AS c FROM "ModerationAndAudit" a WHERE a."targetType" = 'Guild' AND a."caseType" = 'Community Report'
      AND a.created_at >= now() - interval '30 days' ${scoped ? `AND a."targetId" = ANY($1)` : ''}`),
  ]);
  const scopedReports = reports.filter(r => inScope(scopeIds, guildIdFromUrl(r.url)));
  const t = totals[0] ?? {};
  const directory = await directoryFor(activity.map(a => String(a.actor ?? '')));
  const guildNames = new Map<string, string>();
  const gids = [...new Set(activity.map(a => String(a.guildId ?? '')).filter(Boolean))];
  if (gids.length) {
    const rows = await zite.sql({ query: `SELECT id, "guildName" AS name FROM "Guilds" WHERE id::text = ANY($1)`, params: [gids] as any[] });
    for (const r of rows.rows as any[]) guildNames.set(String(r.id), String(r.name ?? ''));
  }
  return {
    access: accessView(access),
    scoped,
    stats: {
      total: Number(t.total ?? 0), active: Number(t.active ?? 0), official: Number(t.official ?? 0),
      suspended: Number(t.suspended ?? 0), archived: Number(t.archived ?? 0), newLast30Days: Number(t.new30 ?? 0),
      activeMemberships: Number(members[0]?.active ?? 0), allMemberships: Number(members[0]?.all ?? 0),
      pendingReports: scopedReports.filter(r => OPEN_STATUSES.includes(String(r.status ?? 'New')) || !r.status).length,
      resolvedReports: scopedReports.filter(r => ['Resolved', 'Dismissed'].includes(String(r.status ?? ''))).length,
      moderationActions30: Number(modCount[0]?.c ?? 0),
    },
    growth: growth.map(g => ({ week: String(g.week), count: Number(g.count) })),
    recentActivity: activity.map(a => ({
      id: String(a.id), action: String(a.action ?? ''), guildId: String(a.guildId ?? ''), guildName: guildNames.get(String(a.guildId ?? '')) ?? 'Deleted Inkwell',
      actorName: directory.get(String(a.actor ?? ''))?.name ?? 'INKREALM Staff', at: a.at ? String(a.at) : null,
    })),
  };
});

// ---------------------------------------------------------------------------
// Directory + detail
// ---------------------------------------------------------------------------
export const listCommunitiesAdmin = signedInFn({
  method: 'GET',
  description: 'Searchable, filterable, paginated community directory for the Admin Control Center',
}).validator(z.object({
  search: z.string().trim().max(120).default(''),
  status: z.enum(['All', 'Active', 'Suspended', 'Archived']).default('All'),
  category: z.string().max(60).default('All'),
  kind: z.enum(['All', 'Official', 'Member', 'Featured']).default('All'),
  sort: z.enum(['newest', 'members', 'activity', 'name']).default('newest'),
  page: z.number().int().min(0).max(500).default(0),
})).handler(async ({ data, context }) => {
  const { scopeIds } = await staffScope(context.user.id);
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (clause: string, value: unknown) => { params.push(value); where.push(clause.replace('?', `$${params.length}`)); };
  if (scopeIds) add('g.id::text = ANY(?)', scopeIds);
  if (data.search) { params.push(`%${data.search}%`); where.push(`(g."guildName" ILIKE $${params.length} OR g."guildDescription" ILIKE $${params.length})`); }
  if (data.status !== 'All') {
    if (data.status === 'Active') where.push(`COALESCE(g."guildStatus",'Active') = 'Active'`);
    else add('g."guildStatus" = ?', data.status);
  }
  if (data.category !== 'All' && (GUILD_CATEGORIES as readonly string[]).includes(data.category)) add('g."guildCategory" = ?', data.category);
  if (data.kind === 'Official') where.push('g."guildOfficial" = true');
  if (data.kind === 'Member') where.push('COALESCE(g."guildOfficial", false) = false');
  if (data.kind === 'Featured') where.push('g."guildFeatured" = true');
  const order = { newest: 'g.created_at DESC', members: 'g."memberCount" DESC NULLS LAST', activity: 'g."lastActivityAt" DESC NULLS LAST', name: 'g."guildName" ASC' }[data.sort];
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, count] = await Promise.all([
    zite.sql({ query: `SELECT g.id FROM "Guilds" g ${clause} ORDER BY ${order}, g.id LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`, params: params as any[] }),
    zite.sql({ query: `SELECT COUNT(*) AS c FROM "Guilds" g ${clause}`, params: params as any[] }),
  ]);
  const ids = (rows.rows as any[]).map(r => String(r.id));
  const records = ids.length ? (await zite.guilds.findAll({ filters: { id: { in: ids } } as any, limit: ids.length })).records : [];
  const byId = new Map(records.map(r => [r.id, r]));
  const creators = await directoryFor(records.map(r => r.creatorUserId ?? ''));
  return {
    total: Number((count.rows as any[])[0]?.c ?? 0),
    pageSize: PAGE_SIZE,
    communities: ids.map(id => byId.get(id)).filter(Boolean).map(g => {
      const shape = guildShape(g!);
      return { ...shape, creatorName: shape.creatorUserId.startsWith('inkrealm') ? 'INKREALM Official' : creators.get(shape.creatorUserId)?.name ?? 'INKREALM Member' };
    }),
  };
});

export const getCommunityAdminDetail = signedInFn({
  method: 'GET',
  description: 'One community for administration: details, leaders, moderators, members, recent discussions and report counts',
}).validator(z.object({ guildId: z.string().min(1), memberPage: z.number().int().min(0).max(500).default(0) }))
.handler(async ({ data, context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  const guild = await loadGuild(data.guildId);
  requireAccess(inScope(scopeIds, guild.id), 'This Inkwell is outside your assigned scope.');
  const [members, memberCount, mods, posts, reports] = await Promise.all([
    zite.guildMembers.findAll({ filters: { memberGuildId: guild.id }, sort: [{ field: 'joinedAt', direction: 'desc' }], limit: 30, offset: data.memberPage * 30 } as any),
    zite.sql({ query: `SELECT COUNT(*) FILTER (WHERE "memberStatus"='Active') AS a, COUNT(*) AS t FROM "GuildMembers" WHERE "memberGuildId" = $1`, params: [guild.id] }),
    zite.guildModerators.findAll({ filters: { moderatorGuildId: guild.id, moderatorActive: true }, limit: 100 }),
    zite.guildHallPosts.findAll({ filters: { guildId: guild.id }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 20, fields: ['postTitle', 'postContent', 'postAuthorUserId', 'postCategory', 'postStatus', 'postPinned', 'createdAt'] } as any),
    zite.sql({ query: `SELECT status, COUNT(*) AS c FROM "PlatformReports" WHERE "targetUrl" LIKE $1 GROUP BY 1`, params: [`%inkwell=${guild.id}%`] }),
  ]);
  const people = await directoryFor([
    guild.creatorUserId ?? '', ...members.records.map(m => m.memberUserId ?? ''), ...mods.records.map(m => m.moderatorUserId ?? ''), ...posts.records.map(p => p.postAuthorUserId ?? ''),
  ]);
  const name = (id?: string | null) => people.get(String(id ?? ''))?.name ?? 'INKREALM Member';
  const memberId = (id?: string | null) => people.get(String(id ?? ''))?.memberId ?? null;
  const shape = guildShape(guild);
  return {
    access: accessView(access),
    guild: { ...shape, creatorName: shape.creatorUserId.startsWith('inkrealm') ? 'INKREALM Official' : name(shape.creatorUserId) },
    memberTotals: { active: Number((memberCount.rows as any[])[0]?.a ?? 0), all: Number((memberCount.rows as any[])[0]?.t ?? 0) },
    members: members.records.map(m => ({ id: m.id, userId: String(m.memberUserId ?? ''), name: name(m.memberUserId), memberId: memberId(m.memberUserId), role: m.memberRole || 'Member', status: m.memberStatus || 'Active', joinedAt: m.joinedAt ?? null })),
    hasMoreMembers: Boolean((members as any).hasMore),
    moderators: mods.records.map(m => ({ userId: String(m.moderatorUserId ?? ''), name: name(m.moderatorUserId), memberId: memberId(m.moderatorUserId), assignedAt: m.assignedAt ?? null })),
    posts: posts.records.map(p => ({ id: p.id, title: p.postTitle ?? '', excerpt: String(p.postContent ?? '').slice(0, 220), author: name(p.postAuthorUserId), category: p.postCategory ?? '', status: p.postStatus || 'Published', pinned: Boolean(p.postPinned), createdAt: p.createdAt ?? null })),
    reports: (reports.rows as any[]).map(r => ({ status: String(r.status ?? 'New'), count: Number(r.c) })),
  };
});

// ---------------------------------------------------------------------------
// Editing, leadership, discussions
// ---------------------------------------------------------------------------
export const adminUpdateCommunity = signedInFn({
  method: 'POST',
  description: 'Edits a community’s name, category, description, rules and official status from the Admin Control Center',
}).validator(z.object({
  guildId: z.string().min(1),
  name: z.string().trim().min(3).max(80).optional(),
  category: z.enum(GUILD_CATEGORIES).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  rules: z.string().trim().max(4000).optional(),
  official: z.boolean().optional(),
})).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.manageAll, 'Editing communities requires community management permission.');
  if (data.official !== undefined) requireAccess(access.leadership, 'Only the Owner or Co-owner can change official status.');
  const guild = await loadGuild(data.guildId);
  if (data.name && data.name.toLowerCase() !== String(guild.guildName ?? '').toLowerCase()) {
    const clash = await zite.guilds.findOne({ filters: { guildName: data.name }, fields: ['id'] });
    if (clash && clash.id !== guild.id) throw new ZiteError('CONFLICT', 'Another Inkwell already uses that name.');
  }
  const record: Record<string, unknown> = {};
  const changes: string[] = [];
  const set = (key: string, field: string, value: unknown, prev: unknown) => { if (value !== undefined && value !== prev) { record[field] = value; changes.push(key); } };
  set('name', 'guildName', data.name, guild.guildName);
  set('category', 'guildCategory', data.category, guild.guildCategory);
  set('description', 'guildDescription', data.description, guild.guildDescription);
  set('rules', 'guildRules', data.rules, guild.guildRules);
  set('official', 'guildOfficial', data.official, Boolean(guild.guildOfficial));
  if (!changes.length) return { saved: false, changes };
  await zite.guilds.update({ id: guild.id, record: record as any });
  await auditGuild(guild.id, data.official !== undefined && changes.includes('official') ? `Official status ${data.official ? 'granted' : 'removed'}` : 'Inkwell details edited', changes.join(', '), context.user.id, { changes, previousName: guild.guildName ?? '' });
  return { saved: true, changes };
});

export const adminSetCommunityLeader = signedInFn({
  method: 'POST',
  description: 'Grants or revokes community leadership for a member (community management permission required)',
}).validator(z.object({ guildId: z.string().min(1), userId: z.string().min(1), action: z.enum(['Grant', 'Revoke']) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.manageAll, 'Managing community leaders requires community management permission.');
  if (data.userId === context.user.id && !access.leadership) throw new ZiteError('FORBIDDEN', 'You cannot change your own leadership.');
  const guild = await loadGuild(data.guildId);
  if (data.action === 'Revoke' && data.userId === guild.creatorUserId) throw new ZiteError('FORBIDDEN', 'The founder’s leadership cannot be revoked. Archive or suspend the Inkwell instead.');
  const membership = await zite.guildMembers.findOne({ filters: { membershipKey: membershipKey(guild.id, data.userId) } });
  if (data.action === 'Grant') {
    if (!(await findAuthUser(data.userId))) throw new ZiteError('NOT_FOUND', 'That member account does not exist.');
    if (membership && membership.memberStatus !== 'Active') throw new ZiteError('BAD_REQUEST', 'Restore this member before making them a leader.');
    await zite.guildMembers.bulkCreate({ matchOn: ['membershipKey'], records: [{ membershipKey: membershipKey(guild.id, data.userId), memberGuildId: guild.id, memberUserId: data.userId, memberRole: 'Leader', memberStatus: 'Active', ...(membership ? {} : { joinedAt: nowIso() }) }] as any });
  } else {
    if (!membership || membership.memberRole !== 'Leader') return { updated: false };
    await zite.guildMembers.update({ id: membership.id, record: { memberRole: 'Member' } as any });
  }
  await refreshGuildCounts(guild.id);
  await auditGuild(guild.id, `Leadership ${data.action === 'Grant' ? 'granted' : 'revoked'}`, `User ${data.userId}`, context.user.id, { affectedUserId: data.userId });
  await notifyMember(guild.id, data.userId, `Leadership update: ${guild.guildName ?? 'Inkwell'}`, data.action === 'Grant' ? 'Platform staff made you a leader of this Inkwell.' : 'Your leader role in this Inkwell has ended.');
  return { updated: true };
});

export const adminModerateCommunityPost = signedInFn({
  method: 'POST',
  description: 'Hides, restores, pins or unpins a community discussion post (guild post permission, within scope)',
}).validator(z.object({ postId: z.string().min(1), action: z.enum(['Hide', 'Restore', 'Pin', 'Unpin']), reason: z.string().trim().max(500).default('') }))
.handler(async ({ data, context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  requireAccess(access.canManagePosts, 'Managing discussions requires guild post permission.');
  const post = await zite.guildHallPosts.findOne({ id: data.postId });
  if (!post || !post.guildId) throw new ZiteError('NOT_FOUND', 'That community post no longer exists.');
  requireAccess(inScope(scopeIds, post.guildId), 'This post is in an Inkwell outside your assigned scope.');
  const record = data.action === 'Hide' ? { postStatus: 'Hidden' } : data.action === 'Restore' ? { postStatus: 'Published' } : { postPinned: data.action === 'Pin' };
  await zite.guildHallPosts.update({ id: post.id, record: record as any });
  if (data.action === 'Hide' || data.action === 'Restore') await refreshGuildCounts(post.guildId);
  await auditGuild(post.guildId, data.action === 'Hide' ? 'Content removed (post hidden)' : `Post ${data.action.toLowerCase()}d`, `${post.postTitle ?? ''}${data.reason ? ` — ${data.reason}` : ''}`, context.user.id, { postId: post.id, affectedUserId: post.postAuthorUserId ?? '' });
  return { updated: true };
});

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export const listCommunityReports = signedInFn({
  method: 'GET',
  description: 'Paginated community reports (Inkwells, posts, replies) filtered by status and community, limited to the reviewer’s scope',
}).validator(z.object({ status: z.enum(['Open', 'New', 'Under Investigation', 'Escalated', 'Resolved', 'Dismissed', 'All']).default('Open'), guildId: z.string().max(80).default(''), page: z.number().int().min(0).max(500).default(0) }))
.handler(async ({ data, context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  requireAccess(access.canReviewReports, 'Reviewing reports requires the guild report permission.');
  const where = [`r."targetType" IN ('Guild','Guild Post','Guild Reply')`];
  const params: unknown[] = [];
  if (data.status === 'Open') where.push(`COALESCE(r.status,'New') IN ('New','Under Investigation','Awaiting Review','Escalated')`);
  else if (data.status !== 'All') { params.push(data.status); where.push(`COALESCE(r.status,'New') = $${params.length}`); }
  if (data.guildId) { params.push(`%inkwell=${data.guildId}%`); where.push(`r."targetUrl" LIKE $${params.length}`); }
  if (scopeIds) { params.push(scopeIds.map(id => `%inkwell=${id}%`)); where.push(`r."targetUrl" LIKE ANY($${params.length})`); }
  const clause = where.join(' AND ');
  const [rows, count] = await Promise.all([
    zite.sql({ query: `SELECT r.id, r."reportReference" AS ref, r."reporterUserId" AS reporter, r."reportedUserId" AS reported, r."targetType" AS "targetType", r."targetId" AS "targetId", r."targetUrl" AS url, r.category, r.description, COALESCE(r.status,'New') AS status, r."assignedReviewerUserId" AS reviewer, r.decision, r.created_at AS "createdAt" FROM "PlatformReports" r WHERE ${clause} ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`, params: params as any[] }),
    zite.sql({ query: `SELECT COUNT(*) AS c FROM "PlatformReports" r WHERE ${clause}`, params: params as any[] }),
  ]);
  const list = rows.rows as any[];
  const gids = [...new Set(list.map(r => guildIdFromUrl(r.url)).filter(Boolean))];
  const guilds = gids.length ? (await zite.guilds.findAll({ filters: { id: { in: gids } } as any, fields: ['guildName'], limit: gids.length })).records : [];
  const gname = new Map(guilds.map(g => [g.id, g.guildName ?? '']));
  const people = await directoryFor(list.flatMap(r => [r.reporter, r.reported, r.reviewer].map(v => String(v ?? ''))));
  const nm = (id: unknown) => (id ? people.get(String(id))?.name ?? 'INKREALM Member' : null);
  return {
    total: Number((count.rows as any[])[0]?.c ?? 0),
    pageSize: PAGE_SIZE,
    reports: list.map(r => ({
      id: String(r.id), reference: String(r.ref ?? ''), guildId: guildIdFromUrl(r.url), guildName: gname.get(guildIdFromUrl(r.url)) ?? 'Unknown Inkwell',
      targetType: String(r.targetType ?? ''), targetId: String(r.targetId ?? ''), category: String(r.category ?? ''), description: String(r.description ?? ''),
      status: String(r.status), reporterName: nm(r.reporter), reportedName: nm(r.reported), reviewerName: nm(r.reviewer), decision: String(r.decision ?? ''), createdAt: r.createdAt ? String(r.createdAt) : null,
    })),
  };
});

export const getCommunityReportDetail = signedInFn({
  method: 'GET',
  description: 'One community report with the reported content and its review history',
}).validator(z.object({ reportId: z.string().min(1) }))
.handler(async ({ data, context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  requireAccess(access.canReviewReports, 'Reviewing reports requires the guild report permission.');
  const report = await zite.platformReports.findOne({ id: data.reportId });
  const guildId = guildIdFromUrl(report?.targetUrl);
  if (!report || !guildId || !['Guild', 'Guild Post', 'Guild Reply'].includes(String(report.targetType))) throw new ZiteError('NOT_FOUND', 'That community report could not be found.');
  requireAccess(inScope(scopeIds, guildId), 'This report is for an Inkwell outside your assigned scope.');
  let content: { title: string; body: string; status: string; exists: boolean } = { title: '', body: '', status: '', exists: false };
  if (report.targetType === 'Guild Post') {
    const post = await zite.guildHallPosts.findOne({ id: String(report.targetId ?? '') }).catch(() => undefined);
    if (post && post.guildId === guildId) content = { title: post.postTitle ?? '', body: String(post.postContent ?? '').slice(0, 4000), status: post.postStatus || 'Published', exists: true };
  } else if (report.targetType === 'Guild Reply') {
    const reply = await zite.guildHallReplies.findOne({ id: String(report.targetId ?? '') }).catch(() => undefined);
    if (reply && reply.replyGuildId === guildId) content = { title: 'Reply', body: String(reply.replyContent ?? '').slice(0, 4000), status: reply.replyStatus || 'Visible', exists: true };
  } else {
    const guild = await zite.guilds.findOne({ id: guildId }).catch(() => undefined);
    if (guild) content = { title: guild.guildName ?? '', body: String(guild.guildDescription ?? ''), status: guild.guildStatus || 'Active', exists: true };
  }
  const history = await zite.sql({ query: `SELECT id, "reasonAndEvidence" AS action, "decisionNotes" AS notes, "reviewedBy" AS actor, created_at AS at FROM "ModerationAndAudit" WHERE "targetType"='Guild' AND "decisionNotes" LIKE $1 ORDER BY created_at DESC LIMIT 50`, params: [`%${report.id}%`] });
  const people = await directoryFor([report.reporterUserId ?? '', report.reportedUserId ?? '', report.assignedReviewerUserId ?? '', ...(history.rows as any[]).map(h => String(h.actor ?? ''))]);
  const nm = (id: unknown) => (id ? people.get(String(id))?.name ?? 'INKREALM Member' : null);
  return {
    report: { id: report.id, reference: report.reportReference ?? '', guildId, targetType: report.targetType ?? '', category: report.category ?? '', description: report.description ?? '', status: report.status || 'New', decision: report.decision ?? '', reporterName: nm(report.reporterUserId), reportedName: nm(report.reportedUserId), reviewerName: nm(report.assignedReviewerUserId), resolvedAt: report.resolvedAt ?? null },
    content,
    history: (history.rows as any[]).map(h => {
      let notes = ''; try { notes = String(JSON.parse(String(h.notes ?? '{}')).notes ?? ''); } catch { notes = String(h.notes ?? ''); }
      return { id: String(h.id), action: String(h.action ?? ''), notes, actorName: nm(h.actor) ?? 'INKREALM Staff', at: h.at ? String(h.at) : null };
    }),
  };
});

export const decideCommunityReport = signedInFn({
  method: 'POST',
  description: 'Takes a community report decision: investigate, resolve (optionally removing the content), dismiss or escalate',
}).validator(z.object({ reportId: z.string().min(1), action: z.enum(['Investigate', 'Resolve', 'Dismiss', 'Escalate']), decision: z.string().trim().max(2000).default(''), removeContent: z.boolean().default(false) }))
.handler(async ({ data, context }) => {
  const { access, scopeIds } = await staffScope(context.user.id);
  requireAccess(access.canReviewReports, 'Reviewing reports requires the guild report permission.');
  if (data.action === 'Escalate') requireAccess(access.canEscalate, 'Escalating requires the escalation permission.');
  if ((data.action === 'Resolve' || data.action === 'Dismiss') && !data.decision) throw new ZiteError('BAD_REQUEST', 'Add a short decision note so the outcome is on record.');
  const report = await zite.platformReports.findOne({ id: data.reportId });
  const guildId = guildIdFromUrl(report?.targetUrl);
  if (!report || !guildId || !['Guild', 'Guild Post', 'Guild Reply'].includes(String(report.targetType))) throw new ZiteError('NOT_FOUND', 'That community report could not be found.');
  requireAccess(inScope(scopeIds, guildId), 'This report is for an Inkwell outside your assigned scope.');
  if (['Resolved', 'Dismissed'].includes(String(report.status)) && data.action !== 'Investigate') throw new ZiteError('CONFLICT', 'This report has already been closed.');
  const status = { Investigate: 'Under Investigation', Resolve: 'Resolved', Dismiss: 'Dismissed', Escalate: 'Escalated' }[data.action];
  let removed = '';
  if (data.action === 'Resolve' && data.removeContent) {
    if (report.targetType === 'Guild Post') {
      const post = await zite.guildHallPosts.findOne({ id: String(report.targetId ?? '') });
      if (post?.guildId === guildId) { await zite.guildHallPosts.update({ id: post.id, record: { postStatus: 'Hidden' } as any }); removed = 'post hidden'; await refreshGuildCounts(guildId); }
    } else if (report.targetType === 'Guild Reply') {
      const reply = await zite.guildHallReplies.findOne({ id: String(report.targetId ?? '') });
      if (reply?.replyGuildId === guildId) { await zite.guildHallReplies.update({ id: reply.id, record: { replyStatus: 'Hidden' } as any }); removed = 'reply hidden'; }
    } else {
      requireAccess(access.moderateAll, 'Suspending a whole Inkwell requires guild moderation permission.');
      await zite.guilds.update({ id: guildId, record: { guildStatus: 'Suspended' } as any }); removed = 'Inkwell suspended';
    }
  }
  await zite.platformReports.update({ id: report.id, record: {
    status, assignedReviewerUserId: context.user.id,
    ...(data.decision ? { decision: data.decision } : {}),
    ...(status === 'Resolved' || status === 'Dismissed' ? { resolvedAt: nowIso() } : {}),
  } as any });
  await auditGuild(guildId, `Report ${report.reportReference ?? ''} ${status.toLowerCase()}`, `${data.decision}${removed ? ` (${removed})` : ''}`, context.user.id, { reportId: report.id, outcome: status, contentAction: removed || null });
  if ((status === 'Resolved' || status === 'Dismissed') && report.reporterUserId) {
    await notifyMember(guildId, report.reporterUserId, 'Your report was reviewed', `Report ${report.reportReference ?? ''} was ${status === 'Resolved' ? 'resolved' : 'reviewed and closed'}.`);
  }
  return { updated: true, status, contentAction: removed || null };
});

// ---------------------------------------------------------------------------
// Audit + InkDrops monitoring
// ---------------------------------------------------------------------------
export const listCommunityAudit = signedInFn({
  method: 'GET',
  description: 'Paginated, read-only community audit trail (actor, community, action, time, details)',
}).validator(z.object({ search: z.string().trim().max(120).default(''), guildId: z.string().max(80).default(''), page: z.number().int().min(0).max(500).default(0) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.canViewAudit, 'The community audit log is restricted to authorized staff.');
  const where = [`a."targetType" = 'Guild'`];
  const params: unknown[] = [];
  if (data.guildId) { params.push(data.guildId); where.push(`a."targetId" = $${params.length}`); }
  if (data.search) { params.push(`%${data.search}%`); where.push(`(a."reasonAndEvidence" ILIKE $${params.length} OR a."decisionNotes" ILIKE $${params.length})`); }
  const clause = where.join(' AND ');
  const [rows, count] = await Promise.all([
    zite.sql({ query: `SELECT a.id, a."reasonAndEvidence" AS action, a."decisionNotes" AS notes, a."targetId" AS "guildId", a."reviewedBy" AS actor, a."caseType" AS "caseType", a.created_at AS at FROM "ModerationAndAudit" a WHERE ${clause} ORDER BY a.created_at DESC, a.id LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`, params: params as any[] }),
    zite.sql({ query: `SELECT COUNT(*) AS c FROM "ModerationAndAudit" a WHERE ${clause}`, params: params as any[] }),
  ]);
  const list = rows.rows as any[];
  const gids = [...new Set(list.map(r => String(r.guildId ?? '')).filter(Boolean))];
  const guilds = gids.length ? (await zite.guilds.findAll({ filters: { id: { in: gids } } as any, fields: ['guildName'], limit: gids.length })).records : [];
  const gname = new Map(guilds.map(g => [g.id, g.guildName ?? '']));
  const people = await directoryFor(list.map(r => String(r.actor ?? '')));
  return {
    total: Number((count.rows as any[])[0]?.c ?? 0),
    pageSize: PAGE_SIZE,
    entries: list.map(r => {
      let notes = String(r.notes ?? '');
      try { const parsed = JSON.parse(notes); notes = String(parsed.notes ?? ''); } catch { /* legacy plain-text */ }
      return { id: String(r.id), action: String(r.action ?? ''), details: notes, caseType: String(r.caseType ?? ''), guildId: String(r.guildId ?? ''), guildName: gname.get(String(r.guildId ?? '')) ?? 'Deleted Inkwell', actorName: people.get(String(r.actor ?? ''))?.name ?? 'INKREALM Staff', at: r.at ? String(r.at) : null };
    }),
  };
});

export const listCommunityInkDrops = signedInFn({
  method: 'GET',
  description: 'Owner/Co-owner monitoring of community-related InkDrops transactions with totals',
}).validator(z.object({ type: z.enum(['All', 'Debit', 'Credit', 'Refund']).default('All'), page: z.number().int().min(0).max(500).default(0) }))
.handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const access = await communityAccess(context.user.id);
  requireAccess(access.canViewInkDrops, 'InkDrops monitoring is restricted to the Owner and Co-owner.');
  const params: unknown[] = [];
  const where = [`t."referenceGuildId" IS NOT NULL`];
  if (data.type !== 'All') { params.push(data.type); where.push(`t."transactionType" = $1`); }
  const clause = where.join(' AND ');
  const [rows, totals] = await Promise.all([
    zite.sql({ query: `SELECT t.id, t."transactionReference" AS ref, t."transactionUserId" AS "userId", t."transactionAmount" AS amount, t."transactionType" AS type, t."transactionReason" AS reason, t."transactionBalanceAfter" AS "balanceAfter", t."referenceGuildId" AS "guildId", t.created_at AS at FROM "InkDropsTransactions" t WHERE ${clause} ORDER BY t.created_at DESC, t.id LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`, params: params as any[] }),
    zite.sql({ query: `SELECT COUNT(*) AS c, COALESCE(SUM(t."transactionAmount") FILTER (WHERE t."transactionType"='Debit'),0) AS debits, COALESCE(SUM(t."transactionAmount") FILTER (WHERE t."transactionType"='Refund'),0) AS refunds, COUNT(DISTINCT t."idempotencyKey") AS keys FROM "InkDropsTransactions" t WHERE ${clause}`, params: params as any[] }),
  ]);
  const list = rows.rows as any[];
  const people = await directoryFor(list.map(r => String(r.userId ?? '')));
  const t = (totals.rows as any[])[0] ?? {};
  return {
    total: Number(t.c ?? 0),
    pageSize: PAGE_SIZE,
    summary: { count: Number(t.c ?? 0), debited: Number(t.debits ?? 0), refunded: Number(t.refunds ?? 0), uniqueKeys: Number(t.keys ?? 0) },
    transactions: list.map(r => ({ id: String(r.id), reference: String(r.ref ?? ''), member: people.get(String(r.userId ?? ''))?.name ?? 'INKREALM Member', amount: Number(r.amount ?? 0), type: String(r.type ?? ''), reason: String(r.reason ?? ''), balanceAfter: Number(r.balanceAfter ?? 0), guildId: String(r.guildId ?? ''), at: r.at ? String(r.at) : null })),
  };
});
