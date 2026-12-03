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

async function requirePlatformRole(userId:string,allowed:string[]) {
 const {records}=await zite.platformRoles.findAll({filters:{userId,active:true},limit:50});
 const roles=records.map(r=>r.role??'');
 if(!roles.some(role=>allowed.includes(role)))throw new ZiteError('FORBIDDEN','You do not have permission to perform this moderation action');
 return roles.includes('Owner')?'Owner':roles.includes('Admin')?'Admin':'Moderator';
}

export const claimPlatformOwner = signedInFn({
 method:'POST',
 description:'Claims the protected owner role for the configured platform owner',
}).handler(async ({context})=>{
 const ownerEmail=process.env.ZITE_INKREALM_OWNER_EMAIL;
 if(!ownerEmail||!context.user.email||context.user.email.toLowerCase()!==ownerEmail.trim().toLowerCase())
   throw new ZiteError('FORBIDDEN','Owner email is not configured for this account. The workspace owner must set the ZITE_INKREALM_OWNER_EMAIL secret.');
 const {records}=await zite.platformRoles.findAll({filters:{role:'Owner',active:true},limit:10});
 if(records.some(r=>r.userId!==context.user.id))throw new ZiteError('CONFLICT','A platform owner is already assigned. Owner transfer requires a separate protected process.');
 if(!records.some(r=>r.userId===context.user.id))await zite.platformRoles.create({record:{
   userId:context.user.id,role:'Owner',scope:'Platform',active:true,grantedByUserId:context.user.id,grantNotes:'Initial owner bootstrap verified against configured owner email.',
 }});
 return {owner:true};
});

export const getMyPlatformRole = signedInFn({
 method:'GET',
 description:'Returns the signed-in user platform role',
}).handler(async ({context})=>{
 const {records}=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});
 return records.map(r=>r.role??'Reader');
});

export const listModerationQueue = signedInFn({
 method:'GET',
 description:'Lists pending story and chapter submissions for authorized reviewers',
}).handler(async ({context})=>{
 await requirePlatformRole(context.user.id,['Owner','Admin','Moderator']);
 const {records}=await zite.moderationAndAudit.findAll({filters:{caseStatus:'Open',caseType:'Story Submission'},sort:[{field:'createdAt',direction:'asc'}],limit:100});
 const rows:Array<{caseId:string;targetType:'Story'|'Chapter';targetId:string;title:string;content:string;status:string;author:string;createdAt:string}>=[];
 for(const item of records){
  if(item.targetType==='Story'&&item.targetId){
   const story=await zite.stories.findOne({id:item.targetId});
   if(story)rows.push({caseId:item.id,targetType:'Story',targetId:story.id,title:story.storyTitle??'Untitled',content:story.synopsis??'',status:story.storyStatus??'Submitted',author:story.author??'',createdAt:item.createdAt??''});
  }else if(item.targetType==='Chapter'&&item.targetId){
   const chapter=await zite.chapters.findOne({id:item.targetId});
   if(chapter)rows.push({caseId:item.id,targetType:'Chapter',targetId:chapter.id,title:chapter.chapterTitle??'Chapter',content:chapter.chapterBody??'',status:chapter.publicationStatus??'Submitted',author:chapter.authorId??'',createdAt:item.createdAt??''});
  }
 }
 return rows;
});

