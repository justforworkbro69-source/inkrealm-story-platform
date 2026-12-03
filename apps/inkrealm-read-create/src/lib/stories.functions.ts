import { publicFn } from 'zitejs/start';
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
