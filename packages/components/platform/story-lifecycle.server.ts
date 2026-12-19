import { zite } from 'zitejs/db';

// Deletes every row matching the filters, in pages.
async function purge(table: any, filters: Record<string, unknown>) {
  for (;;) {
    const { records } = await table.findAll({ filters, limit: 500 });
    for (const r of records) await table.delete({ id: r.id });
    if (records.length < 500) return;
  }
}

// Removes a chapter's dependent records (versions, votes, reading data, comments, follows).
export async function purgeChapterRecords(chapterId: string) {
  for (const t of [zite.chapterDraftVersions, zite.chapterPollVotes, zite.chapterOpenEvents, zite.chapterReadingSignals, zite.readingProgress, zite.characterAppearances]) await purge(t, { chapterId });
  await purge(zite.reviewsAndComments, { targetStoryOrChapterId: chapterId });
  await purge(zite.libraryAndFollows, { targetType: 'Chapter', targetId: chapterId });
}

// Permanently deletes a story and everything that belongs to it. Moderation, rights,
// plagiarism and report records are kept deliberately as the platform's legal audit trail.
export async function purgeStory(storyId: string) {
  let deletedChapters = 0;
  for (;;) {
    const { records } = await zite.chapters.findAll({ filters: { storyId }, limit: 500 });
    for (const c of records) { await purgeChapterRecords(c.id); await zite.chapters.delete({ id: c.id }); deletedChapters++; }
    if (records.length < 500) break;
  }
  for (const t of [zite.novelManuscriptSubmissions, zite.storyKnowledge, zite.authorTasks, zite.authorWritingGoals, zite.knowledgeHubPages, zite.storyCharacterRelationships, zite.characterKnowledgeRecords, zite.storyTimelineEvents, zite.storyPlotThreads, zite.storyVolumes, zite.readingProgress, zite.chapterOpenEvents, zite.chapterReadingSignals, zite.characterAppearances, zite.readerCollectionStories, zite.chapterDraftVersions]) await purge(t, { storyId });
  await purge(zite.reviewsAndComments, { targetStoryOrChapterId: storyId });
  await purge(zite.libraryAndFollows, { targetType: 'Story', targetId: storyId });
  await zite.stories.delete({ id: storyId });
  return deletedChapters;
}

// Recomputes a story's published chapter count and next scheduled release.
export async function refreshStoryStats(storyId: string) {
  const [count, next] = await Promise.all([
    zite.sql({ query: 'SELECT COUNT(*) AS "n" FROM "Chapters" WHERE "storyId"=$1::text AND "publicationStatus"=$2', params: [storyId, 'Published'] }),
    zite.chapters.findAll({ filters: { storyId, publicationStatus: 'Scheduled', scheduledPublishAt: { not: null } }, sort: [{ field: 'scheduledPublishAt', direction: 'asc' }], limit: 1 }),
  ]);
  await zite.stories.update({ id: storyId, record: { chapterCount: Number(count.rows[0]?.n ?? 0), nextReleaseAt: next.records[0]?.scheduledPublishAt ?? null } });
}

// If the approved first chapter was edited back to Draft, the story returns to Draft so it can be resubmitted.
export async function syncFirstChapterApproval(storyId: string) {
  const story = await zite.stories.findOne({ id: storyId });
  if (!story || story.storyStatus !== 'Approved') return;
  const first = (await zite.chapters.findAll({ filters: { storyId }, sort: [{ field: 'chapterNumber', direction: 'asc' }], limit: 2000 })).records.filter(c => c.publicationStatus !== 'Removed')[0];
  if (!first || first.publicationStatus !== 'Approved') await zite.stories.update({ id: storyId, record: { storyStatus: 'Draft' } });
}
