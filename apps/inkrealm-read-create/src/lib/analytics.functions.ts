/**
 * INKREALM Admin Analytics & Reports server functions.
 *
 * Every figure is computed live from canonical records. Where the platform has
 * no instrumentation for a metric (account sign-up timestamps, revenue, true
 * decision timestamps) the response says so explicitly instead of estimating.
 *
 * Accuracy rules applied here:
 *  - page views (recorded chapter opens) are never labelled unique readers;
 *  - "unique readers recorded" is COUNT(DISTINCT readerUserId) from
 *    ChapterReadingSignals and is labelled as recorded, not total audience;
 *  - total activity events are never presented as active users;
 *  - all day buckets use the database's current_date (UTC session time).
 */
import { signedInFn, ZiteError } from 'zitejs/start';
import { z } from 'zod';
import { zite } from 'zitejs/db';
import {
  findAllRows,
  hasCapability,
  listActiveRoles,
  requireNotRestricted,
  requirePlatformRole,
  tableClient,
} from './platform-core.server';
import { effectiveRole, resolveStaffStatus } from '@project/components/platform/permissions';

const n = (value: unknown) => Number(value ?? 0);

async function requireAnalyticsStaff(userId: string, permission: 'analytics.platform' | 'analytics.export') {
  await requireNotRestricted(userId);
  const roles = await listActiveRoles(userId);
  if (roles.includes('Owner') || roles.includes('Co-owner')) return roles;
  // Delegated staff need the explicit analytics permission on their role row.
  const rows = await zite.platformRoles.findAll({ filters: { userId, active: true }, limit: 50 }).catch(() => ({ records: [] as any[] }));
  const { resolvePermissions, parseStaffTokens, parsePermissionList } = await import('@project/components/platform/permissions');
  const granted = resolvePermissions(rows.records as any[]);
  const extra = (rows.records as any[]).flatMap(row => [...parsePermissionList(row.permissions), ...parsePermissionList(parseStaffTokens(row.grantNotes).permissions)]);
  if (!granted.includes(permission) && !extra.includes(permission)) {
    throw new ZiteError('FORBIDDEN', 'Analytics requires platform staff authority with the analytics permission.');
  }
  return roles;
}