export const reviewSubmission = signedInFn({
 method:'POST',
 description:'Approves or rejects a pending story or chapter submission',
}).validator(z.object({caseId:z.string(),decision:z.enum(['Approve','Reject']),notes:z.string().trim().min(3).max(2000)}))
.handler(async ({data,context})=>{
 await requirePlatformRole(context.user.id,['Owner','Admin','Moderator']);
 const item=await zite.moderationAndAudit.findOne({id:data.caseId});
 if(!item||item.caseStatus!=='Open'||item.caseType!=='Story Submission')throw new ZiteError('NOT_FOUND','Pending submission case not found');
 if(item.targetType==='Story'&&item.targetId){
  const story=await zite.stories.findOne({id:item.targetId});
  if(!story||story.storyStatus!=='Submitted')throw new ZiteError('CONFLICT','This story is no longer pending review');
  await zite.stories.update({id:story.id,record:{storyStatus:data.decision==='Approve'?'Approved':'Rejected'}});
 }else if(item.targetType==='Chapter'&&item.targetId){
  const chapter=await zite.chapters.findOne({id:item.targetId});
  if(!chapter||chapter.publicationStatus!=='Submitted')throw new ZiteError('CONFLICT','This chapter is no longer pending review');
  await zite.chapters.update({id:chapter.id,record:{publicationStatus:data.decision==='Approve'?'Approved':'Draft'}});
 }else throw new ZiteError('BAD_REQUEST','Unsupported moderation target');
 await zite.moderationAndAudit.update({id:item.id,record:{caseStatus:'Actioned',decisionNotes:data.decision+': '+data.notes,reviewedBy:context.user.id}});
 return {reviewed:true,decision:data.decision};
});

export const publishApprovedStory = signedInFn({
 method:'POST',
 description:'Publishes a story after moderation has approved it',
}).validator(z.object({storyId:z.string()}))
.handler(async ({data,context})=>{
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 if(story.storyStatus!=='Approved')throw new ZiteError('CONFLICT','This story must be approved by moderation before publication');
 await zite.stories.update({id:story.id,record:{storyStatus:'Published'}});
 return {published:true};
});

