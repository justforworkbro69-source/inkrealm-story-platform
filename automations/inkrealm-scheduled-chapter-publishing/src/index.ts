import { createAutomation } from 'zitejs/start';
import { zite } from 'zitejs/db';

export default createAutomation({
  description: 'Publishes approved INKREALM stories and scheduled chapters that are due for release',
  on: { type: 'schedule', frequency: 'minutely', interval: 5, timezone: 'UTC' },
  run: async ({ step }) => {
    const { records: activeRestrictions } = await zite.accountEnforcement.findAll({ filters: { status: 'Active', expiresAt: { lte: new Date().toISOString() } }, limit: 2000 });
    const now = Date.now();
    let restored = 0;
    for (const restriction of activeRestrictions) {
      if (restriction.enforcementType === 'Permanent Ban' || !restriction.expiresAt || new Date(restriction.expiresAt).getTime() > now) continue;
      const expiryResult = await step.run('expire-enforcement-' + restriction.id, async () => {
        const latest = await zite.accountEnforcement.findOne({ id: restriction.id });
        if (!latest || latest.status !== 'Active' || !latest.expiresAt || new Date(latest.expiresAt).getTime() > Date.now()) return;
        await zite.accountEnforcement.update({ id: latest.id, record: { status: 'Expired' } });
        await zite.platformNotifications.create({ record: { notificationTitle: 'Account restriction expired', notificationMessage: 'Your INKREALM account restriction has expired. Access restoration is now eligible, provided no other active restriction applies.', recipientUserId: latest.targetUserId, notificationType: 'System', targetUrl: process.env.ZITE_APP_URL + '/', read: false } });
        await zite.moderationAndAudit.create({ record: { targetType: 'Account Enforcement', targetId: latest.id, caseType: 'Security', caseStatus: 'Actioned', reasonAndEvidence: 'Time-limited account enforcement expired automatically.', decisionNotes: 'Restriction status set to Expired by scheduled system process.', reviewedBy: 'INKREALM system automation' } });
        return { expired: true };
      });
      if (expiryResult?.expired) restored++;
    }
    const { records } = await zite.chapters.findAll({
      filters: { publicationStatus: 'Scheduled', scheduledPublishAt: { lte: new Date(now).toISOString() } },
      sort: [{ field: 'scheduledPublishAt', direction: 'asc' }],
      limit: 2000,
    });
    let published = 0;
    for (const chapter of records) {
      const scheduledAt = chapter.scheduledPublishAt;
      if (!scheduledAt || new Date(scheduledAt).getTime() > now) continue;
      const story = await zite.stories.findOne({ id: chapter.storyId ?? '' });
      if (!story || story.storyStatus !== 'Published' || story.ownerUserId !== chapter.authorId) continue;
      const publishResult = await step.run('publish-chapter-' + chapter.id, async () => {
        const latest = await zite.chapters.findOne({ id: chapter.id });
        if (!latest || latest.publicationStatus !== 'Scheduled' || !latest.scheduledPublishAt || new Date(latest.scheduledPublishAt).getTime() > Date.now()) return;
        await zite.chapters.update({ id: latest.id, record: { publicationStatus: 'Published', publishedAt: new Date().toISOString(), scheduledPublishAt: null } });
        const [chapterCount, upcoming] = await Promise.all([
          zite.sql({ query: 'SELECT COUNT(*) AS "chapterCount" FROM "Chapters" WHERE "storyId"=$1::text AND "publicationStatus"=$2', params: [story.id, 'Published'] }),
          zite.chapters.findAll({ filters: { storyId: story.id, publicationStatus: 'Scheduled', scheduledPublishAt: { not: null } }, sort: [{ field: 'scheduledPublishAt', direction: 'asc' }], limit: 1 }),
        ]);
        await zite.stories.update({ id: story.id, record: { chapterCount: Number(chapterCount.rows[0]?.chapterCount ?? 0), nextReleaseAt: upcoming.records[0]?.scheduledPublishAt ?? null } });
        return { published: true };
      });
      if (publishResult?.published) published++;
    }
    // Auto-activate and auto-expire platform announcements, with no admin online.
    // Statuses: Scheduled -> Active at startsAt/publishedAt; Active/Published -> Expired at expiresAt.
    let announcementsActivated = 0;
    let announcementsExpired = 0;
    {
      const nowMs = Date.now();
      const { records: announcementRows } = await zite.platformAnnouncements.findAll({ limit: 2000 });
      for (const announcement of announcementRows) {
        const stored = String(announcement.status ?? 'Draft');
        if (!['Scheduled', 'Published', 'Active'].includes(stored)) continue;
        const startRaw = (announcement as any).startsAt ?? announcement.publishedAt ?? null;
        const startMs = startRaw ? new Date(startRaw).getTime() : null;
        const endMs = announcement.expiresAt ? new Date(announcement.expiresAt).getTime() : null;
        const isExpired = endMs !== null && !Number.isNaN(endMs) && endMs <= nowMs;
        const isFuture = startMs !== null && !Number.isNaN(startMs) && startMs > nowMs;
        const target = isExpired ? 'Expired' : isFuture ? 'Scheduled' : 'Active';
        if (target === stored) continue;
        const result = await step.run('announcement-' + target.toLowerCase() + '-' + announcement.id, async () => {
          const latest = await zite.platformAnnouncements.findOne({ id: announcement.id });
          if (!latest || String(latest.status ?? '') === target) return null;
          const record: Record<string, unknown> = { status: target === 'Expired' ? 'Expired' : latest.status };
          try {
            await zite.platformAnnouncements.update({ id: announcement.id, record: { ...record, status: target } as any });
          } catch {
            await zite.platformAnnouncements.update({ id: announcement.id, record });
          }
          return target;
        });
        if (result === 'Active') announcementsActivated++;
        if (result === 'Expired') announcementsExpired++;
      }
    }
    // Auto-publish on approval: any story still in the Approved state whose first
    // chapter is approved with saved content is released automatically. This makes
    // approval idempotent even if the inline publish step was interrupted.
    const { records: approvedStories } = await zite.stories.findAll({
      filters: { storyStatus: 'Approved' },
      sort: [{ field: 'updatedAt', direction: 'asc' }],
      limit: 500,
    });
    let autoPublished = 0;
    for (const story of approvedStories) {
      const publishResult = await step.run('publish-approved-story-' + story.id, async () => {
        const latestStory = await zite.stories.findOne({ id: story.id });
        if (!latestStory || latestStory.storyStatus !== 'Approved') return;
        const chapters = (await zite.chapters.findAll({ filters: { storyId: latestStory.id, authorId: latestStory.ownerUserId }, sort: [{ field: 'chapterNumber', direction: 'asc' }], limit: 2000 })).records.filter(c => c.publicationStatus !== 'Removed').sort((a: any, b: any) => (a.chapterNumber ?? 999999) - (b.chapterNumber ?? 999999));
        const first = chapters[0];
        if (!first || first.publicationStatus !== 'Approved' || !first.chapterTitle?.trim() || !first.chapterBody?.trim()) return;
        const approvedAt = new Date().toISOString();
        await zite.chapters.update({ id: first.id, record: { publicationStatus: 'Published', publishedAt: first.publishedAt ?? approvedAt, scheduledPublishAt: null } });
        const publishedFirst = await zite.chapters.findOne({ id: first.id });
        if (!publishedFirst || publishedFirst.publicationStatus !== 'Published') return;
        await zite.stories.update({ id: latestStory.id, record: { storyStatus: 'Published' } });
        const publishedStory = await zite.stories.findOne({ id: latestStory.id });
        if (!publishedStory || publishedStory.storyStatus !== 'Published') {
          await zite.chapters.update({ id: first.id, record: { publicationStatus: 'Approved', publishedAt: null } });
          return;
        }
        const count = await zite.sql({ query: 'SELECT COUNT(*) AS "chapterCount" FROM "Chapters" WHERE "storyId"=$1::text AND "publicationStatus"=$2', params: [latestStory.id, 'Published'] });
        await zite.stories.update({ id: latestStory.id, record: { chapterCount: Number(count.rows[0]?.chapterCount ?? 1) } });
        await zite.moderationAndAudit.create({ record: { targetType: 'Story', targetId: latestStory.id, caseType: 'Story Submission', caseStatus: 'Actioned', reasonAndEvidence: 'Approved story released automatically by the publishing scheduler.', decisionNotes: 'Story and first chapter published together from the Approved state.', reviewedBy: 'INKREALM system automation' } });
        return { published: true };
      });
      if (publishResult?.published) autoPublished++;
    }
    return { checked: records.length, published, approvedChecked: approvedStories.length, autoPublished, enforcementChecked: activeRestrictions.length, restrictionsExpired: restored, announcementsActivated, announcementsExpired };
  },
});