export const getAdminAnalyticsSuite = signedInFn({
  method: 'GET',
  description: 'Returns the permission-scoped platform analytics suite (growth, reading activity, publishing performance, engagement, genre, guild, health) from live records',
}).validator(z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) })).handler(async ({ data, context }) => {
  await requireAnalyticsStaff(context.user.id, 'analytics.platform');
  const days = data.days;

  const [reading, growthRows, engagementRows] = await Promise.all([
    zite.sql({ query: `
      WITH calendar AS (
        SELECT generate_series(current_date - (($1::int - 1) * interval '1 day'), current_date, interval '1 day')::date AS day
      ), opens AS (
        SELECT date_trunc('day',"openedAt")::date AS day, COUNT(*)::int AS total,
               COUNT(DISTINCT "storyId")::int AS stories
        FROM "ChapterOpenEvents" WHERE "openedAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), signals AS (
        SELECT date_trunc('day',"lastSeenAt")::date AS day,
               COUNT(*)::int AS sessions,
               COUNT(DISTINCT "readerUserId")::int AS readers,
               COUNT(*) FILTER (WHERE "completed"=true)::int AS completions,
               COALESCE(SUM("readDurationSeconds"),0)::int AS seconds
        FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      )
      SELECT calendar.day::text AS day, COALESCE(opens.total,0)::int AS opens, COALESCE(opens.stories,0)::int AS stories_opened,
             COALESCE(signals.sessions,0)::int AS sessions, COALESCE(signals.readers,0)::int AS readers_recorded,
             COALESCE(signals.completions,0)::int AS completions, COALESCE(signals.seconds,0)::int AS reading_seconds
      FROM calendar LEFT JOIN opens USING(day) LEFT JOIN signals USING(day) ORDER BY calendar.day
    `, params: [days] }),
    zite.sql({ query: `
      WITH calendar AS (
        SELECT generate_series(current_date - (($1::int - 1) * interval '1 day'), current_date, interval '1 day')::date AS day
      ), stories AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "Stories" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), published AS (
        SELECT date_trunc('day',"publishedAt")::date AS day, COUNT(*)::int AS total FROM "Chapters" WHERE "publicationStatus"='Published' AND "publishedAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), profiles AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "ReaderProfiles" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      )
      SELECT calendar.day::text AS day, COALESCE(stories.total,0)::int AS stories_created,
             COALESCE(published.total,0)::int AS chapters_published, COALESCE(profiles.total,0)::int AS profiles_created
      FROM calendar LEFT JOIN stories USING(day) LEFT JOIN published USING(day) LEFT JOIN profiles USING(day) ORDER BY calendar.day
    `, params: [days] }),
    zite.sql({ query: `
      WITH calendar AS (
        SELECT generate_series(current_date - (($1::int - 1) * interval '1 day'), current_date, interval '1 day')::date AS day
      ), comments AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "ReviewsAndComments" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), library AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "LibraryAndFollows" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), posts AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "GuildHallPosts" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      ), replies AS (
        SELECT date_trunc('day',"createdAt")::date AS day, COUNT(*)::int AS total FROM "GuildHallReplies" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
      )
      SELECT calendar.day::text AS day, COALESCE(comments.total,0)::int AS comments, COALESCE(library.total,0)::int AS library_actions,
             COALESCE(posts.total,0)::int AS guild_posts, COALESCE(replies.total,0)::int AS guild_replies
      FROM calendar LEFT JOIN comments USING(day) LEFT JOIN library USING(day) LEFT JOIN posts USING(day) LEFT JOIN replies USING(day) ORDER BY calendar.day
    `, params: [days] }).catch(() => ({ rows: [] as any[] })),
  ]);

  const [stories, chapters, cases, reports, enforcement, appeals, follows, profiles, reviews, staffRows, users] = await Promise.all([
    findAllRows(zite.stories, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.chapters, { limit: 4000 }).catch(() => [] as any[]),
    findAllRows(zite.moderationAndAudit, { limit: 4000 }).catch(() => [] as any[]),
    findAllRows(zite.platformReports, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.accountEnforcement, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.accountAppeals, { limit: 1000 }).catch(() => [] as any[]),
    findAllRows(zite.libraryAndFollows, { limit: 4000 }).catch(() => [] as any[]),
    findAllRows(zite.readerProfiles, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.reviewsAndComments, { limit: 4000 }).catch(() => [] as any[]),
    findAllRows(zite.platformRoles, { filters: { active: true }, limit: 2000 }).catch(() => [] as any[]),
    zite.auth.findAllUsers({ appIds: ['9rjvb9rssf'], limit: 2000 }).then(result => result.records as any[]).catch(() => [] as any[]),
  ]);

  const publishedStories = (stories as any[]).filter(story => story.storyStatus === 'Published');
  const publishedChapters = (chapters as any[]).filter(chapter => chapter.publicationStatus === 'Published');
  const since = Date.now() - days * 86400000;

  // Genre distribution (published stories + recorded opens per genre).
  const genreMap = new Map<string, { genre: string; stories: number; opens: number; chapters: number }>();
  for (const story of publishedStories) {
    const genre = String(story.primaryGenre || (Array.isArray(story.genres) && story.genres[0]) || 'Uncategorised');
    const entry = genreMap.get(genre) ?? { genre, stories: 0, opens: 0, chapters: 0 };
    entry.stories += 1;
    entry.opens += Number(story.totalChapterOpens ?? 0);
    entry.chapters += (chapters as any[]).filter(chapter => chapter.storyId === story.id && chapter.publicationStatus === 'Published').length;
    genreMap.set(genre, entry);
  }
  const genres = [...genreMap.values()].sort((a, b) => b.opens - a.opens);

  // Publishing performance: submission decisions live in Moderation and Audit.
  const submissionCases = (cases as any[]).filter(row => row.caseType === 'Story Submission');
  const openSubmissions = submissionCases.filter(row => row.caseStatus === 'Open');
  const decided = submissionCases.filter(row => row.caseStatus === 'Actioned');
  const approved = decided.filter(row => /^Approve/i.test(String(row.decisionNotes ?? '')));
  const rejected = decided.filter(row => /^Reject/i.test(String(row.decisionNotes ?? '')));
  const revisions = (cases as any[]).filter(row => /^Revision/i.test(String(row.decisionNotes ?? '')));
  const turnaroundAges = decided
    .filter(row => row.createdAt)
    .map(row => Math.max(0, (Date.now() - new Date(row.createdAt).getTime()) / 3600000));
  const publishingSeries = Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - (days - 1 - i)));
    const day = date.toISOString().slice(0, 10);
    return {
      day,
      submitted: submissionCases.filter(row => String(row.createdAt ?? '').slice(0, 10) === day).length,
      decided: decided.filter(row => String(row.createdAt ?? '').slice(0, 10) === day).length,
      publishedChapters: publishedChapters.filter(chapter => String(chapter.publishedAt ?? '').slice(0, 10) === day).length,
    };
  });

  // Engagement totals.
  const visibleReplies = reviews.filter(row => row.moderationStatus === 'Visible' && !row.parentCommentId);
  const ratings = reviews.filter(row => Boolean(row.rating));
  const ratingsInWindow = ratings.filter(row => new Date(String(row.createdAt ?? 0)).getTime() >= since);
  const followsByCategory = {
    following: (follows as any[]).filter(row => row.targetType === 'Story' && row.listCategory === 'Following').length,
    favorites: (follows as any[]).filter(row => row.targetType === 'Story' && row.listCategory === 'Favorites').length,
    authorFollows: (follows as any[]).filter(row => row.targetType === 'Author' && row.listCategory === 'Following').length,
    libraryActions: (follows as any[]).length,
  };

  // Guild analytics.
  const guildsSynced: boolean = await hasCapability('guilds');
  const guildMembersSynced: boolean = await hasCapability('guildMembers');
  const [guilds, guildMembers, guildPosts, guildReplies] = await Promise.all([
    guildsSynced ? findAllRows(tableClient('guilds'), { limit: 1000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    guildMembersSynced ? findAllRows(tableClient('guildMembers'), { limit: 4000 }).catch(() => [] as any[]) : Promise.resolve([] as any[]),
    findAllRows(zite.guildHallPosts, { limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.guildHallReplies, { limit: 4000 }).catch(() => [] as any[]),
  ]);

  // Staff counts by role.
  const staffByRole: Record<string, number> = {};
  const staffByStatus: Record<string, number> = {};
  for (const row of staffRows as any[]) {
    const role = effectiveRole(row);
    if (!role || ['Author', 'Reader'].includes(role)) continue;
    staffByRole[role] = (staffByRole[role] ?? 0) + 1;
    const status = resolveStaffStatus(row);
    staffByStatus[status] = (staffByStatus[status] ?? 0) + 1;
  }

  const series = (reading.rows ?? []).map((row: any) => ({
    day: String(row.day),
    opens: n(row.opens),
    storiesOpened: n(row.stories_opened),
    sessions: n(row.sessions),
    readersRecorded: n(row.readers_recorded),
    completions: n(row.completions),
    readingSeconds: n(row.reading_seconds),
  }));
  const growth = (growthRows.rows ?? []).map((row: any) => ({
    day: String(row.day),
    storiesCreated: n(row.stories_created),
    chaptersPublished: n(row.chapters_published),
    profilesCreated: n(row.profiles_created),
  }));
  const engagement = (engagementRows.rows ?? []).map((row: any) => ({
    day: String(row.day),
    comments: n(row.comments),
    libraryActions: n(row.library_actions),
    guildPosts: n(row.guild_posts),
    guildReplies: n(row.guild_replies),
  }));

  const totals = {
    recordedOpens: series.reduce((sum, item) => sum + item.opens, 0),
    recordingSessions: series.reduce((sum, item) => sum + item.sessions, 0),
    completions: series.reduce((sum, item) => sum + item.completions, 0),
    readingSeconds: series.reduce((sum, item) => sum + item.readingSeconds, 0),
    peakDay: series.reduce((best, item) => (item.opens > (best?.opens ?? -1) ? item : best), series[0]),
    uniqueReadersRecorded: Math.max(0, ...series.map(item => item.readersRecorded)),
  };

  const health = {
    publishedStories: publishedStories.length,
    publishedChapters: publishedChapters.length,
    scheduledChapters: (chapters as any[]).filter(chapter => chapter.publicationStatus === 'Scheduled').length,
    openSubmissions: openSubmissions.length,
    pendingReports: (reports as any[]).filter(row => ['New', 'Under Investigation', 'Awaiting Review', 'Escalated'].includes(String(row.status ?? ''))).length,
    escalatedReports: (reports as any[]).filter(row => row.status === 'Escalated').length,
    activeRestrictions: (enforcement as any[]).filter(row => row.status === 'Active').length,
    pendingAppeals: (appeals as any[]).filter(row => ['Submitted', 'Under Review', 'Awaiting Information'].includes(String(row.status ?? ''))).length,
    hiddenGuildPosts: (guildPosts as any[]).filter(row => row.postStatus === 'Hidden').length,
    staffByRole,
    staffByStatus,
  };

  return {
    days,
    generatedAt: new Date().toISOString(),
    series,
    growth,
    engagement,
    publishing: {
      submissionSeries: publishingSeries,
      openSubmissions: openSubmissions.length,
      approved: approved.length,
      rejected: rejected.length,
      revisionsRequested: revisions.length,
      averageTurnaroundHours: turnaroundAges.length ? Math.round((turnaroundAges.reduce((sum, value) => sum + value, 0) / turnaroundAges.length) * 10) / 10 : null,
      turnaroundNote: 'Turnaround is measured as the age of each decided submission record at read time: Moderation and Audit stores a creation timestamp but no explicit decision timestamp.',
      scheduledChapters: health.scheduledChapters,
      chaptersWithOpens: publishedChapters.filter(chapter => Number(chapter.chapterOpens ?? 0) > 0).length,
      averageOpensPerChapter: publishedChapters.length ? Math.round((publishedChapters.reduce((sum, chapter) => sum + Number(chapter.chapterOpens ?? 0), 0) / publishedChapters.length) * 100) / 100 : 0,
    },
    engagementTotals: {
      comments: visibleReplies.length,
      ratings: ratings.length,
      averageRating: ratings.length ? Math.round((ratings.reduce((sum, row) => sum + Number(row.rating ?? 0), 0) / ratings.length) * 100) / 100 : null,
      ratingsInWindow: ratingsInWindow.length,
      ...followsByCategory,
      profiles: (profiles as any[]).length,
      registeredAccounts: (users as any[]).length,
    },
    genres,
    guilds: guildsSynced ? {
      synced: true,
      total: (guilds as any[]).length,
      active: (guilds as any[]).filter(guild => guild.guildStatus === 'Active' || !guild.guildStatus).length,
      members: (guildMembers as any[]).length,
      posts: (guildPosts as any[]).length,
      replies: (guildReplies as any[]).length,
      reportedItems: (reports as any[]).filter(row => ['Guild', 'Guild Post', 'Guild Reply'].includes(String(row.targetType ?? ''))).length,
    } : { synced: false, total: 0, active: 0, members: 0, posts: (guildPosts as any[]).length, replies: (guildReplies as any[]).length, reportedItems: 0 },
    health,
    totals,
    revenue: {
      available: false,
      note: 'INKREALM has no payment, subscription or payout records in this database, so no revenue figure is reported. Nothing is estimated.',
    },
    notes: [
      'Chapter opens are recorded page-view events; they are not unique readers.',
      'Unique readers recorded uses distinct reader ids on reading-signal records only — readers who have not produced a signal are not counted.',
      'Account creation timestamps are not exposed by the auth directory, so new-account growth is shown for member profiles (Reader Profiles), not for auth accounts.',
      'All day buckets follow the database session timezone (UTC current_date).',
    ],
  };
});

export const exportAdminAnalytics = signedInFn({
  method: 'POST',
  description: 'Returns CSV rows for the platform analytics report for staff holding the analytics export permission',
}).validator(z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) })).handler(async ({ data, context }) => {
  await requireAnalyticsStaff(context.user.id, 'analytics.export');
  const reading = await zite.sql({ query: `
    WITH calendar AS (
      SELECT generate_series(current_date - (($1::int - 1) * interval '1 day'), current_date, interval '1 day')::date AS day
    ), opens AS (
      SELECT date_trunc('day',"openedAt")::date AS day, COUNT(*)::int AS total FROM "ChapterOpenEvents" WHERE "openedAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
    ), signals AS (
      SELECT date_trunc('day',"lastSeenAt")::date AS day, COUNT(*)::int AS sessions, COUNT(DISTINCT "readerUserId")::int AS readers,
             COUNT(*) FILTER (WHERE "completed"=true)::int AS completions, COALESCE(SUM("readDurationSeconds"),0)::int AS seconds
      FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day') GROUP BY 1
    )
    SELECT calendar.day::text AS day, COALESCE(opens.total,0)::int AS opens, COALESCE(signals.sessions,0)::int AS sessions,
           COALESCE(signals.readers,0)::int AS readers, COALESCE(signals.completions,0)::int AS completions, COALESCE(signals.seconds,0)::int AS seconds
    FROM calendar LEFT JOIN opens USING(day) LEFT JOIN signals USING(day) ORDER BY calendar.day
  `, params: [data.days] });
  const header = ['day', 'chapter_opens', 'reading_sessions', 'unique_readers_recorded', 'completions', 'reading_seconds'];
  const rows = (reading.rows ?? []).map((row: any) => [row.day, row.opens, row.sessions, row.readers, row.completions, row.seconds].join(','));
  return {
    filename: `inkrealm-platform-analytics-${data.days}d-${new Date().toISOString().slice(0, 10)}.csv`,
    csv: [header.join(','), ...rows].join('\n'),
    note: 'Unique readers recorded are distinct reader ids on reading-signal records; chapter opens are recorded page views, not unique users.',
  };
});

