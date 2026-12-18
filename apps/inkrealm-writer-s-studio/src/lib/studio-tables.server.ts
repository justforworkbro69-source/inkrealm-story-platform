import { createTableClient } from 'zitejs/runtime';
export { createTableClient };
export const storyVolumes = createTableClient<any, any>('StoryVolumes');
export const chapterOpenEvents = createTableClient<any, any>('ChapterOpenEvents');
export const chapterPollVotes = createTableClient<any, any>('ChapterPollVotes');
