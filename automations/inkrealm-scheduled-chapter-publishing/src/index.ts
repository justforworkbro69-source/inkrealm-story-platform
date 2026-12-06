import { createAutomation } from 'zitejs/start';
import { zite } from 'zitejs/db';

export default createAutomation({
  description: 'Publishes INKREALM chapters that authors scheduled after moderation approval',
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
    return { checked: records.length, published, enforcementChecked: activeRestrictions.length, restrictionsExpired: restored };
  },
});