/* ============================================================================
 * READER PERSONAL ANALYTICS — own records only.
 * A reader can only ever read their own history, progress, favourites, goals
 * and streaks; nothing here aggregates other accounts.
 * ========================================================================== */

export const getMyReaderAnalytics = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in reader’s personal reading analytics from their own progress, signals, library and follow records',
}).handler(async ({ context }) => {
  await requireNotRestricted(context.user.id);
  const readerId = context.user.id;
  const [progressResult, libraryResult, followResult, reviewResult, profileResult, signals] = await Promise.all([
    findAllRows(zite.readingProgress, { filters: { readerId }, sort: [{ field: 'updatedAt', direction: 'desc' }], limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.libraryAndFollows, { filters: { readerId }, limit: 2000 }).catch(() => [] as any[]),
    findAllRows(zite.libraryAndFollows, { filters: { readerId, targetType: 'Author', listCategory: 'Following' }, limit: 500 }).catch(() => [] as any[]),
    findAllRows(zite.reviewsAndComments, { filters: { authorUserId: readerId }, limit: 1000 }).catch(() => [] as any[]),
    zite.readerProfiles.findAll({ filters: { accountEmail: context.user.email ?? '' }, limit: 1 }).catch(() => ({ records: [] as any[] })),
    zite.sql({ query: `
      SELECT date_trunc('day',"lastSeenAt")::date::text AS day,
             COUNT(*)::int AS sessions,
             COUNT(*) FILTER (WHERE "completed"=true)::int AS completions,
             COALESCE(SUM("readDurationSeconds"),0)::int AS seconds,
             COUNT(DISTINCT "storyId")::int AS stories
      FROM "ChapterReadingSignals"
      WHERE "readerUserId"=$1 AND "lastSeenAt" >= current_date - interval '89 days'
      GROUP BY 1 ORDER BY 1
    `, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
  ]);

  const progress = progressResult as any[];
  const library = libraryResult as any[];
  const follows = followResult as any[];
  const reviews = reviewResult as any[];
  const profile = (profileResult.records as any[])[0];

  const storyIds = new Set<string>();
  for (const row of progress) if (row.storyId) storyIds.add(String(row.storyId));
  for (const row of library) if (row.targetType === 'Story' && row.targetId) storyIds.add(String(row.targetId));
  const stories: any[] = storyIds.size
    ? await findAllRows(zite.stories, { filters: { id: { in: [...storyIds] } }, limit: 2000 }).catch(() => [] as any[])
    : [];
  const storyById = new Map(stories.map(story => [String(story.id), story]));

  // Favourite genres from stories the reader has read or saved.
  const genreCounts = new Map<string, number>();
  for (const story of stories) {
    for (const genre of Array.isArray(story.genres) ? story.genres : []) genreCounts.set(String(genre), (genreCounts.get(String(genre)) ?? 0) + 1);
  }
  const favouriteGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([genre, count]) => ({ genre, count }));

  // 90-day daily reading activity from the reader's own reading signals.
  const byDay = new Map<string, { sessions: number; completions: number; seconds: number; stories: number }>();
  for (const row of signals.rows ?? []) {
    byDay.set(String(row.day), { sessions: n(row.sessions), completions: n(row.completions), seconds: n(row.seconds), stories: n(row.stories) });
  }
  const daily: { day: string; sessions: number; completions: number; seconds: number; minutes: number; stories: number }[] = [];
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    const entry = byDay.get(key);
    daily.push({ day: key, sessions: entry?.sessions ?? 0, completions: entry?.completions ?? 0, seconds: entry?.seconds ?? 0, minutes: Math.round((entry?.seconds ?? 0) / 60), stories: entry?.stories ?? 0 });
  }
  const recent30 = daily.slice(-30);
  const recent7 = daily.slice(-7);

  // Current streak: consecutive days ending today (or yesterday) with recorded reading.
  let streak = 0;
  let bestStreak = 0;
  let running = 0;
  const activeDays = new Set(daily.filter(day => day.sessions > 0).map(day => day.day));
  for (const day of daily) {
    if (activeDays.has(day.day)) { running += 1; bestStreak = Math.max(bestStreak, running); } else running = 0;
  }
  for (let offset = 0; offset < daily.length; offset += 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    if (activeDays.has(key)) streak += 1;
    else if (offset === 0) continue; // today not yet read: yesterday may still extend the streak
    else break;
  }

  // Daily reading goal (minutes) — forward-declared Reader Profiles column.
  const goalMinutes = Math.max(0, Math.round(Number(profile?.readingDailyGoalMinutes ?? 0)));
  const todayEntry = daily[daily.length - 1];
  const goal = goalMinutes > 0 ? {
    minutesPerDay: goalMinutes,
    todayMinutes: todayEntry?.minutes ?? 0,
    todayProgressPercent: Math.min(100, Math.round(((todayEntry?.minutes ?? 0) / goalMinutes) * 100)),
    daysMet30d: recent30.filter(day => day.minutes >= goalMinutes).length,
    daysTracked30d: recent30.filter(day => day.sessions > 0).length,
    persisted: profile?.readingDailyGoalMinutes != null,
  } : null;

  // Favourite / in-progress stories from progress + library.
  const storyProgress = new Map<string, { chaptersStarted: number; completed: Record<string, number>; lastUpdatedAt: string; maxPosition: number }>();
  for (const row of progress) {
    const storyId = String(row.storyId ?? '');
    if (!storyId) continue;
    const entry = storyProgress.get(storyId) ?? { chaptersStarted: 0, completed: {}, lastUpdatedAt: '', maxPosition: 0 };
    entry.chaptersStarted += 1;
    if (String(row.updatedAt ?? '') > entry.lastUpdatedAt) entry.lastUpdatedAt = String(row.updatedAt ?? '');
    entry.maxPosition = Math.max(entry.maxPosition, Number(row.lastReadingPosition ?? 0));
    storyProgress.set(storyId, entry);
  }
  const favourites = library.filter(row => row.targetType === 'Story' && row.listCategory === 'Favorites').map(row => storyById.get(String(row.targetId)))
    .filter(Boolean).map((story: any) => ({ id: String(story.id), title: String(story.storyTitle ?? 'Untitled'), author: String(story.author ?? ''), genres: Array.isArray(story.genres) ? story.genres : [], cover: story.coverImage?.[0]?.url ?? '' }));
  const inProgress = [...storyProgress.entries()].map(([storyId, data]) => {
    const story = storyById.get(storyId);
    return {
      storyId,
      title: String(story?.storyTitle ?? 'Untitled story'),
      author: String(story?.author ?? ''),
      chaptersStarted: data.chaptersStarted,
      chapterCount: Number(story?.chapterCount ?? 0),
      lastUpdatedAt: data.lastUpdatedAt,
      cover: story?.coverImage?.[0]?.url ?? '',
    };
  }).sort((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt)).slice(0, 12);

  // Followed authors.
  const followedAuthorIds = follows.map(row => String(row.targetId ?? '')).filter(Boolean);
  const authorUsers = followedAuthorIds.length ? await zite.auth.findAllUsers({ appIds: ['9rjvb9rssf'], limit: 2000 }).then(result => result.records as any[]).catch(() => [] as any[]) : [];
  const authorNameById = new Map(authorUsers.map(user => [String(user.id), [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || String(user.name ?? 'INKREALM Author')]));
  const followedAuthors = followedAuthorIds.map(id => ({ id, name: authorNameById.get(id) ?? 'INKREALM Author' }));

  const totals = {
    storiesTracked: storyProgress.size,
    chaptersWithProgress: progress.length,
    libraryStories: library.filter(row => row.targetType === 'Story').length,
    favourites: favourites.length,
    followedAuthors: followedAuthors.length,
    commentsAndReviews: reviews.length,
    ratingsGiven: reviews.filter(row => Boolean(row.rating)).length,
    minutesLast30d: recent30.reduce((sum, day) => sum + day.minutes, 0),
    minutesLast7d: recent7.reduce((sum, day) => sum + day.minutes, 0),
    sessionsLast30d: recent30.reduce((sum, day) => sum + day.sessions, 0),
    completionsLast30d: recent30.reduce((sum, day) => sum + day.completions, 0),
    readingDaysLast30d: recent30.filter(day => day.sessions > 0).length,
    currentStreakDays: streak,
    bestStreakDays: bestStreak,
  };

  return {
    generatedAt: new Date().toISOString(),
    daily,
    daily30: recent30,
    totals,
    favouriteGenres,
    favourites,
    inProgress,
    followedAuthors,
    goal,
    notes: [
      'Reading minutes and sessions come from your own reading-signal records. A day with no signal is shown as zero, not estimated.',
      'Your streak counts consecutive days (ending today or yesterday) with at least one recorded reading signal.',
      'Chapter opens cannot be attributed to a single reader by the event table, so personal analytics uses reading signals and saved progress instead.',
    ],
  };
});

export const saveMyReadingGoal = signedInFn({
  method: 'POST',
  description: 'Saves the signed-in reader’s daily reading goal (minutes) on their profile, reporting honestly when the schema sync is pending',
}).validator(z.object({ minutesPerDay: z.number().int().min(0).max(720), email: z.string().trim().email().optional() })).handler(async ({ data, context }) => {
  await requireNotRestricted(context.user.id);
  const email = String(context.user.email ?? data.email ?? '').trim();
  if (!email) throw new ZiteError('BAD_REQUEST', 'Your account needs an email before a reading goal can be saved.');
  const existing = (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
  if (!existing) throw new ZiteError('NOT_FOUND', 'Open your profile once to create it, then set your reading goal.');
  try {
    await zite.readerProfiles.update({ id: existing.id, record: { readingDailyGoalMinutes: data.minutesPerDay } as any });
    return { saved: true, persisted: true, minutesPerDay: data.minutesPerDay };
  } catch {
    return { saved: false, persisted: false, minutesPerDay: data.minutesPerDay, message: 'Reading goals need the pending INKREALM schema sync to persist (Reader Profiles.readingDailyGoalMinutes). Nothing was changed.' };
  }
});
