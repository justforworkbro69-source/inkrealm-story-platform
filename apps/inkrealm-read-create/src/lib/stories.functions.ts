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

export const listMyChapters = signedInFn({
  method: 'GET',
  description: 'Lists chapters for a story owned by the signed-in author',
}).validator(z.object({ storyId: z.string() }))
.handler(async ({ data, context }) => {
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.ownerUserId !== context.user.id) throw new ZiteError('NOT_FOUND', 'No such author work');
  const { records } = await zite.chapters.findAll({
    filters: { storyId: data.storyId, authorId: context.user.id },
    sort: [{ field: 'chapterNumber', direction: 'asc' }],
    limit: 500,
  });
  return records.map(ch => ({ id:ch.id, title:ch.chapterTitle??'Untitled chapter', number:ch.chapterNumber??0, status:ch.publicationStatus??'Draft', words:ch.wordCount??0, body:ch.chapterBody??'' }));
});

export const saveChapterDraft = signedInFn({
  method: 'POST',
  description: 'Creates or updates a private chapter draft owned by the author',
}).validator(z.object({
  storyId: z.string(),
  chapterId: z.string().optional(),
  title: z.string().trim().min(1).max(180),
  body: z.string().max(100000),
}))
.handler(async ({ data, context }) => {
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.ownerUserId !== context.user.id) throw new ZiteError('NOT_FOUND', 'No such author work');
  if (data.chapterId) {
    const chapter = await zite.chapters.findOne({ id: data.chapterId });
    if (!chapter || chapter.storyId !== data.storyId || chapter.authorId !== context.user.id || chapter.publicationStatus !== 'Draft') {
      throw new ZiteError('FORBIDDEN', 'This chapter is not an editable draft you own');
    }
    await zite.chapters.update({ id: chapter.id, record: {
      chapterTitle:data.title, chapterBody:data.body, wordCount:data.body.trim()?data.body.trim().split(/\\s+/).length:0,
    }});
    return { id:chapter.id, saved:true };
  }
  const { records: existing } = await zite.chapters.findAll({ filters:{storyId:data.storyId}, limit:2000 });
  const number = existing.reduce((max,ch)=>Math.max(max,ch.chapterNumber??0),0)+1;
  const created = await zite.chapters.create({ record:{
    chapterTitle:data.title, storyId:data.storyId, authorId:context.user.id, chapterNumber:number,
    chapterBody:data.body, publicationStatus:'Draft', chapterOpens:0,
    publishedAt:null, wordCount:data.body.trim()?data.body.trim().split(/\\s+/).length:0,
  }});
  return { id:created.id, saved:true };
});

export const submitChapterForReview = signedInFn({
  method: 'POST',
  description: 'Submits an author-owned chapter draft for moderation review',
}).validator(z.object({ chapterId:z.string() }))
.handler(async ({ data, context }) => {
  const chapter = await zite.chapters.findOne({ id:data.chapterId });
  if (!chapter || chapter.authorId!==context.user.id || chapter.publicationStatus!=='Draft') throw new ZiteError('NOT_FOUND','No editable chapter draft found');
  const story = await zite.stories.findOne({ id:chapter.storyId ?? '' });
  if (!story || story.ownerUserId!==context.user.id) throw new ZiteError('FORBIDDEN','You do not own this story');
  await zite.chapters.update({ id:chapter.id, record:{ publicationStatus:'Submitted' }});
  await zite.moderationAndAudit.create({ record:{
    targetType:'Chapter', targetId:chapter.id, caseType:'Story Submission', caseStatus:'Open',
    reasonAndEvidence:'Author submitted a chapter for review before publication.',
    decisionNotes:null, reviewedBy:null,
  }});
  return { submitted:true };
});

export const addStoryToLibrary = signedInFn({
  method: 'POST',
  description: 'Follows and saves a published story to the reader library',
}).validator(z.object({ storyId:z.string(), category:z.enum(['Following','Favorites','Reading List','Completed']).default('Following') }))
.handler(async ({ data, context }) => {
  const story=await zite.stories.findOne({id:data.storyId});
  if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','This story is not publicly available');
  const result=await zite.libraryAndFollows.bulkCreate({records:[{
    readerId:context.user.id,targetType:'Story',targetId:data.storyId,listCategory:data.category,
  }],matchOn:['readerId','targetType','targetId','listCategory']});
  return {saved:result.success};
});

export const listMyLibrary = signedInFn({
  method:'GET',
  description:'Lists published stories saved by the signed-in reader',
}).handler(async ({context})=>{
  const {records:items}=await zite.libraryAndFollows.findAll({filters:{readerId:context.user.id,targetType:'Story'},limit:1000});
  const savedIds=[...new Set(items.map(i=>i.targetId).filter((id):id is string=>Boolean(id)))];
  if(!savedIds.length)return [];
  const {records:stories}=await zite.stories.findAll({filters:{storyStatus:'Published'},limit:2000});
  const saved=new Set(savedIds);
  return stories.filter(s=>saved.has(s.id)).map(s=>({
    id:s.id,title:s.storyTitle??'Untitled',author:s.author??'INKREALM Author',
    synopsis:s.synopsis??'',genres:s.genres??[],tags:s.tags??[],rating:s.rating??0,
    chapterCount:s.chapterCount??0,opens:s.totalChapterOpens??0,cover:s.coverImage?.[0]?.url??null,
    status:s.publicationType??'Ongoing',
  }));
});

export const saveReaderProgress = signedInFn({
  method:'POST',
  description:'Saves the signed-in reader position in a published chapter',
}).validator(z.object({chapterId:z.string(),position:z.number().int().min(0).max(100000000).default(0)}))
.handler(async ({data,context})=>{
  const chapter=await zite.chapters.findOne({id:data.chapterId});
  if(!chapter||chapter.publicationStatus!=='Published')throw new ZiteError('NOT_FOUND','No published chapter found');
  const story=await zite.stories.findOne({id:chapter.storyId??''});
  if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','No published story found');
  await zite.readingProgress.bulkCreate({records:[{
    readerId:context.user.id,storyId:story.id,chapterId:chapter.id,lastReadingPosition:data.position,
  }],matchOn:['readerId','storyId']});
  return {saved:true,storyId:story.id,chapterId:chapter.id};
});

export const saveMyProfile = signedInFn({
  method:'POST',
  description:'Updates the signed-in user profile name and picture',
}).validator(z.object({
  firstName:z.string().trim().max(80).optional(),
  lastName:z.string().trim().max(80).optional(),
  image:z.string().url().optional(),
}))
.handler(async ({data,context})=>{
  await zite.auth.updateUserProfile(context.user.id,data);
  return {saved:true};
});
