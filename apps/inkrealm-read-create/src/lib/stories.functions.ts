import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { z } from 'zod';

export const listPublishedStories = publicFn({
  method: 'GET',
  description: 'Lists approved published stories for public discovery',
}).handler(async () => {
  const { records } = await zite.stories.findAll({
    filters: { storyStatus: 'Published' },
    sort: [{ field: 'createdAt', direction: 'desc' }],
    limit: 80,
  });
  return records.map((story) => ({
    id: story.id,
    title: story.storyTitle ?? 'Untitled story',
    author: story.author ?? 'INKREALM Author',
    synopsis: story.synopsis ?? '',
    genres: story.genres ?? [],
    tags: story.tags ?? [],
    rating: story.rating ?? 0,
    chapterCount: story.chapterCount ?? 0,
    opens: story.totalChapterOpens ?? 0,
    cover: story.coverImage?.[0]?.url ?? null,
    status: story.publicationType ?? 'Ongoing',
  }));
});

export const listPublishedChapters = publicFn({
  method: 'GET',
  description: 'Lists published chapters for a selected public story',
}).validator(z.object({ storyId: z.string() }))
.handler(async ({ data }) => {
  const { records } = await zite.chapters.findAll({
    filters: { storyId: data.storyId, publicationStatus: 'Published' },
    sort: [{ field: 'chapterNumber', direction: 'asc' }],
    limit: 500,
  });
  return records.map((chapter) => ({
    id: chapter.id,
    title: chapter.chapterTitle ?? 'Chapter',
    number: chapter.chapterNumber ?? 0,
    body: chapter.chapterBody ?? '',
    opens: chapter.chapterOpens ?? 0,
  }));
});

export const createStorySubmission = signedInFn({
  method: 'POST',
  description: 'Creates an author-owned story submission for review',
}).validator(z.object({
  title: z.string().trim().min(2).max(160),
  synopsis: z.string().trim().min(30).max(6000),
  genres: z.array(z.string()).min(1).max(5),
  tags: z.array(z.string()).max(20),
  coverUrl: z.string().url().optional().or(z.literal('')),
  rightsConfirmed: z.literal(true),
}))
.handler(async ({ data, context }) => {
  const created = await zite.stories.create({ record: {
    storyTitle: data.title,
    author: context.user.name || context.user.email,
    synopsis: data.synopsis,
    coverImage: data.coverUrl ? [{ url: data.coverUrl, filename: 'story-cover' }] : null,
    genres: data.genres,
    tags: data.tags,
    storyStatus: 'Submitted',
    publicationType: 'Ongoing',
    rating: 0,
    chapterCount: 0,
    totalChapterOpens: 0,
    ownerUserId: context.user.id,
  }});
  await zite.moderationAndAudit.create({ record: {
    targetType: 'Story',
    targetId: created.id,
    caseType: 'Story Submission',
    caseStatus: 'Open',
    reasonAndEvidence: 'Author submitted this story and confirmed they have the rights to publish it.',
    decisionNotes: null,
    reviewedBy: null,
  }});
  return { id: created.id, title: created.storyTitle ?? data.title, status: 'Submitted' };
});

export const listMyStories = signedInFn({
  method: 'GET',
  description: 'Lists stories owned by the signed-in author',
}).handler(async ({ context }) => {
  const { records } = await zite.stories.findAll({
    filters: { ownerUserId: context.user.id },
    sort: [{ field: 'createdAt', direction: 'desc' }],
    limit: 100,
  });
  return records.map(s => ({ id:s.id, title:s.storyTitle ?? 'Untitled', status:s.storyStatus ?? 'Draft', chapters:s.chapterCount ?? 0 }));
});