export const publishApprovedChapter = signedInFn({
 method:'POST',
 description:'Publishes an approved chapter of the author’s published story',
}).validator(z.object({chapterId:z.string()}))
.handler(async ({data,context})=>{
 const chapter=await zite.chapters.findOne({id:data.chapterId});
 if(!chapter||chapter.authorId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned chapter found');
 const story=await zite.stories.findOne({id:chapter.storyId??''});
 if(!story||story.ownerUserId!==context.user.id||story.storyStatus!=='Published')throw new ZiteError('FORBIDDEN','Publish the approved story first');
 if(chapter.publicationStatus!=='Approved')throw new ZiteError('CONFLICT','This chapter must be approved before publication');
 await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Published',publishedAt:new Date().toISOString()}});
 const {records}=await zite.chapters.findAll({filters:{storyId:story.id,publicationStatus:'Published'},limit:2000});
 await zite.stories.update({id:story.id,record:{chapterCount:records.length+1}});
 return {published:true};
});

export const grantPlatformRole = signedInFn({
 method:'POST',
 description:'Lets the protected owner assign a non-owner platform role',
}).validator(z.object({userId:z.string(),role:z.enum(['Admin','Moderator','Author','Reader']),notes:z.string().trim().min(3).max(1000)}))
.handler(async ({data,context})=>{
 await requirePlatformRole(context.user.id,['Owner']);
 const {records:targetRoles}=await zite.platformRoles.findAll({filters:{userId:data.userId,active:true},limit:20});
 if(targetRoles.some(r=>r.role==='Owner'))throw new ZiteError('FORBIDDEN','The protected Owner role cannot be changed through ordinary role assignment');
 await zite.platformRoles.bulkCreate({records:[{userId:data.userId,role:data.role,scope:'Platform',active:true,grantedByUserId:context.user.id,grantNotes:data.notes}],matchOn:['userId','scope']});
 return {granted:true};
});

export const listMyStoryKnowledge = signedInFn({
 method:'GET',
 description:'Lists private story knowledge owned by the signed-in author',
}).validator(z.object({storyId:z.string().optional()}))
.handler(async ({data,context})=>{
 if(data.storyId&&data.storyId!=='GLOBAL'){
  const story=await zite.stories.findOne({id:data.storyId});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 }
 const filters:any={ownerUserId:context.user.id};
 if(data.storyId)filters.storyId={in:[data.storyId,'GLOBAL']};
 const {records}=await zite.storyKnowledge.findAll({filters,sort:[{field:'createdAt',direction:'desc'}],limit:1000});
 return records.map(k=>({id:k.id,storyId:k.storyId??'GLOBAL',type:k.entryType??'Story Bible',title:k.entryTitle??'Untitled entry',content:k.entryContent??'',status:k.canonStatus??'Draft',sourceChapterId:k.sourceChapterId??''}));
});

export const createStoryKnowledge = signedInFn({
 method:'POST',
 description:'Creates a private StoryVault or Author Rules entry',
}).validator(z.object({
 storyId:z.string(),
 type:z.enum(['Story Bible','Character','World Entity','Timeline Event','Author Rule','Task','Plot Idea','Research Note']),
 title:z.string().trim().min(1).max(180),
 content:z.string().trim().min(1).max(20000),
}))
.handler(async ({data,context})=>{
 if(data.storyId!=='GLOBAL'){
  const story=await zite.stories.findOne({id:data.storyId});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 }
 const record=await zite.storyKnowledge.create({record:{
  storyId:data.storyId,entryType:data.type,entryTitle:data.title,entryContent:data.content,
  canonStatus:'Draft',sourceChapterId:null,ownerUserId:context.user.id,
 }});
 return {id:record.id,created:true};
});

export const updateStoryKnowledge = signedInFn({
 method:'POST',
 description:'Updates or archives a StoryVault entry owned by the author',
}).validator(z.object({entryId:z.string(),title:z.string().trim().min(1).max(180),content:z.string().trim().min(1).max(20000),status:z.enum(['Draft','Canon','Archived'])}))
.handler(async ({data,context})=>{
 const entry=await zite.storyKnowledge.findOne({id:data.entryId});
 if(!entry||entry.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned knowledge entry found');
 if(entry.storyId&&entry.storyId!=='GLOBAL'){
  const story=await zite.stories.findOne({id:entry.storyId});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','This entry is outside your work');
 }
 await zite.storyKnowledge.update({id:entry.id,record:{entryTitle:data.title,entryContent:data.content,canonStatus:data.status}});
 return {saved:true};
});

export const listPublicStoryReviews = publicFn({
 method:'GET',
 description:'Lists visible reviews for a published story',
}).validator(z.object({storyId:z.string()}))
.handler(async ({data})=>{
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.storyStatus!=='Published')return [];
 const {records}=await zite.reviewsAndComments.findAll({filters:{targetStoryOrChapterId:data.storyId,moderationStatus:'Visible'},sort:[{field:'createdAt',direction:'desc'}],limit:100});
 return records.map(r=>({id:r.id,rating:r.rating??0,content:r.content??'',authorId:r.authorUserId??'',createdAt:r.createdAt??''}));
});

export const submitStoryReview = signedInFn({
 method:'POST',
 description:'Creates or updates the signed-in reader’s rating and review',
}).validator(z.object({storyId:z.string(),rating:z.number().int().min(1).max(5),content:z.string().trim().max(4000).default('')}))
.handler(async ({data,context})=>{
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','No published story found');
 if(story.ownerUserId===context.user.id)throw new ZiteError('FORBIDDEN','Authors cannot rate their own story');
 const existing=await zite.reviewsAndComments.findOne({filters:{targetStoryOrChapterId:data.storyId,authorUserId:context.user.id}});
 if(existing)await zite.reviewsAndComments.update({id:existing.id,record:{rating:data.rating,content:data.content,moderationStatus:'Visible'}});
 else await zite.reviewsAndComments.create({record:{targetStoryOrChapterId:data.storyId,authorUserId:context.user.id,content:data.content,rating:data.rating,parentCommentId:null,moderationStatus:'Visible'}});
 const {records}=await zite.reviewsAndComments.findAll({filters:{targetStoryOrChapterId:data.storyId,moderationStatus:'Visible'},limit:2000});
 const rated=records.filter(r=>typeof r.rating==='number'&&r.rating>0);
 const average=rated.length?Math.round((rated.reduce((sum,r)=>sum+(r.rating??0),0)/rated.length)*100)/100:0;
 await zite.stories.update({id:story.id,record:{rating:average}});
 return {saved:true,average,count:rated.length};
});
