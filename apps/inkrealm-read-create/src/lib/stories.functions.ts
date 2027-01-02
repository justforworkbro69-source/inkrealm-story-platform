import { createTableClient } from 'zitejs/runtime';
import { purgeStory, purgeChapterRecords, refreshStoryStats, syncFirstChapterApproval } from './story-lifecycle.server';
import { publicFn, signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { z } from 'zod';
import OpenAI from 'openai';
import { integrations } from 'zitejs/integrations';
import { Email } from 'zitejs/email';
import { normaliseGenreList, resolvePrimaryGenre, genreFilterForms, normaliseGenreKey } from '@project/components/platform/genre-catalogue';
import { effectiveRoles, isPendingStaffRow, composeGrantNotes } from '@project/components/platform/permissions';
import { createWithOptionalFields, optionalField, findAllRows, listAuthUsers, findAuthUser, publicAccountName, requireNotRestricted, requirePlatformRole as requirePlatformRoleGate } from './platform-core.server';
import { Mutex } from 'async-mutex';
import { requireAuthorFeature } from '@project/components/platform/author-features.server';
import { isSafeAssetUrl, UNSAFE_ASSET_URL_MESSAGE } from '@project/components/platform/asset-urls';
import { isValidMemberId } from '@project/components/platform/member-id';
import { SUBMIT_STORY_BEFORE_PUBLISH_NOTICE, storyNeedsReviewSubmission } from '@project/components/platform/publishing-guards';
const safeAsset = () => z.string().url().max(2000).refine(isSafeAssetUrl, { error: UNSAFE_ASSET_URL_MESSAGE });

const chapterOpenEvents = createTableClient<any,any>('ChapterOpenEvents');
const chapterReadingSignals = createTableClient<any,any>('ChapterReadingSignals');
const readerCollections = createTableClient<any,any>('ReaderCollections');
const readerCollectionStories = createTableClient<any,any>('ReaderCollectionStories');
const platformInvitations = createTableClient<any, any>('PlatformInvitations');
const userSafetyControls = createTableClient<any, any>('UserSafetyControls');
const authorRightsDeclarations = createTableClient<any, any>('AuthorRightsDeclarations');
const platformNotifications = createTableClient<any, any>('PlatformNotifications');
const chapterPollVotesTable=createTableClient<any,any>('ChapterPollVotes');
const guildPosts=createTableClient<any,any>('GuildHallPosts');
const guildReplies=createTableClient<any,any>('GuildHallReplies');

// Recorded chapter opens are capped per chapter per window so scripted beaconing
// cannot inflate "most read"/"trending" metrics without bound.
const OPEN_EVENT_WINDOW_MS=60_000;
const OPEN_EVENT_WINDOW_LIMIT=120;

async function ensurePermanentStoryId(story: any, submittedAt = new Date()): Promise<string> {
 if (story.storyId) return story.storyId;
 const persisted = story.storySequence != null ? story : await zite.stories.findOne({ id: story.id });
 const sequence = Number(persisted?.storySequence);
 if (!Number.isSafeInteger(sequence) || sequence < 1) throw new ZiteError('CONFLICT', 'INKREALM could not issue a permanent Story ID. Please contact support before retrying.');
 const pad = (value: number) => String(value).padStart(2, '0');
 const issued = pad(submittedAt.getUTCHours()) + pad(submittedAt.getUTCMinutes()) + pad(submittedAt.getUTCDate()) + pad(submittedAt.getUTCMonth() + 1) + String(submittedAt.getUTCFullYear()) + String(sequence).padStart(2, '0');
 await zite.stories.update({ id: story.id, record: { storyId: issued } });
 return issued;
}


export const listPublishedStories = publicFn({
  method: 'GET',
  description: 'Lists approved published stories for public discovery',
}).handler(async () => {
  const records = await findAllRows<any>(zite.stories, {
    filters: { storyStatus: 'Published' },
    sort: [{ field: 'createdAt', direction: 'desc' }],
  });
  const seriesIds=[...new Set(records.map(story=>story.seriesId).filter((id):id is string=>Boolean(id)))];
  const seriesRecords=seriesIds.length?(await findAllRows<any>(zite.authorSeries,{})).filter(s=>seriesIds.includes(s.id)&&s.seriesStatus==='Published'):[];
  const seriesNames=new Map(seriesRecords.map(s=>[s.id,s.seriesTitle??'Series']));
  const publishedChapters=await findAllRows<any>(zite.chapters,{filters:{publicationStatus:'Published'},sort:[{field:'publishedAt',direction:'desc'}]});
  const scheduledChapters=await findAllRows<any>(zite.chapters,{filters:{publicationStatus:'Scheduled'},sort:[{field:'scheduledPublishAt',direction:'asc'}]});
  const recentOpenResult=await zite.sql({query:`SELECT "storyId", COUNT(*) FILTER (WHERE "openedAt">=now()-interval '7 days')::int AS "opens7d", COUNT(*) FILTER (WHERE "openedAt">=now()-interval '24 hours')::int AS "opens24h" FROM "ChapterOpenEvents" WHERE "openedAt">=now()-interval '7 days' GROUP BY "storyId"`});
  const recentOpensByStory=new Map<string,{opens7d:number;opens24h:number}>((recentOpenResult.rows??[]).map((row:any)=>[String(row.storyId),{opens7d:Number(row.opens7d??0),opens24h:Number(row.opens24h??0)}]));
  const authorStoryCounts=new Map<string,number>();
  for(const story of records){const authorId=story.ownerUserId??'';if(authorId)authorStoryCounts.set(authorId,(authorStoryCounts.get(authorId)??0)+1);}
  const latestByStory=new Map<string,string>();const nextReleaseByStory=new Map<string,string>();
  for(const chapter of publishedChapters){const storyId=chapter.storyId??'';const stamp=chapter.publishedAt??chapter.createdAt??'';if(storyId&&stamp&&!latestByStory.has(storyId))latestByStory.set(storyId,stamp);}
  for(const chapter of scheduledChapters){const storyId=chapter.storyId??'',stamp=chapter.scheduledPublishAt??'';if(storyId&&stamp&&new Date(stamp).getTime()>Date.now()&&!nextReleaseByStory.has(storyId))nextReleaseByStory.set(storyId,stamp);}
  return records.map((story) => ({
    id: story.id,
    storyId: story.storyId ?? '',
    homepageSections:story.homepageSections??[],
    title: story.storyTitle ?? 'Untitled story',
    authorId:story.ownerUserId??'',
    authorStoryCount:authorStoryCounts.get(story.ownerUserId??'')??0,
    trendingOpens7d:recentOpensByStory.get(story.id)?.opens7d??0,
    trendingOpens24h:recentOpensByStory.get(story.id)?.opens24h??0,
    createdAt:story.createdAt??'',
    lastUpdatedAt:latestByStory.get(story.id)??story.createdAt??'',
    nextReleaseAt:nextReleaseByStory.get(story.id)??'',
    author: story.author ?? 'INKREALM Author',
    synopsis: story.synopsis ?? '',
    genres: story.genres ?? [],
    tags: story.tags ?? [],
    rating: story.rating ?? 0,
    chapterCount: story.chapterCount ?? 0,
    opens: story.totalChapterOpens ?? 0,
    cover: story.coverImage?.[0]?.url ?? null,
    status: story.publicationType ?? 'Ongoing',
    seriesName:seriesNames.get(story.seriesId??'')??'',
    seriesOrder:story.seriesOrder??0,
    audienceRating:story.audienceRating??'General Audience',
    contentWarnings:story.contentWarnings??[],
    language:story.language??'English',
    aiAssisted:Boolean(story.aiAssisted),
    aiDisclosure:story.aiDisclosure??'',
  }));
});

export const searchPublishedStories = publicFn({
  method: 'GET',
  description: 'Searches and paginates the published story catalogue on the server',
}).validator(z.object({
  query: z.string().trim().max(120).default(''),
  genre: z.string().trim().max(100).default(''),
  tag: z.string().trim().max(100).default(''),
  status: z.enum(['', 'Ongoing', 'Completed', 'Hiatus']).default(''),
  view: z.enum(['all', 'published', 'rated', 'upcoming', 'fantasy', 'fresh', 'most_read', 'new_voices', 'trending', 'recently_updated']).default('all'),
  sort: z.enum(['popular', 'rating', 'newest', 'title']).default('popular'),
  page: z.number().int().min(1).max(10000).default(1),
})).handler(async ({ data }) => {
  const pageSize = 24;
  const offset = (data.page - 1) * pageSize;
  const where = `
    s."storyStatus" = 'Published'
    AND ($1 = '' OR LOWER(COALESCE(s."storyTitle",'')) LIKE '%' || LOWER($1) || '%'
      OR LOWER(COALESCE(s."author",'')) LIKE '%' || LOWER($1) || '%'
      OR LOWER(COALESCE(s."synopsis",'')) LIKE '%' || LOWER($1) || '%'
      OR LOWER(COALESCE(s."genres"::text,'')) LIKE '%' || LOWER($1) || '%'
      OR LOWER(COALESCE(s."tags"::text,'')) LIKE '%' || LOWER($1) || '%')
    AND ($2 = '' OR s."genres" ? $2 OR s."genres" ?| string_to_array($6, chr(31)))
    AND ($3 = '' OR s."tags" ? $3)
    AND ($4 = '' OR s."publicationType" = $4)
    AND ($5 <> 'rated' OR COALESCE(s."homepageSections",'[]'::jsonb) ? 'Top Rated' OR COALESCE(s."rating",0) >= 4.5)
    AND ($5 <> 'upcoming' OR COALESCE(s."homepageSections",'[]'::jsonb) ? 'Upcoming Releases' OR EXISTS (
      SELECT 1 FROM "Chapters" c WHERE c."storyId" = s.id::text
      AND c."publicationStatus" = 'Scheduled' AND c."scheduledPublishAt" > now()))
    AND ($5 <> 'trending' OR COALESCE(s."homepageSections",'[]'::jsonb) ? 'Trending Now' OR EXISTS (SELECT 1 FROM "ChapterOpenEvents" e WHERE e."storyId"=s.id::text AND e."openedAt">=now()-interval '7 days'))
    AND ($5 <> 'fantasy' OR s."genres" ?| ARRAY['Fantasy','Lord','Cultivation','System'])
  `;
  const effectiveSort = data.view === 'published' ? 'published' : data.view === 'rated' ? 'rating' : data.view === 'upcoming' ? 'upcoming' : data.view === 'fresh' ? 'fresh' : data.view === 'new_voices' ? 'new_voices' : data.view === 'trending' ? 'trending' : data.view === 'recently_updated' ? 'recently_updated' : data.view === 'most_read' ? 'most_read' : data.sort;
  const orderBy = effectiveSort === 'rating'
    ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Top Rated' THEN 1 ELSE 0 END DESC, COALESCE(s."rating",0) DESC, s.created_at DESC, s.id ASC`
    : effectiveSort === 'published'
      ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Published Stories' THEN 1 ELSE 0 END DESC, s.created_at DESC, s.id ASC`
    : effectiveSort === 'fresh'
      ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Fresh Stories' THEN 1 ELSE 0 END DESC, s.created_at DESC, s.id ASC`
    : effectiveSort === 'newest'
      ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Discover Stories' THEN 1 ELSE 0 END DESC, s.created_at DESC, s.id ASC`
      : effectiveSort === 'title'
        ? 'LOWER(s."storyTitle") ASC, s.id ASC'
         : effectiveSort === 'new_voices'
          ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'New Voices' THEN 1 ELSE 0 END DESC, (SELECT COUNT(*) FROM "Stories" a WHERE a."ownerUserId"=s."ownerUserId" AND a."storyStatus"='Published') ASC, COALESCE(s."totalChapterOpens",0) ASC, s.created_at DESC, s.id ASC`
        : effectiveSort === 'trending'
          ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Trending Now' THEN 1 ELSE 0 END DESC, (SELECT COUNT(*) FROM "ChapterOpenEvents" e WHERE e."storyId"=s.id::text AND e."openedAt">=now()-interval '7 days') DESC, s.created_at DESC, s.id ASC`
        : effectiveSort === 'recently_updated'
          ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Recently Updated' THEN 1 ELSE 0 END DESC, (SELECT COALESCE(c."publishedAt",c.created_at) FROM "Chapters" c WHERE c."storyId"=s.id::text AND c."publicationStatus"='Published' ORDER BY c."publishedAt" DESC NULLS LAST,c.created_at DESC LIMIT 1) DESC NULLS LAST, s.created_at DESC, s.id ASC`
        : effectiveSort === 'most_read'
          ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Most Read in INKREALM' THEN 1 ELSE 0 END DESC, COALESCE(s."totalChapterOpens",0) DESC, s.created_at DESC, s.id ASC`
        : effectiveSort === 'upcoming'
          ? `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Upcoming Releases' THEN 1 ELSE 0 END DESC, (SELECT c."scheduledPublishAt" FROM "Chapters" c WHERE c."storyId"=s.id::text AND c."publicationStatus"='Scheduled' AND c."scheduledPublishAt">now() ORDER BY c."scheduledPublishAt" ASC LIMIT 1) ASC NULLS LAST, s.id ASC`
          : `CASE WHEN COALESCE(s."homepageSections",'[]'::jsonb) ? 'Discover Stories' THEN 1 ELSE 0 END DESC, COALESCE(s."totalChapterOpens",0) DESC, s.created_at DESC, s.id ASC`;
  // Genre matching accepts the selected genre plus its catalogue key, name,
  // aliases and child-genre forms. They ride as ONE bound parameter ($6): a
  // US-separated string split inside SQL, so the count and page queries below
  // both reference the same $1..$6 list and the extra values bound for
  // LIMIT/OFFSET stay in $7/$8 (this was previously mis-bound).
  const genreForms = data.genre ? [...new Set([normaliseGenreKey(data.genre), ...genreFilterForms(data.genre)])].filter(Boolean).join('\u001f') : '';
  const params = [data.query, data.genre, data.tag, data.status, data.view, genreForms];
  const [countResult, pageResult] = await Promise.all([
    zite.sql({ query: 'SELECT COUNT(*) AS total FROM "Stories" s WHERE ' + where, params }),
    zite.sql({
      query: `
        SELECT s.id, COALESCE(s."storyId",'') AS "storyId", s."storyTitle" AS title, s."ownerUserId" AS "authorId",
          s.created_at AS "createdAt", COALESCE(s."author",'INKREALM Author') AS author,
          COALESCE(s."synopsis",'') AS synopsis, COALESCE(s."genres",'[]'::jsonb) AS genres,
          COALESCE(s."tags",'[]'::jsonb) AS tags, COALESCE(s."rating",0) AS rating,
          COALESCE(s."chapterCount",0) AS "chapterCount", COALESCE(s."totalChapterOpens",0) AS opens,
          COALESCE(s."coverImage"->0->>'url','') AS cover,
          COALESCE(s."publicationType",'Ongoing') AS status,
          COALESCE(s."audienceRating",'General Audience') AS "audienceRating",
          COALESCE(s."contentWarnings",'[]'::jsonb) AS "contentWarnings",
          COALESCE(s."language",'English') AS language,
          COALESCE(s."aiAssisted",false) AS "aiAssisted",
          COALESCE(s."aiDisclosure",'') AS "aiDisclosure",
          COALESCE(s."homepageSections",'[]'::jsonb) AS "homepageSections",
          (SELECT COUNT(*) FROM "Stories" a WHERE a."ownerUserId"=s."ownerUserId" AND a."storyStatus"='Published') AS "authorStoryCount",
          (SELECT COUNT(*) FROM "ChapterOpenEvents" e WHERE e."storyId"=s.id::text AND e."openedAt">=now()-interval '7 days') AS "trendingOpens7d",
          (SELECT COUNT(*) FROM "ChapterOpenEvents" e WHERE e."storyId"=s.id::text AND e."openedAt">=now()-interval '24 hours') AS "trendingOpens24h",
          COALESCE(a."seriesTitle",'') AS "seriesName", COALESCE(s."seriesOrder",0) AS "seriesOrder",
          (SELECT COALESCE(c."publishedAt",c.created_at)::text FROM "Chapters" c
            WHERE c."storyId"=s.id::text AND c."publicationStatus"='Published'
            ORDER BY c."publishedAt" DESC NULLS LAST,c.created_at DESC LIMIT 1) AS "lastUpdatedAt",
          (SELECT c."scheduledPublishAt"::text FROM "Chapters" c
            WHERE c."storyId"=s.id::text AND c."publicationStatus"='Scheduled' AND c."scheduledPublishAt">now()
            ORDER BY c."scheduledPublishAt" ASC LIMIT 1) AS "nextReleaseAt"
        FROM "Stories" s
        LEFT JOIN "AuthorSeries" a ON a.id::text=s."seriesId" AND a."seriesStatus"='Published'
        WHERE ${where}
        ORDER BY ${orderBy}
        LIMIT $7 OFFSET $8
      `,
      params: [...params, pageSize, offset],
    }),
  ]);
  const total = Number(countResult.rows[0]?.total ?? 0);
  const stories = pageResult.rows.map((row: any) => ({
    id: String(row.id),
    storyId: String(row.storyId ?? ''),
    homepageSections: Array.isArray(row.homepageSections) ? row.homepageSections : [],
    title: String(row.title ?? 'Untitled story'),
    authorId: String(row.authorId ?? ''),
    authorStoryCount: Number(row.authorStoryCount ?? 0),
    trendingOpens7d: Number(row.trendingOpens7d ?? 0),
    trendingOpens24h: Number(row.trendingOpens24h ?? 0),
    createdAt: String(row.createdAt ?? ''),
    lastUpdatedAt: String(row.lastUpdatedAt ?? row.createdAt ?? ''),
    nextReleaseAt: String(row.nextReleaseAt ?? ''),
    author: String(row.author ?? 'INKREALM Author'),
    synopsis: String(row.synopsis ?? ''),
    genres: Array.isArray(row.genres) ? row.genres : [],
    tags: Array.isArray(row.tags) ? row.tags : [],
    rating: Number(row.rating ?? 0),
    chapterCount: Number(row.chapterCount ?? 0),
    opens: Number(row.opens ?? 0),
    cover: String(row.cover ?? '') || null,
    status: String(row.status ?? 'Ongoing'),
    seriesName: String(row.seriesName ?? ''),
    seriesOrder: Number(row.seriesOrder ?? 0),
    audienceRating: String(row.audienceRating ?? 'General Audience'),
    contentWarnings: Array.isArray(row.contentWarnings) ? row.contentWarnings : [],
    language: String(row.language ?? 'English'),
    aiAssisted: Boolean(row.aiAssisted),
    aiDisclosure: String(row.aiDisclosure ?? ''),
  }));
  return { stories, total, page: data.page, pageSize, hasMore: offset + stories.length < total };
});

export const listPublishedSeries = publicFn({method:'GET',description:'Lists published series and only their published novels for reader discovery'}).handler(async()=>{
 const {records:series}=await zite.authorSeries.findAll({filters:{seriesStatus:'Published'},sort:[{field:'createdAt',direction:'desc'}],limit:200});
 const stories=await findAllRows<any>(zite.stories,{filters:{storyStatus:'Published'}});
 return series.map(s=>({id:s.id,title:s.seriesTitle??'Untitled Series',synopsis:s.seriesSynopsis??'',books:stories.filter(n=>n.seriesId===s.id).sort((a,b)=>(a.seriesOrder??999999)-(b.seriesOrder??999999)).map(n=>({id:n.id,title:n.storyTitle??'Untitled story',author:n.author??'INKREALM Author',synopsis:n.synopsis??'',genres:n.genres??[],tags:n.tags??[],rating:n.rating??0,chapterCount:n.chapterCount??0,opens:n.totalChapterOpens??0,cover:n.coverImage?.[0]?.url??null,status:n.publicationType??'Ongoing',seriesName:s.seriesTitle??'Series',seriesOrder:n.seriesOrder??0,audienceRating:n.audienceRating??'General Audience',contentWarnings:n.contentWarnings??[],language:n.language??'English',aiAssisted:Boolean(n.aiAssisted),aiDisclosure:n.aiDisclosure??''}))})).filter(s=>s.books.length>0);
});

export const listPublishedChapters = publicFn({
  method: 'GET',
  description: 'Lists published chapters for a selected public story',
}).validator(z.object({ storyId: z.string() }))
.handler(async ({ data }) => {
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.storyStatus !== 'Published') return [];
  const records = await findAllRows<any>(zite.chapters, {
    filters: { storyId: data.storyId, publicationStatus: 'Published' },
    sort: [{ field: 'chapterNumber', direction: 'asc' }],
  });
  const volumes=await createTableClient<any,any>('StoryVolumes').findAll({filters:{storyId:data.storyId,volumeStatus:'Active'},limit:200});const volumeMap=new Map<string,{title:string;number:number}>();for(const v of volumes.records)volumeMap.set(v.id,{title:v.volumeTitle??'Volume',number:v.volumeNumber??0});
  return records.map((chapter) => ({
    id: chapter.id,
    title: chapter.chapterTitle ?? 'Chapter',
    number: chapter.chapterNumber ?? 0,
    volumeId:chapter.volumeId??'',volumeTitle:volumeMap.get(chapter.volumeId??'')?.title??'',volumeNumber:volumeMap.get(chapter.volumeId??'')?.number??0,
    audienceRating:chapter.audienceRating??'General Audience',
    contentWarnings:chapter.contentWarnings??[],
    opens: chapter.chapterOpens ?? 0,
    preNote:chapter.preChapterAuthorNote??'',postNote:chapter.postChapterAuthorNote??'',
    pollQuestion:chapter.pollQuestion??'',pollOptions:chapter.pollOptions??'',pollPosition:chapter.pollPosition??'Below chapter',pollMaxAnswers:chapter.pollMaximumAnswers??1,pollPublic:Boolean(chapter.pollResultsPublic),pollClosed:Boolean(chapter.pollClosed),
  }));
});

export const getPublishedChapterContent = publicFn({
  method: 'GET',
  description: 'Loads manuscript text only for a selected published chapter',
}).validator(z.object({ chapterId: z.string() }))
.handler(async ({ data }) => {
  const chapter = await zite.chapters.findOne({ id: data.chapterId });
  if (!chapter || chapter.publicationStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'This chapter is not available.');
  const story = await zite.stories.findOne({ id: chapter.storyId ?? '' });
  if (!story || story.storyStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'This story is not available.');
  return {
    id: chapter.id,
    body: chapter.chapterBody ?? '',
    preNote: chapter.preChapterAuthorNote ?? '',
    postNote: chapter.postChapterAuthorNote ?? '',
  };
});

export const getPublishedStoryPage = publicFn({
  method: 'GET',
  description: 'Loads public story details for a shareable story page',
}).validator(z.object({ storyId: z.string() }))
.handler(async ({ data }) => {
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.storyStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'This story is not available.');
  const series = story.seriesId ? await zite.authorSeries.findOne({ id: story.seriesId }) : undefined;
  return {
    id: story.id,
    storyId: story.storyId ?? '',
    authorId: story.ownerUserId ?? '',
    title: story.storyTitle ?? 'Untitled story',
    author: story.author ?? 'INKREALM Author',
    synopsis: story.synopsis ?? '',
    cover: story.coverImage?.[0]?.url ?? null,
    genres: story.genres ?? [],
    tags: story.tags ?? [],
    rating: story.rating ?? 0,
    chapterCount: story.chapterCount ?? 0,
    opens: story.totalChapterOpens ?? 0,
    status: story.publicationType ?? 'Ongoing',
    seriesName: series?.seriesStatus === 'Published' ? series.seriesTitle ?? '' : '',
    seriesOrder: story.seriesOrder ?? 0,
    audienceRating: story.audienceRating ?? 'General Audience',
    contentWarnings: story.contentWarnings ?? [],
    language: story.language ?? 'English',
    aiAssisted: Boolean(story.aiAssisted),
    aiDisclosure: story.aiDisclosure ?? '',
  };
});

export const getPublicAuthorProfile = publicFn({
  method: 'GET',
  description: 'Loads a public author profile and that author’s published stories',
}).validator(z.object({ authorId: z.string() }))
.handler(async ({ data }) => {
  const authorUser = await findAuthUser(data.authorId);
  if (!authorUser) throw new ZiteError('NOT_FOUND', 'This author profile is not available.');
  const profile = authorUser.email
    ? (await zite.readerProfiles.findAll({ filters: { accountEmail: authorUser.email }, limit: 1 })).records[0]
    : undefined;
  const stories = await zite.stories.findAll({
    filters: { ownerUserId: data.authorId, storyStatus: 'Published' },
    sort: [{ field: 'createdAt', direction: 'desc' }],
    limit: 100,
  });
  const rawName = String(authorUser.name ?? '').trim();
  const name = String(profile?.displayName ?? '').trim() || [authorUser.firstName, authorUser.lastName].filter(Boolean).join(' ').trim() || (rawName && rawName !== authorUser.id ? rawName : 'INKREALM Author');
  return {
    id: authorUser.id,
    name,
    memberId: (profile as any)?.memberId ?? null,
    image: profile?.profilePicture?.[0]?.url ?? authorUser.image ?? null,
    cover: (profile as any)?.coverImage?.[0]?.url ?? '',
    joinDate: profile?.createdAt ?? (authorUser as any).createdAt ?? null,
    bio: profile?.bio ?? '',
    stories: stories.records.map(story => ({
      id: story.id,
      title: story.storyTitle ?? 'Untitled story',
      synopsis: story.synopsis ?? '',
      cover: story.coverImage?.[0]?.url ?? null,
      genres: story.genres ?? [],
      rating: story.rating ?? 0,
      chapterCount: story.chapterCount ?? 0,
      status: story.publicationType ?? 'Ongoing',
    })),
  };
});

export const getPublishedChapterPage = publicFn({
  method: 'GET',
  description: 'Loads public chapter content and its story details for a shareable chapter page',
}).validator(z.object({ chapterId: z.string() }))
.handler(async ({ data }) => {
  const chapter = await zite.chapters.findOne({ id: data.chapterId });
  if (!chapter || chapter.publicationStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'This chapter is not available.');
  const story = await zite.stories.findOne({ id: chapter.storyId ?? '' });
  if (!story || story.storyStatus !== 'Published') throw new ZiteError('NOT_FOUND', 'This story is not available.');
  return {
    id: chapter.id,
    storyId: story.id,
    storyTitle: story.storyTitle ?? 'Untitled story',
    title: chapter.chapterTitle ?? 'Chapter',
    number: chapter.chapterNumber ?? 0,
    body: chapter.chapterBody ?? '',
    preNote: chapter.preChapterAuthorNote ?? '',
    postNote: chapter.postChapterAuthorNote ?? '',
    audienceRating: chapter.audienceRating ?? 'General Audience',
    contentWarnings: chapter.contentWarnings ?? [],
    pollPosition: chapter.pollPosition ?? 'Below chapter',
  };
});

export const createStorySubmission = signedInFn({
  method: 'POST',
  description: 'Creates an author-owned story submission for review',
}).validator(z.object({
  title: z.string().trim().min(2).max(160),
  synopsis: z.string().trim().min(30).max(6000),
  genres: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
  primaryGenre: z.string().trim().max(60).optional(),
  tags: z.array(z.string()).max(40),
  coverUrl: z.string().url({ error: 'Upload a cover image before submitting your story.' }).max(2000).refine(isSafeAssetUrl, { error: UNSAFE_ASSET_URL_MESSAGE }),
  firstChapterTitle: z.string().trim().min(1).max(180),
  firstChapterBody: z.string().trim().min(50, { error: 'Your first chapter needs at least 50 characters.' }).max(100000),
  rightsConfirmed: z.literal(true),
  audienceRating: z.string().trim().max(60).default('General Audience').default('General Audience'),
  contentWarnings: z.array(z.string().max(60)).max(40).default([]),
  language: z.string().trim().min(2).max(40).default('English'),
  aiAssisted: z.boolean().default(false),
  aiDisclosure: z.string().trim().max(2000).default(''),
}))
.handler(async ({ data, context }) => {
 await requireAccountNotRestricted(context.user.id);
  const submittedAt = new Date();
  if(data.aiAssisted&&data.aiDisclosure.trim().length<10)throw new ZiteError('BAD_REQUEST','Provide a short AI-assistance disclosure before submitting this story');
  const created = await zite.stories.create({ record: {
    storyTitle: data.title,
    author: publicAccountName(context.user.name, 'INKREALM Author'),
    synopsis: data.synopsis,
    coverImage: data.coverUrl ? [{ url: data.coverUrl, filename: 'story-cover' }] : null,
    genres: normaliseGenreList(data.genres).length ? normaliseGenreList(data.genres) : data.genres,
    ...({ primaryGenre: resolvePrimaryGenre(data.genres, data.primaryGenre) || null } as any),
    tags: data.tags,
    audienceRating: data.audienceRating,
    contentWarnings: data.contentWarnings,
    language: data.language,
    aiAssisted: data.aiAssisted,
    aiDisclosure: data.aiAssisted ? data.aiDisclosure : '',
    storyStatus: 'Submitted',
    publicationType: 'Ongoing',
    rating: 0,
    chapterCount: 0,
    totalChapterOpens: 0,
    ownerUserId: context.user.id,
    storyId: null,
    homepageSections: [],
    homepageRecommendedBy: null,
    homepageRecommendedAt: null,
  }});
  const issuedStoryId = await ensurePermanentStoryId(created, submittedAt);
  await recordAuthorRightsDeclaration(context.user.id, created.id, 'New Story Submission');
  const firstChapter = await zite.chapters.create({ record: { chapterTitle:data.firstChapterTitle, storyId:created.id, authorId:context.user.id, chapterNumber:1, chapterBody:data.firstChapterBody, wordCount:data.firstChapterBody.split(/\s+/).filter(Boolean).length, publicationStatus:'Submitted', chapterOpens:0, publishedAt:null, scheduledPublishAt:null, audienceRating:data.audienceRating, contentWarnings:data.contentWarnings } });
  await zite.moderationAndAudit.create({ record: { targetType:'Chapter', targetId:firstChapter.id, caseType:'Story Submission', caseStatus:'Open', reasonAndEvidence:'Required first chapter submitted together with its parent story for initial moderation approval.', decisionNotes:null, reviewedBy:null } });
  await zite.moderationAndAudit.create({ record: {
    targetType: 'Story',
    targetId: created.id,
    caseType: 'Story Submission',
    caseStatus: 'Open',
    reasonAndEvidence: 'Author submitted this story and confirmed they have the rights to publish it.',
    decisionNotes: null,
    reviewedBy: null,
  }});
  return { id: created.id, storyId: issuedStoryId, title: created.storyTitle ?? data.title, status: 'Submitted' };
});

export const listMyStories = signedInFn({
  method: 'GET',
  description: 'Lists stories owned by the signed-in author',
}).handler(async ({ context }) => {
 await requireAccountNotRestricted(context.user.id);
  await requireAuthorFeature('writer_studio');
  const records = await findAllRows<any>(zite.stories, {
    filters: { ownerUserId: context.user.id },
    sort: [{ field: 'createdAt', direction: 'desc' }],
  });
  const seriesIds=[...new Set(records.map(s=>s.seriesId).filter((id):id is string=>Boolean(id)))];
  const seriesRows=seriesIds.length?(await zite.authorSeries.findAll({filters:{ownerUserId:context.user.id},limit:1000})).records.filter(s=>seriesIds.includes(s.id)):[];
  const seriesNames=new Map(seriesRows.map(s=>[s.id,s.seriesTitle??'Series']));
  const manuscripts=(await zite.novelManuscriptSubmissions.findAll({filters:{ownerUserId:context.user.id},limit:500})).records;
  const uploadedStories=new Set(manuscripts.filter(m=>m.manuscriptFile?.length&&['Draft','Uploaded','Submitted','Under Review'].includes(m.submissionStatus??'')).map(m=>m.storyId).filter(Boolean));
  return records.filter(s => s.storyStatus !== 'Archived').map(s => ({ id:s.id, title:s.storyTitle ?? 'Untitled', status:s.storyStatus ?? 'Draft', chapters:s.chapterCount ?? 0, synopsis:s.synopsis??'', genres:s.genres??[], publicationType:s.publicationType??'Ongoing', seriesId:s.seriesId??'', seriesOrder:s.seriesOrder??0, seriesName:seriesNames.get(s.seriesId??'')??'', manuscriptUploaded:uploadedStories.has(s.id), audienceRating:s.audienceRating??'General Audience', contentWarnings:s.contentWarnings??[], language:s.language??'English', aiAssisted:Boolean(s.aiAssisted), aiDisclosure:s.aiDisclosure??'' }));
});

export const listMyTrashStories = signedInFn({method:'GET',description:'Lists the signed-in author’s archived story projects for restoration'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const {records}=await zite.stories.findAll({filters:{ownerUserId:context.user.id,storyStatus:'Archived'},sort:[{field:'updatedAt',direction:'desc'}],limit:500});
 return records.map(s=>({id:s.id,title:s.storyTitle??'Untitled',previousStatus:s.trashPreviousStatus??'Draft'}));
});

export const archiveMyStory = signedInFn({method:'POST',description:'Moves an author-owned story project to Trash without permanently deleting its content'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story was found');
 if(story.storyStatus==='Archived')throw new ZiteError('CONFLICT','This story is already in Trash');
 if(['Submitted','Under Review'].includes(story.storyStatus??''))throw new ZiteError('CONFLICT','A story under moderation review cannot be moved to Trash');
 const scheduled=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id,publicationStatus:'Scheduled'},limit:2000})).records;
 for(const chapter of scheduled)await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Draft',scheduledPublishAt:null}});
 await zite.stories.update({id:story.id,record:{trashPreviousStatus:story.storyStatus??'Draft',storyStatus:'Archived',nextReleaseAt:null}});
 return {trashed:true,scheduledChaptersReturnedToApproved:scheduled.length};
});

export const restoreMyStory = signedInFn({method:'POST',description:'Restores an author-owned story project from Trash'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id||story.storyStatus!=='Archived')throw new ZiteError('NOT_FOUND','Trashed story not found');
 const previous=story.trashPreviousStatus??'Draft';
 if(['Archived','Submitted','Under Review'].includes(previous))throw new ZiteError('CONFLICT','This story’s previous status cannot be restored automatically');
 await zite.stories.update({id:story.id,record:{storyStatus:previous,trashPreviousStatus:null}});
 return {restored:true,status:previous};
});

export const deleteMyTrashedStory = signedInFn({method:'POST',description:'Permanently deletes one archived story owned by the signed-in author and all of its story content'}).validator(z.object({storyId:z.string(),confirmation:z.literal(true)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id||story.storyStatus!=='Archived')throw new ZiteError('NOT_FOUND','Trashed story not found');
 const deletedChapters=await purgeStory(story.id);
 return{deleted:true,deletedStories:1,deletedChapters};
});

export const emptyMyStoryTrash = signedInFn({method:'POST',description:'Permanently deletes all trashed stories owned by the signed-in author and their chapter content'}).validator(z.object({confirmation:z.literal(true)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const trashed=(await zite.stories.findAll({filters:{ownerUserId:context.user.id,storyStatus:'Archived'},limit:500})).records;
 let deletedStories=0,deletedChapters=0;
 for(const story of trashed){deletedChapters+=await purgeStory(story.id);deletedStories++;}
 return{emptied:true,deletedStories,deletedChapters};
});

export const listMyChapters = signedInFn({
  method: 'GET',
  description: 'Lists chapters for a story owned by the signed-in author',
}).validator(z.object({ storyId: z.string() }))
.handler(async ({ data, context }) => {
 await requireAccountNotRestricted(context.user.id);
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.ownerUserId !== context.user.id) throw new ZiteError('NOT_FOUND', 'No such author work');
  const { records } = await zite.chapters.findAll({
    filters: { storyId: data.storyId, authorId: context.user.id },
    sort: [{ field: 'chapterNumber', direction: 'asc' }],
    limit: 500,
  });
  return records.filter(ch => ch.publicationStatus !== 'Removed').map(ch => ({ id:ch.id, title:ch.chapterTitle??'Untitled chapter', number:ch.chapterNumber??0, status:ch.publicationStatus??'Draft', words:ch.wordCount??0, body:ch.chapterBody??'', scheduledAt:ch.scheduledPublishAt??'', audienceRating:ch.audienceRating??'General Audience', contentWarnings:ch.contentWarnings??[] }));
});

export const listMyTrashChapters = signedInFn({method:'GET',description:'Lists removed chapters in an author-owned story so they can be restored'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 const {records}=await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id,publicationStatus:'Removed'},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000});
 return records.map(ch=>({id:ch.id,title:ch.chapterTitle??'Untitled chapter',number:ch.chapterNumber??0,previousStatus:ch.trashPreviousStatus??'Draft'}));
});

export const deleteMyChapter = signedInFn({method:'POST',description:'Moves an author-owned draft or approved chapter to Trash without permanently deleting it'}).validator(z.object({chapterId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const chapter=await zite.chapters.findOne({id:data.chapterId});
 if(!chapter||chapter.authorId!==context.user.id||!['Draft','Approved'].includes(chapter.publicationStatus??''))throw new ZiteError('FORBIDDEN','Only draft or approved chapters can be moved to Trash. Published or under-review chapters are protected.');
 const story=await zite.stories.findOne({id:chapter.storyId??''});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','This chapter is outside your writing workspace');
 await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Removed',scheduledPublishAt:null,trashPreviousStatus:chapter.publicationStatus??'Draft'}});
 return {trashed:true};
});

export const restoreMyChapter = signedInFn({method:'POST',description:'Restores an author-owned chapter from Trash'}).validator(z.object({chapterId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const chapter=await zite.chapters.findOne({id:data.chapterId});
 if(!chapter||chapter.authorId!==context.user.id||chapter.publicationStatus!=='Removed')throw new ZiteError('NOT_FOUND','Trashed chapter not found');
 const story=await zite.stories.findOne({id:chapter.storyId??''});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','This chapter is outside your writing workspace');
 const previous=['Draft','Approved'].includes(chapter.trashPreviousStatus??'')?chapter.trashPreviousStatus:'Draft';
 await zite.chapters.update({id:chapter.id,record:{publicationStatus:previous,trashPreviousStatus:null}});
 return {restored:true,status:previous};
});

export const saveChapterDraft = signedInFn({
  method: 'POST',
  description: 'Creates or updates an author-owned chapter in the shared writing workspace',
}).validator(z.object({
  storyId: z.string(),
  chapterId: z.string().optional(),
  title: z.string().trim().min(1).max(180),
  body: z.string().max(100000),
  preserveVersion: z.boolean().default(true),
  audienceRating: z.string().trim().max(60).default('General Audience').default('General Audience'),
  contentWarnings: z.array(z.string().max(60)).max(40).default([]),
}))
.handler(async ({ data, context }) => {
 await requireAccountNotRestricted(context.user.id);
  await requireAuthorFeature('chapter_workshop');
  const story = await zite.stories.findOne({ id: data.storyId });
  if (!story || story.ownerUserId !== context.user.id) throw new ZiteError('NOT_FOUND', 'No such author work');
  if (data.chapterId) {
    const chapter = await zite.chapters.findOne({ id: data.chapterId });
    if (!chapter || chapter.storyId !== data.storyId || chapter.authorId !== context.user.id || !['Draft','Approved'].includes(chapter.publicationStatus ?? '')) {
      throw new ZiteError('FORBIDDEN', 'Only draft or approved chapters can be edited here. Published chapters are protected; create a draft copy in Writer Studio to revise them, and submit that copy for review.');
    }
    // Preserve the prior manuscript before changing it. A failed snapshot prevents
    // the update, so the author never loses the previous saved draft.
    if (data.preserveVersion && ((chapter.chapterBody ?? '') !== data.body || (chapter.chapterTitle ?? '') !== data.title)) {
      await zite.chapterDraftVersions.create({record:{
        versionLabel:'Before edit · '+new Date().toLocaleString('en-GB'),
        chapterId:chapter.id,storyId:data.storyId,authorUserId:context.user.id,
        chapterTitle:chapter.chapterTitle??'Untitled chapter',chapterBody:chapter.chapterBody??'',
        wordCount:chapter.wordCount??0,snapshotReason:'Automatic snapshot before draft edit',
        snapshotCreatedAt:new Date().toISOString(),
      }});
    }
    await zite.chapters.update({ id: chapter.id, record: {
      chapterTitle:data.title, chapterBody:data.body, wordCount:data.body.trim()?data.body.trim().split(/\s+/).length:0,
      audienceRating:data.audienceRating, contentWarnings:data.contentWarnings,
      ...(chapter.publicationStatus === 'Approved' ? { publicationStatus:'Draft' } : {}),
    }});
    await syncFirstChapterApproval(data.storyId);
    return { id:chapter.id, saved:true };
  }
  const { records: existing } = await zite.chapters.findAll({ filters:{storyId:data.storyId}, sort:[{field:'chapterNumber',direction:'desc'}], limit:1 });
  const number = (existing[0]?.chapterNumber??0)+1;
  const created = await zite.chapters.create({ record:{
    chapterTitle:data.title, storyId:data.storyId, authorId:context.user.id, chapterNumber:number,
    chapterBody:data.body, publicationStatus:'Draft', chapterOpens:0,
    publishedAt:null, wordCount:data.body.trim()?data.body.trim().split(/\s+/).length:0,
    audienceRating:data.audienceRating, contentWarnings:data.contentWarnings,
  }});
  return { id:created.id, saved:true };
});

export const submitChapterForReview = signedInFn({
  method: 'POST',
  description: 'Submits an author-owned chapter draft for moderation review',
}).validator(z.object({ chapterId:z.string() }))
.handler(async ({ data, context }) => {
 await requireAccountNotRestricted(context.user.id);
  await requireAuthorFeature('publishing_bridge');
  const chapter = await zite.chapters.findOne({ id:data.chapterId });
  if (!chapter || chapter.authorId!==context.user.id || chapter.publicationStatus!=='Draft') throw new ZiteError('NOT_FOUND','No editable chapter draft found');
  const story = await zite.stories.findOne({ id:chapter.storyId ?? '' });
  if (!story || story.ownerUserId!==context.user.id) throw new ZiteError('FORBIDDEN','You do not own this story');
  const ordered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));
  if(ordered[0]?.id!==chapter.id)throw new ZiteError('CONFLICT','Only the first chapter requires moderation. Later chapters can be published or scheduled directly after the story and first chapter are approved and published.');
  if(story.storyStatus!=='Submitted')throw new ZiteError('CONFLICT','Submit the story and first chapter together for initial review.');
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
 await requireAccountNotRestricted(context.user.id);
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
 await requireAccountNotRestricted(context.user.id);
  const items=await findAllRows<any>(zite.libraryAndFollows,{filters:{readerId:context.user.id,targetType:'Story'}});
  const savedIds=[...new Set(items.map(i=>i.targetId).filter((id):id is string=>Boolean(id)))];
  if(!savedIds.length)return [];
  // Load exactly the saved stories by id (batched lookups) instead of scanning
  // and silently truncating the whole published catalogue.
  const saved=new Set(savedIds);
  const stories:any[]=[];
  for(let i=0;i<savedIds.length;i+=25){
    const batch=await Promise.all(savedIds.slice(i,i+25).map(id=>zite.stories.findOne({id})));
    for(const s of batch)if(s&&s.storyStatus==='Published'&&saved.has(s.id))stories.push(s);
  }
  return stories.map(s=>({
    id:s.id,title:s.storyTitle??'Untitled',author:s.author??'INKREALM Author',
    synopsis:s.synopsis??'',genres:s.genres??[],tags:s.tags??[],rating:s.rating??0,
    chapterCount:s.chapterCount??0,opens:s.totalChapterOpens??0,cover:s.coverImage?.[0]?.url??null,
    status:s.publicationType??'Ongoing',
  }));
});

export const saveReaderProgress = signedInFn({
  method:'POST',
  description:'Saves the signed-in reader position in a published chapter',
}).validator(z.object({
  // Contract shared by every INKREALM client:
  // - position: the reader's last scroll offset in page pixels — the same unit
  //   Continue Reading restores with window.scrollTo.
  // - progressPercent: chapter progress 0..100 at the time of saving.
  // - durationSeconds: TOTAL seconds the reader has spent in this chapter so
  //   far (cumulative per session — the server keeps the maximum), not a delta.
  chapterId:z.string(),position:z.number().int().min(0).max(100000000).default(0),progressPercent:z.number().int().min(0).max(100).default(0),durationSeconds:z.number().int().min(0).max(86400).default(0)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
  const chapter=await zite.chapters.findOne({id:data.chapterId});
  if(!chapter||chapter.publicationStatus!=='Published')throw new ZiteError('NOT_FOUND','No published chapter found');
  const story=await zite.stories.findOne({id:chapter.storyId??''});
  if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','No published story found');
  await zite.readingProgress.bulkCreate({records:[{
    readerId:context.user.id,storyId:story.id,chapterId:chapter.id,lastReadingPosition:data.position,
  }],matchOn:['readerId','storyId']});
  const sessionKey=context.user.id+'_'+chapter.id;
  const prior=await chapterReadingSignals.findOne({filters:{sessionKey}});
  const now=new Date().toISOString();
  await chapterReadingSignals.bulkCreate({records:[{
    sessionKey,readerUserId:context.user.id,storyId:story.id,chapterId:chapter.id,
    progressPercent:Math.max(Number(prior?.progressPercent??0),data.progressPercent),
    completed:Boolean(prior?.completed)||data.progressPercent>=90,
    startedAt:prior?.startedAt??now,lastSeenAt:now,
    readDurationSeconds:Math.max(Number(prior?.readDurationSeconds??0),data.durationSeconds),
  }],matchOn:['sessionKey']});
  return {saved:true,storyId:story.id,chapterId:chapter.id,progressPercent:data.progressPercent};
});

export const getMyReaderPreferences = signedInFn({
  method:'GET',
  description:'Loads the signed-in reader’s cross-device reading preferences',
}).handler(async({context})=>{
  await requireAccountNotRestricted(context.user.id);
  const preference=await zite.readerPreferences.findOne({filters:{readerUserId:context.user.id}});
  return {
    saved:Boolean(preference),
    theme:preference?.readingTheme??'night',
    typeface:preference?.readerTypeface??'atkinson',
    fontSize:preference?.textSize??18,
    lineSpacing:preference?.lineSpacing??1.9,
    width:preference?.readingWidth??980,
    widePage:preference?.widePage??true,
    scrollSpeed:preference?.autoScrollSpeed??2,
  };
});

export const saveMyReaderPreferences = signedInFn({
  method:'POST',
  description:'Saves the signed-in reader’s cross-device reading preferences',
}).validator(z.object({
  theme:z.enum(['parchment','white','warm-gray','soft-green','sepia','slate','night','lavender','inkstone']),
  typeface:z.enum(['atkinson','sans','serif']),
  fontSize:z.number().int().min(15).max(30),
  lineSpacing:z.number().min(1.3).max(2.6),
  width:z.number().int().min(480).max(1100),
  widePage:z.boolean(),
  scrollSpeed:z.number().int().min(1).max(5),
})).handler(async({data,context})=>{
  await requireAccountNotRestricted(context.user.id);
  await zite.readerPreferences.bulkCreate({records:[{
    readerUserId:context.user.id,
    readingTheme:data.theme,
    readerTypeface:data.typeface,
    textSize:data.fontSize,
    lineSpacing:data.lineSpacing,
    readingWidth:data.width,
    widePage:data.widePage,
    autoScrollSpeed:data.scrollSpeed,
  }],matchOn:['readerUserId']});
  return {saved:true};
});

export const getMyAuthorProfile = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in account’s public author profile fields (display name, bio, profile picture)',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  if (!email) return { displayName: '', bio: '', image: '', updated: false };
  const existing = (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 })).records[0];
  return {
    displayName: existing?.displayName ?? '',
    bio: existing?.bio ?? '',
    image: existing?.profilePicture?.[0]?.url ?? '',
    updated: Boolean(existing),
  };
});

export const saveMyAuthorProfile = signedInFn({
  method: 'POST',
  description: 'Saves the signed-in account’s public author display name, biography and profile picture',
}).validator(z.object({
  displayName: z.string().trim().min(1).max(120),
  bio: z.string().max(2000).default(''),
  image: safeAsset().optional(),
})).handler(async ({ data, context }) => {
  await requireAccountNotRestricted(context.user.id);
  const email = String((context.user as any).email ?? '').trim();
  if (!email) throw new ZiteError('BAD_REQUEST', 'Your account needs a verified email address before a public author profile can be saved.');
  const existing = (await zite.readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 })).records[0];
  const record: Record<string, unknown> = { accountEmail: email, displayName: data.displayName, bio: data.bio };
  if (data.image) record.profilePicture = [{ url: data.image }];
  if (existing) await zite.readerProfiles.update({ id: existing.id, record });
  else await zite.readerProfiles.create({ record });
  // Keep the sign-in provider profile name in step so staff directories and public author
  // pages show the same display name.
  const currentName = [context.user.firstName, context.user.lastName].filter(Boolean).join(' ').trim();
  if (currentName !== data.displayName) {
    const parts = data.displayName.split(/\s+/);
    await zite.auth.updateUserProfile(context.user.id, { firstName: parts[0] ?? data.displayName, lastName: parts.slice(1).join(' ') }).catch(() => undefined);
  }
  return { saved: true };
});

export const saveMyProfile = signedInFn({
  method:'POST',
  description:'Updates the signed-in user profile name and picture',
}).validator(z.object({
  firstName:z.string().trim().max(80).optional(),
  lastName:z.string().trim().max(80).optional(),
  image:safeAsset().optional(),
}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
  await zite.auth.updateUserProfile(context.user.id,data);
  return {saved:true};
});

/** Sends a real platform notification to every reader who follows an author or story. */
async function notifyStoryFollowers(story:any,title:string,message:string,kind:'Published'|'Update'){
  const storyId=String(story?.id??'');
  const authorId=String(story?.ownerUserId??'');
  if(!storyId) return 0;
  const [storyFollows,authorFollows]=await Promise.all([
    zite.libraryAndFollows.findAll({filters:{targetType:'Story',targetId:storyId},limit:2000}),
    authorId?zite.libraryAndFollows.findAll({filters:{targetType:'Author',targetId:authorId,listCategory:'Following'},limit:2000}):Promise.resolve({records:[] as any[]}),
  ]);
  const recipients=[...new Set([...storyFollows.records.map((r:any)=>r.readerId),...authorFollows.records.map((r:any)=>r.readerId)].filter((id):id is string=>Boolean(id)&&id!==authorId))];
  if(!recipients.length) return 0;
  const appUrl=process.env.ZITE_APP_URL??'';
  let sent=0;
  for(const recipientUserId of recipients){
    await platformNotifications.create({record:{notificationTitle:(kind==='Published'?'New story from an author you follow':'New chapter update'),notificationMessage:message,recipientUserId,notificationType:'Community',targetUrl:appUrl?appUrl+'/story/'+storyId:undefined,read:false}});
    sent++;
  }
  return sent;
}

// The role gate and account-restriction gate delegate to the shared server
// helpers (single source of truth for role families, staff suspension and
// enforcement checks). The role label returned to this file's callers stays
// collapsed to the base roles they compare against.
async function requirePlatformRole(userId:string,allowed:string[]):Promise<string> {
 const role = await requirePlatformRoleGate(userId, allowed);
 return role==='Secondary Admin'?'Admin':role==='Chief Editor'?'Editor':role==='Supermoderator'?'Moderator':role;
}

async function requireAccountNotRestricted(userId:string){
 await requireNotRestricted(userId);
}

// Serialises the protected leadership claims so the check-then-create window
// cannot produce duplicate Owner/Co-owner rows within this process; the
// post-create first-writer-wins checks close the cross-process race.
const leadershipClaimMutex = new Mutex();

export const claimPlatformOwner = signedInFn({
 method:'POST',
 description:'Claims the protected owner role for an email explicitly configured in the platform owner allowlist',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const configured=[process.env.ZITE_INKREALM_OWNER_EMAILS,process.env.ZITE_INKREALM_OWNER_EMAIL].filter(Boolean).join(',');
 const allowedEmails=[...new Set(configured.split(/[;,\n\r]+/).map(value=>value.trim().toLowerCase()).filter(Boolean))];
 const accountEmail=String(context.user.email??'').trim().toLowerCase();
 if(!accountEmail||!allowedEmails.includes(accountEmail))
   throw new ZiteError('FORBIDDEN','This account email is not in the configured INKREALM owner allowlist. Configure ZITE_INKREALM_OWNER_EMAILS in workspace Secrets.');
 const existingCoOwner=await zite.platformRoles.findAll({filters:{userId:context.user.id,role:'Co-owner',scope:'Platform',active:true},limit:10});
 if(existingCoOwner.records.length)throw new ZiteError('CONFLICT','A Co-owner cannot also claim the Platform Owner role. Use the protected ownership-transfer process instead.');
 const releaseClaim=await leadershipClaimMutex.acquire();
 try{
 const ownerRegistry=await zite.platformRoles.findAll({filters:{role:'Owner',scope:'Platform',active:true},limit:1000});
 if(ownerRegistry.records.some(r=>r.userId!==context.user.id))throw new ZiteError('CONFLICT','An active Platform Owner is already registered. A second Owner cannot be claimed.');
 const existing=await zite.platformRoles.findAll({filters:{userId:context.user.id,role:'Owner',scope:'Platform',active:true},limit:10});
 if(!existing.records.length)await zite.platformRoles.create({record:{
   userId:context.user.id,role:'Owner',scope:'Platform',active:true,grantedByUserId:context.user.id,
   grantNotes:'Owner access bootstrapped from the server-side configured owner email allowlist.',
 }});
 // First-writer-wins double check: two allowlisted accounts claiming at the same
 // instant can both pass the registry check above. Re-list the Owner rows and
 // keep only the deterministic earliest claim (createdAt, then id) — both
 // racing processes compute the same winner, so exactly one Owner survives.
 const ownerRowsNow=(await zite.platformRoles.findAll({filters:{role:'Owner',scope:'Platform',active:true},limit:1000})).records;
 if(ownerRowsNow.length>1){
  const sorted=[...ownerRowsNow].sort((a:any,b:any)=>String(a.createdAt??'').localeCompare(String(b.createdAt??''))||String(a.id).localeCompare(String(b.id)));
  const winner=sorted[0];
  for(const row of sorted.slice(1))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Duplicate Owner claim rolled back: protected platform leadership must be unique. The earliest claim remains authoritative.'}});
  if(String(winner.userId)!==context.user.id)throw new ZiteError('CONFLICT','An active Platform Owner is already registered. A second Owner cannot be claimed.');
 }
 }finally{releaseClaim();}
 const ownerAccountRoles=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:30});
 for(const row of ownerAccountRoles.records.filter(r=>r.role!=='Owner'))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Lower-level platform role retired when this account claimed Platform Owner authority.'}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Ownership',targetId:context.user.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Owner role claim matched a configured owner email allowlist entry.',decisionNotes:'Owner bootstrap verified against configured server-side email allowlist.',reviewedBy:context.user.id}});
 return {owner:true};
});

export const claimPlatformCoOwner = signedInFn({
 method:'POST',
 description:'Claims the distinct protected Co-owner role only for the email configured in the co-owner secret',
}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 // ZITE_INKREALM_COONWER_EMAIL is a deprecated misspelled alias kept only for
 // backward compatibility with existing deployments; configure the correctly
 // spelled ZITE_INKREALM_COOWNER_EMAIL instead.
 const configured=[process.env.ZITE_INKREALM_COOWNER_EMAIL,process.env.ZITE_INKREALM_COONWER_EMAIL].filter(Boolean).join(',');
 const allowedEmails=[...new Set(configured.split(/[;,\n\r]+/).map(value=>value.trim().toLowerCase()).filter(Boolean))];
 const accountEmail=String(context.user.email??'').trim().toLowerCase();
 if(!allowedEmails.length)throw new ZiteError('CONFLICT','Configure ZITE_INKREALM_COOWNER_EMAIL in INKREALM Read & Create workspace Secrets before claiming Co-owner access.');
 if(!accountEmail||!allowedEmails.includes(accountEmail))throw new ZiteError('FORBIDDEN','This account email is not the configured INKREALM Co-owner email.');
 if((await zite.platformRoles.findAll({filters:{userId:context.user.id,role:'Owner',active:true},limit:10})).records.length)throw new ZiteError('CONFLICT','The Platform Owner account cannot also claim the Co-owner role.');
 const releaseClaim=await leadershipClaimMutex.acquire();
 try{
 const coOwnerRegistry=await zite.platformRoles.findAll({filters:{role:'Co-owner',scope:'Platform',active:true},limit:1000});
 if(coOwnerRegistry.records.some(r=>r.userId!==context.user.id))throw new ZiteError('CONFLICT','A Co-owner is already registered. Only one protected Co-owner account is allowed.');
 const existing=await zite.platformRoles.findAll({filters:{userId:context.user.id,role:'Co-owner',scope:'Platform',active:true},limit:10});
 if(!existing.records.length)await zite.platformRoles.create({record:{userId:context.user.id,role:'Co-owner',scope:'Platform',active:true,grantedByUserId:context.user.id,grantNotes:'Co-owner access verified against the server-side configured co-owner email secret.'}});
 // First-writer-wins double check (see claimPlatformOwner): keep only the
 // deterministic earliest Co-owner claim when two configured accounts race.
 const coOwnerRowsNow=(await zite.platformRoles.findAll({filters:{role:'Co-owner',scope:'Platform',active:true},limit:1000})).records;
 if(coOwnerRowsNow.length>1){
  const sorted=[...coOwnerRowsNow].sort((a:any,b:any)=>String(a.createdAt??'').localeCompare(String(b.createdAt??''))||String(a.id).localeCompare(String(b.id)));
  const winner=sorted[0];
  for(const row of sorted.slice(1))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Duplicate Co-owner claim rolled back: protected Co-owner access must be unique. The earliest claim remains authoritative.'}});
  if(String(winner.userId)!==context.user.id)throw new ZiteError('CONFLICT','A Co-owner is already registered. Only one protected Co-owner account is allowed.');
 }
 }finally{releaseClaim();}
 const coOwnerAccountRoles=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:30});
 for(const row of coOwnerAccountRoles.records.filter(r=>r.role!=='Co-owner'))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Lower-level platform role retired when this account claimed protected Co-owner authority.'}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Role',targetId:context.user.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Co-owner role claim matched the configured co-owner email secret.',decisionNotes:'Distinct Co-owner role activated. Ownership transfer and Owner removal remain prohibited.',reviewedBy:context.user.id}});
 return {coOwner:true};
});

export const getMyPlatformRole = signedInFn({
 method:'GET',
 description:'Returns the signed-in user platform role',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const {records}=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});
 // Resolve delegated staff roles (designation tokens) and drop suspended staff authority.
 const roles=effectiveRoles(records as any[]);
 const owned=(await zite.stories.findAll({filters:{ownerUserId:context.user.id},limit:1})).records;
 if(owned.length&&!roles.includes('Author'))roles.push('Author');
 if(!roles.length)roles.push('Reader');
 return roles;
});

export const listModerationQueue = signedInFn({
 method:'GET',
 description:'Lists pending story and chapter submissions for authorized reviewers',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);
 const records:any[]=[];let offset=0;
 for(;;){
  const page=await zite.moderationAndAudit.findAll({filters:{caseStatus:'Open',caseType:'Story Submission'},sort:[{field:'createdAt',direction:'asc'}],limit:2000,offset});
  records.push(...page.records);
  if(!page.hasMore||!page.records.length)break;
  offset+=page.records.length;
 }
 // One review card per story: its metadata and its first chapter, decided together.
 const byStory=new Map<string,string>();
 for(const item of records){
  if(!item.targetId)continue;
  let storyId=item.targetType==='Story'?item.targetId:undefined;
  if(item.targetType==='Chapter')storyId=(await zite.chapters.findOne({id:item.targetId}))?.storyId??undefined;
  if(storyId&&(!byStory.has(storyId)||item.targetType==='Story'))byStory.set(storyId,item.id);
 }
 const rows=await Promise.all([...byStory].map(async([storyId,caseId])=>{
  const story=await zite.stories.findOne({id:storyId});
  if(!story||story.storyStatus!=='Submitted')return null;
  const first=(await zite.chapters.findAll({filters:{storyId},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed')[0];
  return{caseId,targetType:'Story' as const,targetId:story.id,storyId:story.storyId??'',title:story.storyTitle??'Untitled',content:story.synopsis??'',status:story.storyStatus??'Submitted',author:story.author??'',createdAt:'',cover:story.coverImage?.[0]?.url??'',genres:story.genres??[],tags:story.tags??[],audienceRating:story.audienceRating??'',contentWarnings:story.contentWarnings??[],firstChapter:first?{title:first.chapterTitle??'Chapter 1',body:first.chapterBody??'',status:first.publicationStatus??'',words:first.wordCount??0,audienceRating:first.audienceRating??'General Audience',contentWarnings:first.contentWarnings??[],preNote:first.preChapterAuthorNote??'',postNote:first.postChapterAuthorNote??''}:null};
 }));
 return rows.filter((row):row is NonNullable<typeof row>=>row!==null);
});

export const reviewSubmission = signedInFn({
 method:'POST',
 description:'Approves or rejects a pending story or chapter submission',
}).validator(z.object({caseId:z.string(),decision:z.enum(['Approve','Reject']),notes:z.string().trim().min(3).max(2000)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);
 const item=await zite.moderationAndAudit.findOne({id:data.caseId});
 let recipientUserId:string|undefined;let targetTitle='your submission';
 if(!item||item.caseStatus!=='Open'||item.caseType!=='Story Submission')throw new ZiteError('NOT_FOUND','Pending submission case not found');
 if(item.targetType!=='Story'&&item.targetType!=='Chapter'||!item.targetId)throw new ZiteError('BAD_REQUEST','Unsupported moderation target');
 // The story and its first chapter are always decided together.
 let story=item.targetType==='Story'?await zite.stories.findOne({id:item.targetId}):undefined;
 if(item.targetType==='Chapter'){const ch=await zite.chapters.findOne({id:item.targetId});if(!ch)throw new ZiteError('NOT_FOUND','Chapter not found');story=await zite.stories.findOne({id:ch.storyId??''});}
 if(!story)throw new ZiteError('NOT_FOUND','Story not found');
 const ordered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:story.ownerUserId},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));
 const first=ordered[0];
 if(item.targetType==='Chapter'&&first?.id!==item.targetId)throw new ZiteError('FORBIDDEN','Only the first chapter of a story can be approved by moderation.');
 if(data.decision==='Approve'&&(!['Submitted','Approved','Published'].includes(story.storyStatus??'')||!first||!['Submitted','Approved','Published'].includes(first.publicationStatus??'')||!first.chapterTitle?.trim()||!first.chapterBody?.trim()))throw new ZiteError('CONFLICT','This story cannot be published until its first chapter has been submitted and approved.');
 if(data.decision==='Reject'&&story.storyStatus!=='Submitted')throw new ZiteError('CONFLICT','Only a pending story can be rejected.');
 recipientUserId=story.ownerUserId;targetTitle=story.storyTitle??'your story';
 const approvedAt=new Date().toISOString();
 if(data.decision==='Approve'){
  if(first.publicationStatus!=='Published')await zite.chapters.update({id:first.id,record:{publicationStatus:'Published',publishedAt:first.publishedAt??approvedAt,scheduledPublishAt:null}});
  const publishedFirst=await zite.chapters.findOne({id:first.id});
  if(!publishedFirst||publishedFirst.publicationStatus!=='Published')throw new ZiteError('CONFLICT','The first chapter could not be verified as published; the story was not published.');
  if(story.storyStatus!=='Published')await zite.stories.update({id:story.id,record:{storyStatus:'Published'}});
  const publishedStory=await zite.stories.findOne({id:story.id});
  if(!publishedStory||publishedStory.storyStatus!=='Published')throw new ZiteError('CONFLICT','The story could not be verified as published. The published first chapter is retained so this approval can be retried safely.');
  await refreshStoryStats(story.id);
  await notifyStoryFollowers(story, story.storyTitle ?? 'A new story', '“' + (story.storyTitle ?? 'A new story') + '” by ' + (story.author ?? 'an author you follow') + ' has been published on INKREALM. Chapter 1: ' + (first.chapterTitle ?? 'Chapter 1') + '.', 'Published').catch(() => 0);
 }else{
  await zite.stories.update({id:story.id,record:{storyStatus:'Rejected'}});
  if(first)await zite.chapters.update({id:first.id,record:{publicationStatus:'Draft',publishedAt:null,scheduledPublishAt:null}});
 }
 const openCases=[...(await zite.moderationAndAudit.findAll({filters:{targetType:'Story',targetId:story.id,caseType:'Story Submission',caseStatus:'Open'},limit:20})).records,...(first?(await zite.moderationAndAudit.findAll({filters:{targetType:'Chapter',targetId:first.id,caseType:'Story Submission',caseStatus:'Open'},limit:20})).records:[])];
 for(const c of [item,...openCases.filter(c=>c.id!==item.id)])await zite.moderationAndAudit.update({id:c.id,record:{caseStatus:'Actioned',decisionNotes:data.decision+' (story + first chapter): '+data.notes,reviewedBy:context.user.id}});
 if(recipientUserId)await platformNotifications.create({record:{notificationTitle:'Submission '+(data.decision==='Approve'?'approved and published':'needs revision'),notificationMessage:'Your submission “'+targetTitle+'” was '+(data.decision==='Approve'?'approved and published':'rejected')+'. Reviewer note: '+data.notes,recipientUserId,notificationType:'Submission',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
 return {reviewed:true,decision:data.decision,published:data.decision==='Approve'};
});


/** Author/Moderator/Owner moderation helpers for Guild Hall discussions. */
async function requireCommunityModerator(userId:string){
  await requireAccountNotRestricted(userId);
  return await requirePlatformRole(userId,['Owner','Co-owner','Admin','Moderator']);
}

export const moderateGuildHallPost = signedInFn({
  method:'POST',
  description:'Hides or restores a Guild Hall discussion after moderator review',
}).validator(z.object({postId:z.string(),action:z.enum(['Hide','Restore']),reason:z.string().trim().max(600).default('')})).handler(async({data,context})=>{
  const actor=await requireCommunityModerator(context.user.id);
  const post=await guildPosts.findOne({id:data.postId});
  if(!post)throw new ZiteError('NOT_FOUND','Discussion not found');
  const nextStatus=data.action==='Hide'?'Hidden':'Published';
  if(post.postStatus===nextStatus)throw new ZiteError('CONFLICT','This discussion is already '+nextStatus.toLowerCase()+'.');
  await guildPosts.update({id:post.id,record:{postStatus:nextStatus}});
  await zite.moderationAndAudit.create({record:{targetType:'Guild Hall Post',targetId:post.id,caseType:'Community Report',caseStatus:'Actioned',reasonAndEvidence:(data.action==='Hide'?'Hidden':'Restored')+' by '+actor+': '+(data.reason||'No additional reason provided.'),decisionNotes:data.reason||'',reviewedBy:context.user.id}});
  return {updated:true,status:nextStatus};
});

export const moderateGuildHallReply = signedInFn({
  method:'POST',
  description:'Hides or restores a reply in the Guild Hall after moderator review',
}).validator(z.object({replyId:z.string(),action:z.enum(['Hide','Restore']),reason:z.string().trim().max(600).default('')})).handler(async({data,context})=>{
  const actor=await requireCommunityModerator(context.user.id);
  const reply=await guildReplies.findOne({id:data.replyId});
  if(!reply)throw new ZiteError('NOT_FOUND','Reply not found');
  const nextStatus=data.action==='Hide'?'Hidden':'Visible';
  if(reply.replyStatus===nextStatus)throw new ZiteError('CONFLICT','This reply is already '+nextStatus.toLowerCase()+'.');
  await guildReplies.update({id:reply.id,record:{replyStatus:nextStatus}});
  await zite.moderationAndAudit.create({record:{targetType:'Guild Hall Reply',targetId:reply.id,caseType:'Community Report',caseStatus:'Actioned',reasonAndEvidence:(data.action==='Hide'?'Hidden':'Restored')+' by '+actor+': '+(data.reason||'No additional reason provided.'),decisionNotes:data.reason||'',reviewedBy:context.user.id}});
  return {updated:true,status:nextStatus};
});

export const listGuildHallModerationQueue = signedInFn({
  method:'GET',
  description:'Lists hidden and reported community content for staff moderation',
}).handler(async({context})=>{
  await requireCommunityModerator(context.user.id);
  const [hiddenPosts,hiddenReplies,reportedComments]=await Promise.all([
    guildPosts.findAll({filters:{postStatus:'Hidden'},sort:[{field:'createdAt',direction:'desc'}],limit:200}),
    guildReplies.findAll({filters:{replyStatus:'Hidden'},sort:[{field:'createdAt',direction:'desc'}],limit:200}),
    zite.reviewsAndComments.findAll({filters:{moderationStatus:'Reported'},sort:[{field:'createdAt',direction:'desc'}],limit:200}),
  ]);
  return {
    hiddenPosts:hiddenPosts.records.map((p:any)=>({id:p.id,title:p.postTitle??'Community post',content:p.postContent??'',author:p.postAuthorName??'Member',category:p.postCategory??'Reader Discussion',createdAt:p.createdAt??''})),
    hiddenReplies:hiddenReplies.records.map((r:any)=>({id:r.id,content:r.replyContent??'',author:r.replyAuthorName??'Member',createdAt:r.createdAt??''})),
    reportedComments:reportedComments.records.map((c:any)=>({id:c.id,targetId:c.targetStoryOrChapterId??'',content:c.content??'',authorId:c.authorUserId??'',rating:c.rating??0,createdAt:c.createdAt??''})),
  };
});

export const updateGuildHallReply = signedInFn({
  method:'POST',
  description:'Lets the signed-in author edit their own Guild Hall reply',
}).validator(z.object({replyId:z.string(),content:z.string().trim().min(2).max(3000)})).handler(async({data,context})=>{
  await requireAccountNotRestricted(context.user.id);
  const reply=await guildReplies.findOne({id:data.replyId});
  if(!reply||reply.replyAuthorUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Reply not found in your account.');
  if(reply.replyStatus!=='Visible')throw new ZiteError('FORBIDDEN','Hidden replies cannot be edited.');
  await guildReplies.update({id:reply.id,record:{replyContent:data.content}});
  return {updated:true};
});

const homepageSectionOptions=['Discover Stories','Published Stories','Trending Now','Top Rated','New Voices','Fresh Stories','Upcoming Releases','Most Read in INKREALM','Recently Updated'] as const;
type HomepageSection=typeof homepageSectionOptions[number];

export const listAdminStoryCatalogue=signedInFn({method:'GET',description:'Lists approved and published stories with real reader, rating, retention and release statistics'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const [reviewRowsResult,chapterRowsResult]=await Promise.all([zite.reviewsAndComments.findAll({filters:{moderationStatus:'Visible'},limit:2000}),zite.chapters.findAll({limit:2000})]);
 const reviewRows=reviewRowsResult.records??[];const chapterRows=chapterRowsResult.records??[];
 const chapterIdsByStory=new Map<string,Set<string>>();
 for(const chapter of chapterRows){const key=String(chapter.storyId??'');if(!chapterIdsByStory.has(key))chapterIdsByStory.set(key,new Set());chapterIdsByStory.get(key)!.add(chapter.id);}
 const result=await zite.sql({query:`
  WITH opens AS (
   SELECT "storyId" AS story_id,COUNT(*)::int AS event_opens,
    COUNT(*) FILTER(WHERE "openedAt">=now()-interval '7 days')::int AS opens_7d,
    COUNT(*) FILTER(WHERE "openedAt">=now()-interval '24 hours')::int AS opens_24h,
    COUNT(*) FILTER(WHERE "openedAt">=now()-interval '14 days' AND "openedAt"<now()-interval '7 days')::int AS opens_previous_7d
   FROM "ChapterOpenEvents" GROUP BY "storyId"
  ), signals AS (
   SELECT "storyId" AS story_id,COUNT(*)::int AS sessions,
    COUNT(DISTINCT NULLIF("readerUserId",''))::int AS unique_readers,
    COUNT(DISTINCT NULLIF("readerUserId",'')) FILTER(WHERE "lastSeenAt">=now()-interval '7 days')::int AS active_readers_7d,
    COALESCE(AVG("readDurationSeconds"),0)::numeric AS avg_read_seconds,
    COALESCE(SUM("readDurationSeconds"),0)::bigint AS total_read_seconds,
    COUNT(*) FILTER(WHERE "completed"=true)::int AS completed_sessions,
    COALESCE(AVG("progressPercent"),0)::numeric AS avg_progress
   FROM "ChapterReadingSignals" GROUP BY "storyId"
  ), binge AS (
   SELECT base."storyId" AS story_id,COUNT(*)::int AS eligible_sessions,
    COUNT(*) FILTER(WHERE next_sig."sessionKey" IS NOT NULL)::int AS continued_sessions
   FROM "ChapterReadingSignals" base
   JOIN "Chapters" current_chapter ON current_chapter.id::text=base."chapterId" AND current_chapter."publicationStatus"='Published'
   JOIN "Chapters" next_chapter ON next_chapter."storyId"=base."storyId" AND next_chapter."chapterNumber"=current_chapter."chapterNumber"+1 AND next_chapter."publicationStatus"='Published'
   LEFT JOIN LATERAL (
    SELECT n."sessionKey" FROM "ChapterReadingSignals" n
    WHERE n."readerUserId"=base."readerUserId" AND n."storyId"=base."storyId" AND n."chapterId"=next_chapter.id::text
     AND n."startedAt">=COALESCE(base."lastSeenAt",base."startedAt")
     AND n."startedAt"<=COALESCE(base."lastSeenAt",base."startedAt")+interval '24 hours'
    ORDER BY n."startedAt" ASC LIMIT 1
   ) next_sig ON true
   GROUP BY base."storyId"
  ), follows AS (
   SELECT "targetId" AS story_id,
    COUNT(*) FILTER(WHERE "listCategory"='Following')::int AS followers,
    COUNT(*) FILTER(WHERE "listCategory"='Favorites')::int AS favorites,
    COUNT(*) FILTER(WHERE "listCategory"='Reading List')::int AS reading_lists,
    COUNT(*) FILTER(WHERE "listCategory"='Completed')::int AS completed_saves,
    COUNT(*) FILTER(WHERE "listCategory"='Following' AND "createdAt">=now()-interval '7 days')::int AS new_followers_7d
   FROM "LibraryAndFollows" WHERE "targetType"='Story' GROUP BY "targetId"
  ), chapter_stats AS (
   SELECT "storyId" AS story_id,
    COUNT(*) FILTER(WHERE "publicationStatus"='Published')::int AS published_chapters,
    COALESCE(SUM("wordCount") FILTER(WHERE "publicationStatus"='Published'),0)::bigint AS total_words,
    COALESCE(AVG("wordCount") FILTER(WHERE "publicationStatus"='Published'),0)::numeric AS avg_words,
    MAX("publishedAt") FILTER(WHERE "publicationStatus"='Published') AS last_update,
    MIN("scheduledPublishAt") FILTER(WHERE "publicationStatus"='Scheduled' AND "scheduledPublishAt">now()) AS next_release
   FROM "Chapters" GROUP BY "storyId"
  ), hourly AS (
   SELECT "storyId" AS story_id,EXTRACT(HOUR FROM ("openedAt" AT TIME ZONE 'UTC'))::int AS peak_hour,
    ROW_NUMBER() OVER(PARTITION BY "storyId" ORDER BY COUNT(*) DESC,EXTRACT(HOUR FROM ("openedAt" AT TIME ZONE 'UTC')) ASC) AS rank
   FROM "ChapterOpenEvents" GROUP BY "storyId",EXTRACT(HOUR FROM ("openedAt" AT TIME ZONE 'UTC'))
  )
  , referrer_stats AS (
   SELECT "storyId" AS story_id,COALESCE(NULLIF("referrerSource",''),'direct') AS source,COUNT(*)::int AS source_opens,
    ROW_NUMBER() OVER(PARTITION BY "storyId" ORDER BY COUNT(*) DESC,COALESCE(NULLIF("referrerSource",''),'direct') ASC) AS rank
   FROM "ChapterOpenEvents" GROUP BY "storyId",COALESCE(NULLIF("referrerSource",''),'direct')
  )
  SELECT s.id,s."storyId",s."storySequence",s."storyTitle",s."author",s."storyStatus",
   s.created_at AS "createdAt",COALESCE(s."totalChapterOpens",0)::int AS "totalOpens",
   COALESCE(o.event_opens,0) AS "eventOpens",COALESCE(o.opens_7d,0) AS "opens7d",
   COALESCE(o.opens_24h,0) AS "opens24h",COALESCE(o.opens_previous_7d,0) AS "opensPrevious7d",
   COALESCE(s."rating",0) AS "averageRating",
   COALESCE(sig.sessions,0) AS "readingSessions",COALESCE(sig.unique_readers,0) AS "uniqueReaders",
   COALESCE(sig.active_readers_7d,0) AS "activeReaders7d",COALESCE(sig.avg_read_seconds,0) AS "averageReadSeconds",
   COALESCE(sig.total_read_seconds,0) AS "totalReadSeconds",
   CASE WHEN COALESCE(sig.sessions,0)>0 THEN ROUND(sig.completed_sessions::numeric/sig.sessions*100,1) ELSE 0 END AS "completionRate",
   COALESCE(sig.avg_progress,0) AS "averageProgress",
   CASE WHEN COALESCE(b.eligible_sessions,0)>0 THEN ROUND(b.continued_sessions::numeric/b.eligible_sessions*100,1) ELSE 0 END AS "bingeRate",
   COALESCE(f.followers,0) AS followers,COALESCE(f.favorites,0) AS favorites,
   COALESCE(f.reading_lists,0) AS "readingLists",COALESCE(f.completed_saves,0) AS "completedSaves",
   COALESCE(f.new_followers_7d,0) AS "newFollowers7d",
   COALESCE(cs.published_chapters,0) AS "publishedChapters",COALESCE(cs.total_words,0) AS "totalWords",
   COALESCE(cs.avg_words,0) AS "averageWordsPerChapter",cs.last_update AS "lastUpdatedAt",
   cs.next_release AS "nextReleaseAt",h.peak_hour AS "peakReadingHour",ref.source AS "topReferrer",COALESCE(ref.source_opens,0) AS "referrerOpens",
   COALESCE(s."homepageSections",'[]'::jsonb) AS "homepageSections",
   s."homepageRecommendedBy" AS "homepageRecommendedBy",s."homepageRecommendedAt" AS "homepageRecommendedAt"
  FROM "Stories" s
  LEFT JOIN opens o ON o.story_id=s.id::text
  LEFT JOIN signals sig ON sig.story_id=s.id::text
  LEFT JOIN binge b ON b.story_id=s.id::text
  LEFT JOIN follows f ON f.story_id=s.id::text
  LEFT JOIN chapter_stats cs ON cs.story_id=s.id::text
  LEFT JOIN hourly h ON h.story_id=s.id::text AND h.rank=1
  LEFT JOIN referrer_stats ref ON ref.story_id=s.id::text AND ref.rank=1
  WHERE s."storyStatus" IN ('Approved','Published')
  ORDER BY s.created_at DESC LIMIT 1000
 `});
 const rows:any[]=[];
 for(const row of result.rows??[]){
  let storyId=String(row.storyId??'');let legacyIdBackfilled=false;
  if(!storyId){
   const sequence=Number(row.storySequence),createdAt=new Date(String(row.createdAt??Date.now()));
   if(Number.isSafeInteger(sequence)&&sequence>0&&!Number.isNaN(createdAt.getTime())){
    const pad=(n:number)=>String(n).padStart(2,'0');
    storyId=pad(createdAt.getUTCHours())+pad(createdAt.getUTCMinutes())+pad(createdAt.getUTCDate())+pad(createdAt.getUTCMonth()+1)+String(createdAt.getUTCFullYear())+String(sequence).padStart(3,'0');
    await zite.stories.update({id:String(row.id),record:{storyId}});
    legacyIdBackfilled=true;
   }
  }
  const storyChapterIds=chapterIdsByStory.get(String(row.id))??new Set<string>();
  const storyReviews=reviewRows.filter((review:any)=>review.targetStoryOrChapterId===String(row.id)||storyChapterIds.has(String(review.targetStoryOrChapterId??'')));
  const ratings=storyReviews.filter((review:any)=>review.rating!==null&&review.rating!==undefined&&review.rating!=='');
  const reviewCount=ratings.length,commentCount=storyReviews.length-reviewCount;
  const averageRating=ratings.length?ratings.reduce((sum:number,review:any)=>sum+Number(review.rating??0),0)/ratings.length:Number(row.averageRating??0);
  const ratingDistribution=Object.fromEntries([1,2,3,4,5].map(stars=>[String(stars),ratings.filter((review:any)=>Math.round(Number(review.rating))===stars).length]));
  const totalOpens=Number(row.totalOpens??0);
  const homepageSections=Array.isArray(row.homepageSections)?row.homepageSections.map(String):[];
  rows.push({
   id:String(row.id),storyId,title:String(row.storyTitle??'Untitled story'),author:String(row.author??'INKREALM Author'),
   status:String(row.storyStatus??''),createdAt:String(row.createdAt??''),legacyIdBackfilled,
   totalOpens,eventOpens:Number(row.eventOpens??0),opens7d:Number(row.opens7d??0),opens24h:Number(row.opens24h??0),
   opensPrevious7d:Number(row.opensPrevious7d??0),
   averageRating,reviewCount,commentCount,ratingDistribution,
   readingSessions:Number(row.readingSessions??0),uniqueReaders:Number(row.uniqueReaders??0),
   activeReaders7d:Number(row.activeReaders7d??0),averageReadSeconds:Number(row.averageReadSeconds??0),
   totalReadSeconds:Number(row.totalReadSeconds??0),completionRate:Number(row.completionRate??0),
   averageProgress:Number(row.averageProgress??0),bingeRate:Number(row.bingeRate??0),followers:Number(row.followers??0),favorites:Number(row.favorites??0),
   readingLists:Number(row.readingLists??0),completedSaves:Number(row.completedSaves??0),
   newFollowers7d:Number(row.newFollowers7d??0),publishedChapters:Number(row.publishedChapters??0),
   totalWords:Number(row.totalWords??0),averageWordsPerChapter:Number(row.averageWordsPerChapter??0),
   lastUpdatedAt:String(row.lastUpdatedAt??''),nextReleaseAt:String(row.nextReleaseAt??''),
   topReferrer:String(row.topReferrer??"direct"),referrerOpens:Number(row.referrerOpens??0),peakReadingHour:row.peakReadingHour==null?null:Number(row.peakReadingHour),
   homepageSections,homepageRecommendedBy:String(row.homepageRecommendedBy??''),
   homepageRecommendedAt:String(row.homepageRecommendedAt??'')
  });
 }
 return rows;
});

export const setStoryHomepageRecommendation=signedInFn({method:'POST',description:'Publishes an approved story when Recommend is selected, then manages its homepage placement'}).validator(z.object({
 storyId:z.string(),section:z.enum(homepageSectionOptions),recommended:z.boolean()
})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 let story=await zite.stories.findOne({id:data.storyId});
 if(!story||!['Approved','Published'].includes(story.storyStatus??''))throw new ZiteError('NOT_FOUND','Only approved or published stories can be recommended.');
 if(data.recommended&&story.storyStatus==='Approved'){
  const chapters=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:story.ownerUserId},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));
  const first=chapters[0];
  if(!first||!['Approved','Published'].includes(first.publicationStatus??'')||!first.chapterTitle?.trim()||!first.chapterBody?.trim())throw new ZiteError('CONFLICT','Recommend can publish this story only after its first chapter has also been approved.');
  if(first.publicationStatus!=='Published')await zite.chapters.update({id:first.id,record:{publicationStatus:'Published',publishedAt:first.publishedAt??new Date().toISOString(),scheduledPublishAt:null}});
  const publishedFirst=await zite.chapters.findOne({id:first.id});
  if(!publishedFirst||publishedFirst.publicationStatus!=='Published')throw new ZiteError('CONFLICT','The first chapter could not be verified as published. Retry Recommend after checking its status.');
  await zite.stories.update({id:story.id,record:{storyStatus:'Published'}});
  const publishedStory=await zite.stories.findOne({id:story.id});
  if(!publishedStory||publishedStory.storyStatus!=='Published')throw new ZiteError('CONFLICT','The story could not be verified as published. Retry Recommend after checking its status.');
  await refreshStoryStats(story.id);
  story=publishedStory;
 }
 if(data.recommended&&story.storyStatus!=='Published')throw new ZiteError('CONFLICT','Only a published story can be added to a public homepage section.');
 const current=Array.isArray(story.homepageSections)?story.homepageSections:[];
 const next=data.recommended?[...new Set([...current,data.section])]:current.filter(section=>section!==data.section);
 const recommendedAt=new Date().toISOString();
 await zite.stories.update({id:story.id,record:{homepageSections:next,homepageRecommendedBy:context.user.id,homepageRecommendedAt:recommendedAt}});
 return {storyId:story.storyId??'',status:story.storyStatus??'Published',homepageSections:next,recommended:data.recommended,recommendedBy:context.user.id,recommendedAt};
});

export const getAdminStoryChapterStatistics=signedInFn({method:'GET',description:'Returns chapter-by-chapter reading, completion, ratings and discussion statistics for an approved story'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||!['Approved','Published'].includes(story.storyStatus??''))throw new ZiteError('NOT_FOUND','Approved story not found.');
 const result=await zite.sql({query:`
  WITH opens AS (
   SELECT "chapterId" AS chapter_id,COUNT(*)::int AS event_opens
   FROM "ChapterOpenEvents" GROUP BY "chapterId"
  ), signals AS (
   SELECT "chapterId" AS chapter_id,COUNT(*)::int AS sessions,
    COUNT(DISTINCT NULLIF("readerUserId",''))::int AS unique_readers,
    COALESCE(AVG("readDurationSeconds"),0)::numeric AS avg_read_seconds,
    COUNT(*) FILTER(WHERE "completed"=true)::int AS completed_sessions,
    COALESCE(AVG("progressPercent"),0)::numeric AS avg_progress
   FROM "ChapterReadingSignals" GROUP BY "chapterId"
  ), reviews AS (
   SELECT "targetStoryOrChapterId" AS target_id,
    COUNT(*) FILTER(WHERE "rating" IS NOT NULL)::int AS review_count,
    COALESCE(AVG("rating"),0)::numeric AS avg_rating,
    COUNT(*) FILTER(WHERE "rating" IS NULL)::int AS comment_count
   FROM "ReviewsAndComments" WHERE "moderationStatus"='Visible' GROUP BY "targetStoryOrChapterId"
  )
  SELECT c.id,c."chapterNumber",c."chapterTitle",c."wordCount",c."publishedAt",
   COALESCE(c."chapterOpens",0)::int AS "storedOpens",COALESCE(o.event_opens,0) AS "eventOpens",
   COALESCE(sig.sessions,0) AS sessions,COALESCE(sig.unique_readers,0) AS "uniqueReaders",
   COALESCE(sig.avg_read_seconds,0) AS "averageReadSeconds",
   CASE WHEN COALESCE(sig.sessions,0)>0 THEN ROUND(sig.completed_sessions::numeric/sig.sessions*100,1) ELSE 0 END AS "completionRate",
   COALESCE(sig.avg_progress,0) AS "averageProgress",
   COALESCE(r.review_count,0) AS "reviewCount",COALESCE(r.avg_rating,0) AS "averageRating",
   COALESCE(r.comment_count,0) AS "commentCount"
  FROM "Chapters" c
  LEFT JOIN opens o ON o.chapter_id=c.id::text
  LEFT JOIN signals sig ON sig.chapter_id=c.id::text
  LEFT JOIN reviews r ON r.target_id=c.id::text
  WHERE c."storyId"=$1 AND c."publicationStatus"='Published'
  ORDER BY c."chapterNumber" ASC,c.id ASC
 `,params:[data.storyId]});
 return (result.rows??[]).map((row:any)=>({
  id:String(row.id),number:Number(row.chapterNumber??0),title:String(row.chapterTitle??'Chapter'),
  wordCount:Number(row.wordCount??0),publishedAt:String(row.publishedAt??''),
  storedOpens:Number(row.storedOpens??0),eventOpens:Number(row.eventOpens??0),
  sessions:Number(row.sessions??0),uniqueReaders:Number(row.uniqueReaders??0),
  averageReadSeconds:Number(row.averageReadSeconds??0),completionRate:Number(row.completionRate??0),
  averageProgress:Number(row.averageProgress??0),reviewCount:Number(row.reviewCount??0),
  averageRating:Number(row.averageRating??0),commentCount:Number(row.commentCount??0)
 }));
});


export const getAdminStoryStatisticsTrends=signedInFn({method:'GET',description:'Returns daily reader activity, rating and follower history, monthly word counts and referral sources for one approved story'}).validator(z.object({
 storyId:z.string(),days:z.union([z.literal(7),z.literal(30),z.literal(90)]).default(30)
})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||!['Approved','Published'].includes(story.storyStatus??''))throw new ZiteError('NOT_FOUND','Approved story not found.');
 const [dailyResult,monthlyResult,referrerResult,reviewRowsResult,followRowsResult,chapterRowsResult]=await Promise.all([
  zite.sql({query:`
   WITH calendar AS (
    SELECT generate_series(current_date-(($1::int-1)*interval '1 day'),current_date,interval '1 day')::date AS day
   ), opens AS (
    SELECT date_trunc('day',"openedAt")::date AS day,COUNT(*)::int AS opens
    FROM "ChapterOpenEvents" WHERE "storyId"=$2 AND "openedAt">=current_date-(($1::int-1)*interval '1 day') GROUP BY 1
   ), signals AS (
    SELECT date_trunc('day',"lastSeenAt")::date AS day,COUNT(*)::int AS sessions,
     COUNT(*) FILTER(WHERE "completed"=true)::int AS completions,
     COALESCE(SUM("readDurationSeconds"),0)::bigint AS read_seconds
    FROM "ChapterReadingSignals" WHERE "storyId"=$2 AND "lastSeenAt">=current_date-(($1::int-1)*interval '1 day') GROUP BY 1
   )
   SELECT calendar.day::text AS day,COALESCE(opens.opens,0) AS opens,
    COALESCE(signals.sessions,0) AS sessions,COALESCE(signals.completions,0) AS completions,
    COALESCE(signals.read_seconds,0) AS read_seconds
   FROM calendar LEFT JOIN opens USING(day) LEFT JOIN signals USING(day) ORDER BY calendar.day
  `,params:[data.days,data.storyId]}),
  zite.sql({query:`
   SELECT to_char(date_trunc('month',"publishedAt"),'YYYY-MM') AS month,
    COUNT(*)::int AS chapters,COALESCE(SUM("wordCount"),0)::bigint AS words
   FROM "Chapters" WHERE "storyId"=$1 AND "publicationStatus"='Published'
    AND "publishedAt">=now()-interval '12 months'
   GROUP BY date_trunc('month',"publishedAt") ORDER BY date_trunc('month',"publishedAt")
  `,params:[data.storyId]}),
  zite.sql({query:`
   SELECT COALESCE(NULLIF("referrerSource",''),'direct') AS source,
    COALESCE(NULLIF("referrerMedium",''),'—') AS medium,
    COALESCE(NULLIF("referrerCampaign",''),'—') AS campaign,
    COUNT(*)::int AS opens
   FROM "ChapterOpenEvents" WHERE "storyId"=$1
   GROUP BY COALESCE(NULLIF("referrerSource",''),'direct'),COALESCE(NULLIF("referrerMedium",''),'—'),COALESCE(NULLIF("referrerCampaign",''),'—')
   ORDER BY COUNT(*) DESC LIMIT 20
  `,params:[data.storyId]}) ,zite.reviewsAndComments.findAll({filters:{moderationStatus:'Visible'},limit:2000})
 ,zite.libraryAndFollows.findAll({filters:{targetType:'Story',targetId:data.storyId},limit:2000})
 ,zite.chapters.findAll({filters:{storyId:data.storyId},limit:2000})
 ]);
 const chapterIds=new Set((chapterRowsResult.records??[]).map((chapter:any)=>chapter.id));
 const relevantReviews=(reviewRowsResult.records??[]).filter((review:any)=>review.targetStoryOrChapterId===data.storyId||chapterIds.has(String(review.targetStoryOrChapterId??'')));
 const relevantFollows=followRowsResult.records??[];
 const daily=(dailyResult.rows??[]).map((r:any)=>{const day=String(r.day);const dayReviews=relevantReviews.filter((review:any)=>String(review.createdAt??'').slice(0,10)===day);const dayRatings=dayReviews.filter((review:any)=>review.rating!==null&&review.rating!==undefined&&review.rating!=='');const dayFollows=relevantFollows.filter((follow:any)=>String(follow.createdAt??'').slice(0,10)===day);return{day,opens:Number(r.opens??0),sessions:Number(r.sessions??0),completions:Number(r.completions??0),readSeconds:Number(r.read_seconds??0),reviews:dayRatings.length,comments:dayReviews.length-dayRatings.length,averageRating:dayRatings.length?dayRatings.reduce((sum:number,review:any)=>sum+Number(review.rating??0),0)/dayRatings.length:0,newFollowers:dayFollows.filter((follow:any)=>follow.listCategory==='Following').length,newFavorites:dayFollows.filter((follow:any)=>follow.listCategory==='Favorites').length};});
 return {
  daily,
  monthlyWords:(monthlyResult.rows??[]).map((r:any)=>({month:String(r.month),chapters:Number(r.chapters??0),words:Number(r.words??0)})),
  referrers:(referrerResult.rows??[]).map((r:any)=>({source:String(r.source??'direct'),medium:String(r.medium??'—'),campaign:String(r.campaign??'—'),opens:Number(r.opens??0)}))
 };
});

export const listAdminApprovedStories = signedInFn({method:'GET',description:'Lists approved stories and their approved first chapters awaiting public release'}).handler(async({context})=>{await requireAccountNotRestricted(context.user.id);await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);const stories=(await zite.stories.findAll({filters:{storyStatus:'Approved'},sort:[{field:'updatedAt',direction:'asc'}],limit:1000})).records;const rows:{id:string;storyId:string;title:string;author:string;cover:string;firstChapterTitle:string;firstChapterStatus:string;firstChapterWords:number;ready:boolean}[]=[];for(const story of stories){const chapters=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:story.ownerUserId},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));const first=chapters[0];rows.push({id:story.id,storyId:story.storyId??'',title:story.storyTitle??'Untitled story',author:story.author??'INKREALM Author',cover:story.coverImage?.[0]?.url??'',firstChapterTitle:first?.chapterTitle??'Chapter 1',firstChapterStatus:first?.publicationStatus??'Missing',firstChapterWords:first?.wordCount??0,ready:Boolean(first&&first.publicationStatus==='Approved'&&first.chapterTitle?.trim()&&first.chapterBody?.trim())});}return rows;});
export const publishAdminApprovedStory = signedInFn({method:'POST',description:'Publishes an approved story and its approved first chapter together from the Owner Control Centre'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{await requireAccountNotRestricted(context.user.id);await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);const story=await zite.stories.findOne({id:data.storyId});if(!story||story.storyStatus!=='Approved')throw new ZiteError('CONFLICT','This story is not awaiting publication as an approved story.');const chapters=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:story.ownerUserId},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));const first=chapters[0];if(!first||first.publicationStatus!=='Approved'||!first.chapterTitle?.trim()||!first.chapterBody?.trim())throw new ZiteError('CONFLICT','The first chapter must also be approved and contain saved title and text.');const publishedAt=new Date().toISOString();await zite.chapters.update({id:first.id,record:{publicationStatus:'Published',publishedAt,scheduledPublishAt:null}});const chapterCheck=await zite.chapters.findOne({id:first.id});if(!chapterCheck||chapterCheck.publicationStatus!=='Published')throw new ZiteError('CONFLICT','The first chapter could not be verified as published. The story remains unpublished.');await zite.stories.update({id:story.id,record:{storyStatus:'Published'}});const storyCheck=await zite.stories.findOne({id:story.id});if(!storyCheck||storyCheck.storyStatus!=='Published'){await zite.chapters.update({id:first.id,record:{publicationStatus:'Approved',publishedAt:null}});throw new ZiteError('CONFLICT','The story could not be verified as published; the first chapter was returned to Approved.');}await refreshStoryStats(story.id);await notifyStoryFollowers(story,story.storyTitle??'A new story','“'+(story.storyTitle??'A new story')+'” by '+(story.author??'an author you follow')+' is now live on INKREALM.','Published').catch(()=>0);return{published:true,storyPublished:true,firstChapterPublished:true,storyId:story.id,firstChapterId:first.id};});
export const publishApprovedStory = signedInFn({
 method:'POST',
 description:'Publishes a story after moderation has approved it',
}).validator(z.object({storyId:z.string()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 if(story.storyStatus!=='Approved')throw new ZiteError('CONFLICT','This story must be approved by moderation before publication');
 const ordered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));const first=ordered[0];if(!first||first.publicationStatus!=='Approved')throw new ZiteError('CONFLICT','The first chapter must also be approved before the Publish Story button can complete publication.');
 if(!first.chapterBody?.trim())throw new ZiteError('CONFLICT','The first chapter has no saved content.');await zite.chapters.update({id:first.id,record:{publicationStatus:'Published',publishedAt:new Date().toISOString(),scheduledPublishAt:null}});await zite.stories.update({id:story.id,record:{storyStatus:'Published'}});const countResult=await zite.sql({query:'SELECT COUNT(*) AS "chapterCount" FROM "Chapters" WHERE "storyId"=$1::text AND "publicationStatus"=$2',params:[story.id,'Published']});await zite.stories.update({id:story.id,record:{chapterCount:Number(countResult.rows[0]?.chapterCount??1)}});
 await notifyStoryFollowers(story, story.storyTitle ?? 'A new story', '“' + (story.storyTitle ?? 'A new story') + '” by ' + (story.author ?? 'an author you follow') + ' is now live on INKREALM.', 'Published').catch(() => 0);
 return {published:true,firstChapterPublished:true};
});

export const scheduleApprovedChapter = signedInFn({method:'POST',description:'Schedules an approved chapter for publication at an author-selected time'}).validator(z.object({chapterId:z.string(),publishAt:z.string().datetime()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.authorId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned chapter found');
 const story=await zite.stories.findOne({id:chapter.storyId??''});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','Publish the approved story before scheduling its chapter');if(storyNeedsReviewSubmission(story.storyStatus,story.storyId))throw new ZiteError('FORBIDDEN',SUBMIT_STORY_BEFORE_PUBLISH_NOTICE);if(story.storyStatus!=='Published')throw new ZiteError('FORBIDDEN','Publish the approved story before scheduling its chapter');
 const ordered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));if(!ordered[0]||ordered[0].publicationStatus!=='Published'||ordered[0].id===chapter.id)throw new ZiteError('CONFLICT','Only chapters after the published first chapter can be scheduled.');if(!['Draft','Approved','Scheduled'].includes(chapter.publicationStatus??''))throw new ZiteError('CONFLICT','This chapter cannot be scheduled.');
 const timestamp=new Date(data.publishAt);if(timestamp.getTime()<=Date.now()+60000)throw new ZiteError('BAD_REQUEST','Choose a publication time at least one minute in the future');
 if(!chapter.chapterTitle?.trim()||!chapter.chapterBody?.trim())throw new ZiteError('BAD_REQUEST','Save the chapter title and text before scheduling');await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Scheduled',scheduledPublishAt:timestamp.toISOString()}});await refreshStoryStats(story.id);return {scheduled:true,publishAt:timestamp.toISOString()};
});

export const cancelScheduledChapter = signedInFn({method:'POST',description:'Cancels a scheduled chapter release and returns it to Draft'}).validator(z.object({chapterId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.authorId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned chapter found');
 if(chapter.publicationStatus!=='Scheduled')throw new ZiteError('CONFLICT','This chapter is not scheduled');
 await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Draft',scheduledPublishAt:null}});await refreshStoryStats(chapter.storyId??'');return {cancelled:true};
});

export const publishApprovedChapter = signedInFn({
 method:'POST',
 description:'Publishes an approved chapter of the author’s published story',
}).validator(z.object({chapterId:z.string()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const chapter=await zite.chapters.findOne({id:data.chapterId});
 if(!chapter||chapter.authorId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned chapter found');
 const story=await zite.stories.findOne({id:chapter.storyId??''});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','Publish the approved story first');
 if(storyNeedsReviewSubmission(story.storyStatus,story.storyId))throw new ZiteError('FORBIDDEN',SUBMIT_STORY_BEFORE_PUBLISH_NOTICE);
 if(story.storyStatus!=='Published')throw new ZiteError('FORBIDDEN','Publish the approved story first');
 const ordered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));if(!ordered[0]||ordered[0].publicationStatus!=='Published'||ordered[0].id===chapter.id)throw new ZiteError('CONFLICT','The first chapter is published with the story. Later chapters can be published directly.');if(!['Draft','Approved','Scheduled'].includes(chapter.publicationStatus??''))throw new ZiteError('CONFLICT','This chapter cannot be published in its current state.');
 if(!chapter.chapterBody?.trim())throw new ZiteError('BAD_REQUEST','Save the chapter text before publishing');await zite.chapters.update({id:chapter.id,record:{publicationStatus:'Published',publishedAt:new Date().toISOString(),scheduledPublishAt:null}});await refreshStoryStats(story.id);
 const countResult=await zite.sql({query:'SELECT COUNT(*) AS "chapterCount" FROM "Chapters" WHERE "storyId"=$1::text AND "publicationStatus"=$2',params:[story.id,'Published']});
 await zite.stories.update({id:story.id,record:{chapterCount:Number(countResult.rows[0]?.chapterCount??0)}});
 return {published:true};
});

export const grantPlatformRole = signedInFn({
 method:'POST',
 description:'Lets the protected Owner or Co-owner assign a non-owner platform role',
}).validator(z.object({userId:z.string(),role:z.enum(['Admin','Moderator','Editor','Author','Reader']),notes:z.string().trim().min(3).max(1000)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const actor=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']); if(actor==='Admin'&&data.role==='Admin')throw new ZiteError('FORBIDDEN','Only the Owner or Co-owner may appoint or remove Administrators');
 const {records:targetRoles}=await zite.platformRoles.findAll({filters:{userId:data.userId,active:true},limit:20});
 if(targetRoles.some(r=>r.role==='Owner'||r.role==='Co-owner'))throw new ZiteError('FORBIDDEN','Protected Owner and Co-owner roles cannot be changed through ordinary role assignment');
 if(actor==='Admin'&&targetRoles.some(r=>r.role==='Admin'))throw new ZiteError('FORBIDDEN','Administrators cannot modify another Administrator');
 if(!targetRoles.some(r=>r.role===data.role&&r.scope==='Platform'))await zite.platformRoles.create({record:{userId:data.userId,role:data.role,scope:'Platform',active:true,grantedByUserId:context.user.id,grantNotes:data.notes}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Role',targetId:data.userId,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Staff role assignment changed.',decisionNotes:'Assigned '+data.role+'; '+data.notes,reviewedBy:context.user.id}});
 return {granted:true};
});

export const listOwnerStaffDirectory = signedInFn({method:'GET',description:'Lists registered platform accounts and staff roles ordered by protected hierarchy'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']); const [users,roles,profiles,storyRecords]=await Promise.all([listAuthUsers().then(records=>({records})),findAllRows<any>(zite.platformRoles,{filters:{active:true}}).then(records=>({records})),findAllRows<any>(zite.readerProfiles,{}).then(records=>({records})),findAllRows<any>(zite.stories,{}).then(records=>({records}))]);
 const authorIds=new Set(storyRecords.records.map(st=>st.ownerUserId??'').filter(Boolean));
 const roleByUser=new Map<string,string[]>();for(const row of roles.records){const arr=roleByUser.get(row.userId??'')??[];arr.push(row.role??'Reader');roleByUser.set(row.userId??'',arr);}
 const profileByEmail=new Map(profiles.records.map(p=>[(p.accountEmail??'').toLowerCase(),p.displayName??'']));
 const level=(rs:string[])=>rs.includes('Owner')?0:rs.includes('Co-owner')?1:rs.includes('Admin')?2:rs.includes('Moderator')?3:rs.includes('Editor')?4:rs.includes('Author')?5:6;
  return users.records.map(u=>{const assigned=roleByUser.get(u.id)??['Reader'];const email=(u.email??'').toLowerCase();const profileName=profileByEmail.get(email);const authName=[u.firstName,u.lastName].filter(Boolean).join(' ').trim();const rawName=String(u.name??'').trim();const safeAuthName=rawName&&rawName!==u.id&&!/^\d+$/.test(rawName)?rawName:'';const name=profileName||authName||safeAuthName||email||'Unnamed account';const effectiveRoles=assigned.length===1&&assigned[0]==='Reader'&&authorIds.has(u.id)?['Author']:assigned;const department=effectiveRoles.includes('Owner')||effectiveRoles.includes('Co-owner')||effectiveRoles.includes('Admin')?'Platform Administration':effectiveRoles.includes('Moderator')?'Community Safety':effectiveRoles.includes('Editor')?'Editorial':effectiveRoles.includes('Author')?'Publishing':'Reader Community';return {id:u.id,email:u.email??'',name,roles:effectiveRoles,department,lastLogin:null,status:'Unknown'};}).sort((a,b)=>level(a.roles)-level(b.roles)||a.name.localeCompare(b.name))
});

export const revokePlatformRole = signedInFn({method:'POST',description:'Removes an authorized platform role while protecting the Owner from every ordinary role action'}).validator(z.object({userId:z.string(),role:z.enum(['Co-owner','Admin','Moderator','Editor','Author','Reader']),notes:z.string().trim().min(3).max(1000)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const actor=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);if(actor==='Admin'&&data.role==='Admin')throw new ZiteError('FORBIDDEN','Only the Owner or Co-owner may remove Administrators');
 if(data.role==='Co-owner'&&actor!=='Owner')throw new ZiteError('FORBIDDEN','Only the Platform Owner may remove the protected Co-owner');
 const targetRoles=await zite.platformRoles.findAll({filters:{userId:data.userId,active:true},limit:30});
 if(targetRoles.records.some(r=>r.role==='Owner'))throw new ZiteError('FORBIDDEN','The Platform Owner cannot be changed or removed through staff role management');
 if(targetRoles.records.some(r=>r.role==='Co-owner')&&data.role!=='Co-owner')throw new ZiteError('FORBIDDEN','The protected Co-owner account can only be changed by the Platform Owner through the Co-owner role control');
 const rows=targetRoles.records.filter(r=>r.role===data.role);
 if(!rows.length)throw new ZiteError('NOT_FOUND','The selected role is not active for this account');
 for(const row of rows)await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Revoked by '+context.user.id+': '+data.notes}});
 if(data.role==='Co-owner')for(const row of targetRoles.records.filter(r=>r.role!=='Co-owner'))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'All additional staff roles retired when the Platform Owner removed Co-owner authority.'}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Role',targetId:data.userId,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Staff role revoked.',decisionNotes:'Revoked '+data.role+'; '+data.notes,reviewedBy:context.user.id}});return {revoked:true};
});

export const issueAccountEnforcement = signedInFn({method:'POST',description:'Issues a permission-bounded warning, suspension or ban and records an immutable audit entry'}).validator(z.object({targetUserId:z.string(),type:z.enum(['Warning','Suspension','Temporary Ban','Permanent Ban']),reason:z.string().trim().min(5).max(4000),category:z.string().trim().min(2).max(120),durationDays:z.number().int().min(1).max(3650).optional(),relatedCaseId:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const actor=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);const target=await zite.platformRoles.findAll({filters:{userId:data.targetUserId,active:true},limit:20});const targetRoles=target.records.map(r=>r.role??'Reader');
 if(data.targetUserId===context.user.id)throw new ZiteError('FORBIDDEN','Staff cannot enforce restrictions on their own account');if(targetRoles.includes('Owner')||targetRoles.includes('Co-owner'))throw new ZiteError('FORBIDDEN','The Owner and Co-owner accounts are protected from staff enforcement');
 const targetRank=targetRoles.includes('Admin')?1:targetRoles.includes('Moderator')?2:targetRoles.includes('Editor')?3:targetRoles.includes('Author')?4:5;if(actor==='Moderator'&&targetRank<=2)throw new ZiteError('FORBIDDEN','Moderators cannot restrict administrators or other moderators');if(actor==='Admin'&&targetRank===1)throw new ZiteError('FORBIDDEN','Administrators cannot restrict other administrators');
 if(actor==='Moderator'&&data.type!=='Warning'&&data.type!=='Suspension')throw new ZiteError('FORBIDDEN','Moderators may warn or suspend for up to seven days; temporary and permanent bans require higher authority');if(data.type==='Permanent Ban'&&actor!=='Owner'&&actor!=='Co-owner'&&actor!=='Admin')throw new ZiteError('FORBIDDEN','Only administrators or the Owner can issue permanent bans');const days=data.type==='Warning'||data.type==='Permanent Ban'?undefined:data.durationDays??7;if(actor==='Moderator'&&days&&days>7)throw new ZiteError('FORBIDDEN','Moderator restriction duration is limited to 7 days');if(actor==='Admin'&&days&&days>365)throw new ZiteError('FORBIDDEN','Administrator restriction duration is limited to 365 days');
 const now=new Date(),expires=days?new Date(now.getTime()+days*86400000).toISOString():null;const row=await zite.accountEnforcement.create({record:{enforcementCase:'ENF-'+Date.now().toString(36).toUpperCase(),targetUserId:data.targetUserId,enforcementType:data.type,reason:data.reason,violationCategory:data.category,issuedByUserId:context.user.id,startedAt:now.toISOString(),expiresAt:expires,status:'Active',appealStatus:'None',durationDays:days??null,relatedModerationCaseId:data.relatedCaseId??null}});
 await zite.moderationAndAudit.create({record:{targetType:'Account Enforcement',targetId:row.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:data.type+': '+data.reason,decisionNotes:'Duration '+(days?days+' days':'indefinite')+'; category '+data.category,reviewedBy:context.user.id}});
 await zite.platformNotifications.create({record:{notificationTitle:'INKREALM moderation notice: '+data.type,notificationMessage:'Your account received a '+data.type.toLowerCase()+'. Category: '+data.category+'. Reason: '+data.reason+(expires?' Expires: '+expires:' No automatic expiry.'),recipientUserId:data.targetUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});return {issued:true,id:row.id,expiresAt:expires};
});

export const submitAccountAppeal = signedInFn({method:'POST',description:'Submits an appeal against the signed-in user account restriction'}).validator(z.object({enforcementId:z.string(),explanation:z.string().trim().min(20).max(8000),evidence:z.string().max(8000).default('')})).handler(async({data,context})=>{
 const record=await zite.accountEnforcement.findOne({id:data.enforcementId});if(!record||record.targetUserId!==context.user.id||record.status!=='Active')throw new ZiteError('NOT_FOUND','Active enforcement record not found for this account');
 const existingAppeals=await zite.accountAppeals.findAll({filters:{enforcementRecordId:record.id,appealingUserId:context.user.id},limit:20});
 if(existingAppeals.records.some(a=>['Submitted','Under Review','Awaiting Information'].includes(a.status??'')))throw new ZiteError('CONFLICT','An appeal for this restriction is already awaiting review.');
 const appeal=await zite.accountAppeals.create({record:{appealReference:'APL-'+crypto.randomUUID().slice(0,8).toUpperCase(),enforcementRecordId:record.id,appealingUserId:context.user.id,appealExplanation:data.explanation,evidenceNotes:data.evidence,assignedReviewerUserId:null,status:'Submitted',decisionExplanation:null,submittedAt:new Date().toISOString(),resolvedAt:null}});
 await zite.accountEnforcement.update({id:record.id,record:{appealStatus:'Submitted'}});
 const {records:staff}=await zite.platformRoles.findAll({filters:{active:true},limit:1000});
 const staffIds=[...new Set(staff.filter(r=>!isPendingStaffRow(r)&&['Owner','Co-owner','Admin'].includes(r.role??'')).map(r=>r.userId).filter(Boolean))] as string[];
 if(staffIds.length)await zite.platformNotifications.bulkCreate({records:staffIds.map(recipientUserId=>({notificationTitle:'New account appeal',notificationMessage:'Appeal '+appeal.appealReference+' is awaiting authorized review.',recipientUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}))});
 return {submitted:true,reference:appeal.appealReference};
});

export const listAccountAppeals = signedInFn({method:'GET',description:'Lists appeal cases for authorized platform administrators'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);const {records}=await zite.accountAppeals.findAll({filters:{status:{in:['Submitted','Under Review','Awaiting Information']}},sort:[{field:'submittedAt',direction:'asc'}],limit:500});return records.map(a=>({id:a.id,reference:a.appealReference??a.id,userId:a.appealingUserId??'',enforcementId:a.enforcementRecordId??'',explanation:a.appealExplanation??'',evidence:a.evidenceNotes??'',status:a.status??'Submitted',assigned:a.assignedReviewerUserId??''})) ;
});

export const updateAccountAppealStatus = signedInFn({method:'POST',description:'Updates an appeal review stage and notifies the affected account'}).validator(z.object({appealId:z.string(),status:z.enum(['Under Review','Awaiting Information','Closed']),notes:z.string().trim().min(5).max(2000)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const appeal=await zite.accountAppeals.findOne({id:data.appealId});
 if(!appeal||!['Submitted','Under Review','Awaiting Information'].includes(appeal.status??''))throw new ZiteError('NOT_FOUND','Appeal is not open for workflow updates');
 await zite.accountAppeals.update({id:appeal.id,record:{status:data.status,assignedReviewerUserId:context.user.id,decisionExplanation:data.notes}});
 await zite.platformNotifications.create({record:{notificationTitle:'Your INKREALM appeal was updated',notificationMessage:'Appeal '+(appeal.appealReference??appeal.id)+' is now '+data.status+'. Staff note: '+data.notes,recipientUserId:appeal.appealingUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
 await zite.moderationAndAudit.create({record:{targetType:'Account Appeal',targetId:appeal.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Appeal workflow status updated.',decisionNotes:data.status+': '+data.notes,reviewedBy:context.user.id}});
 return {updated:true,status:data.status};
});

export const reviewAccountAppeal = signedInFn({method:'POST',description:'Reviews an appeal, with independent review safeguards and a recorded decision'}).validator(z.object({appealId:z.string(),decision:z.enum(['Approved','Rejected']),notes:z.string().trim().min(10).max(4000)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const reviewer=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);const appeal=await zite.accountAppeals.findOne({id:data.appealId});if(!appeal||!['Submitted','Under Review','Awaiting Information'].includes(appeal.status??''))throw new ZiteError('NOT_FOUND','Appeal is not awaiting review');const enforcement=await zite.accountEnforcement.findOne({id:appeal.enforcementRecordId??''});if(!enforcement)throw new ZiteError('NOT_FOUND','The related enforcement record is missing');if(enforcement.issuedByUserId===context.user.id&&!['Owner','Co-owner'].includes(reviewer))throw new ZiteError('FORBIDDEN','The original enforcement issuer cannot review their own appeal; an Owner may conduct final escalated review');if(enforcement.enforcementType==='Permanent Ban'&&enforcement.issuedByUserId!==context.user.id&&!['Owner','Co-owner'].includes(reviewer)&&enforcement.issuedByUserId)throw new ZiteError('FORBIDDEN','Permanent-ban appeals require Owner review');
 const approved=data.decision==='Approved',now=new Date().toISOString();await zite.accountAppeals.update({id:appeal.id,record:{status:data.decision,decisionExplanation:data.notes,resolvedAt:now,assignedReviewerUserId:context.user.id}});await zite.accountEnforcement.update({id:enforcement.id,record:{appealStatus:data.decision,status:approved?'Reversed':enforcement.expiresAt&&new Date(enforcement.expiresAt).getTime()<=Date.now()?'Expired':'Active'}});await zite.platformNotifications.create({record:{notificationTitle:approved?'Appeal approved':'Appeal decision',notificationMessage:'Your INKREALM appeal '+appeal.appealReference+' was '+data.decision.toLowerCase()+'. Reviewer explanation: '+data.notes,recipientUserId:appeal.appealingUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});await zite.moderationAndAudit.create({record:{targetType:'Account Appeal',targetId:appeal.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Appeal review for enforcement '+enforcement.id,decisionNotes:data.decision+': '+data.notes,reviewedBy:context.user.id}});return {reviewed:true,decision:data.decision};
});

export const listActiveAccountRestriction = signedInFn({method:'GET',description:'Returns the signed-in account active enforcement state for the restricted-access screen'}).handler(async({context})=>{
 const {records}=await zite.accountEnforcement.findAll({filters:{targetUserId:context.user.id,status:'Active'},sort:[{field:'startedAt',direction:'desc'}],limit:100});const now=Date.now();const current=records.find(r=>['Suspension','Temporary Ban','Permanent Ban'].includes(r.enforcementType??'')&&(r.enforcementType==='Permanent Ban'||!r.expiresAt||new Date(r.expiresAt).getTime()>now));if(!current)return {restricted:false};const {records:appeals}=await zite.accountAppeals.findAll({filters:{enforcementRecordId:current.id,appealingUserId:context.user.id},sort:[{field:'submittedAt',direction:'desc'}],limit:1});const appeal=appeals[0];return {restricted:true,id:current.id,type:current.enforcementType,reason:current.reason??'',category:current.violationCategory??'',issuedAt:current.startedAt??'',expiresAt:current.expiresAt??'',appealStatus:current.appealStatus??'None',appealReference:appeal?.appealReference??'',appealSubmittedAt:appeal?.submittedAt??''};
});


export const listMyStoryKnowledge = signedInFn({
 method:'GET',
 description:'Lists private story knowledge owned by the signed-in author',
}).validator(z.object({storyId:z.string().optional()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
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
 await requireAccountNotRestricted(context.user.id);
 if(data.storyId!=='GLOBAL'){
  const story=await zite.stories.findOne({id:data.storyId});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned story found');
 }
 await requireAuthorFeature('storyvault');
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
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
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
 const ids=[...new Set(records.map(r=>r.authorUserId).filter((id):id is string=>Boolean(id)))];const users=ids.length?await zite.auth.findAllUsers({filters:{id:{in:ids}},limit:200}):{records:[]};const names=new Map<string,string>(users.records.map(u=>[u.id,String(u.name||[u.firstName,u.lastName].filter(Boolean).join(' ')||'INKREALM Reader')] as [string,string]));
 return records.map(r=>({id:r.id,rating:r.rating??0,content:r.content??'',authorId:r.authorUserId??'',authorName:names.get(r.authorUserId??'')??'INKREALM Reader',createdAt:r.createdAt??''}));
});

export const submitStoryReview = signedInFn({
 method:'POST',
 description:'Creates or updates the signed-in reader’s rating and review',
}).validator(z.object({storyId:z.string(),rating:z.number().int().min(1).max(5),content:z.string().trim().max(4000).default('')}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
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


// Platform invitations: invite links are single-use, expire after seven days,
// and only grant the public Reader or Author role.

const hasBlockBetween = async (a:string,b:string) => {
 const [ab,ba]=await Promise.all([
  userSafetyControls.findAll({filters:{ownerUserId:a,targetUserId:b,controlType:'Block'},limit:1}),
  userSafetyControls.findAll({filters:{ownerUserId:b,targetUserId:a,controlType:'Block'},limit:1}),
 ]);
 return Boolean(ab.records.length||ba.records.length);
};

const AUTHOR_RIGHTS_DECLARATION_VERSION = '2026-12-v1';
const AUTHOR_RIGHTS_DECLARATION_TEXT = 'I confirm that I own this work or have the necessary authorization to publish it on INKREALM; I have permission for third-party material included; I have the right to publish and distribute this work through the platform; my ownership and metadata declarations are accurate; and I understand the INKREALM copyright and publishing policies. This declaration does not transfer copyright or create automatic exclusivity.';
const recordAuthorRightsDeclaration = async (userId:string, storyId:string, context:'New Story Submission'|'Novel Submission'|'Resubmission') => {
 await authorRightsDeclarations.create({record:{declarationReference:'IR-RIGHTS-'+crypto.randomUUID().slice(0,8).toUpperCase(),userId,storyId,declarationVersion:AUTHOR_RIGHTS_DECLARATION_VERSION,declarationText:AUTHOR_RIGHTS_DECLARATION_TEXT,accepted:true,acceptedAt:new Date().toISOString(),submissionContext:context}});
};

const hashInviteToken = async (token: string) => {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
};
const escapeInviteHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

export const createPlatformInvite = signedInFn({
  method: 'POST',
  description: 'Creates a secure INKREALM invitation addressed to a member Profile ID and emails its single-use link',
}).validator(z.object({
  inviteeId: z.string().trim().min(4).max(254),
  role: z.enum(['Reader','Author','Moderator','Editor','Admin','Secondary Admin','Chief Editor','Supermoderator']).default('Reader'),
  purpose: z.enum(['Join INKREALM','Collaborate on a story','Try INKREALM']).default('Join INKREALM'),
}))
.handler(async ({data,context}) => {
 await requireAccountNotRestricted(context.user.id);
  // Delegated staff roles are stored under their compatible base option, with the exact designation kept in the audit trail.
  const DESIGNATION_TO_BASE:Record<string,string>={ 'Secondary Admin':'Admin','Chief Editor':'Editor','Supermoderator':'Moderator' };
  const designation=DESIGNATION_TO_BASE[data.role]?data.role:'';
  const storedRole=DESIGNATION_TO_BASE[data.role]??data.role;
  if(['Admin','Moderator','Editor'].includes(storedRole)){
   const inviter=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
   if(inviter==='Admin'&&(storedRole==='Admin'||designation))throw new ZiteError('FORBIDDEN','Only the Owner or Co-owner can invite Administrators, Chief Editors or Supermoderators');
  }
  // Invitations are addressed by INKREALM IDs only — the big Profile ID shown
  // on a member's profile (INK-… handle) or their permanent account ID. Email
  // addresses are never typed into INKREALM to invite someone; the resolved
  // account email is used server-side for delivery and acceptance matching.
  const rawId = data.inviteeId.trim();
  if (/@/.test(rawId)) throw new ZiteError('BAD_REQUEST', 'Invite members by their Profile ID (the big ID shown on their profile), not by email address.');
  let email = '';
  if (isValidMemberId(rawId)) {
    const profile = (await zite.readerProfiles.findAll({ filters: { memberId: rawId } as any, limit: 1 }).catch(() => ({ records: [] as any[] }))).records[0];
    if (!profile?.accountEmail) throw new ZiteError('NOT_FOUND', 'No INKREALM member has that Profile ID yet. INK- handles appear on profiles after the database sync — the account ID shown on the profile works today.');
    email = String(profile.accountEmail).trim().toLowerCase();
  } else {
    const account = await findAuthUser(rawId).catch(() => undefined);
    if (account?.email) {
      email = String(account.email).trim().toLowerCase();
    } else {
      const profile = await zite.readerProfiles.findOne({ id: rawId }).catch(() => undefined);
      if (!profile?.accountEmail) throw new ZiteError('NOT_FOUND', 'No INKREALM account matches that Profile ID.');
      email = String(profile.accountEmail).trim().toLowerCase();
    }
  }
  const {records:pending} = await platformInvitations.findAll({filters:{invitedByUserId:context.user.id,inviteStatus:'Pending'},limit:100});
  const now=Date.now();
  const active=pending.filter((i:any)=>new Date(i.expiresAt??0).getTime()>now);
  if(active.length>=10)throw new ZiteError('RATE_LIMITED','You have reached the limit of 10 active invitations. Revoke or wait for one to expire.');
  const existing=active.find((i:any)=>String(i.inviteEmail??'').toLowerCase()===email);
  if(existing)throw new ZiteError('CONFLICT','You already have an active invitation for this account.');
  const token=crypto.randomUUID()+'.'+crypto.randomUUID();
  const expiresAt=new Date(now+7*24*60*60*1000).toISOString();
  // The exact designation is persisted as a real column (inviteDesignation) and
  // still recorded in the audit trail. createWithOptionalFields degrades safely
  // on databases where the column has not been provisioned yet.
  const created=await createWithOptionalFields(platformInvitations,{
    inviteEmail:email,inviteTokenHash:await hashInviteToken(token),inviteRole:storedRole as any,
    inviteStatus:'Pending',invitedByUserId:context.user.id,expiresAt,acceptedUserId:null,inviteSentAt:null,
  },designation?{inviteDesignation:designation}:undefined);
  const inviteUrl=process.env.ZITE_APP_URL+'/#invite='+encodeURIComponent(token);
  let emailSent=false;let warnings:string[]=[];
  try{
    const result=await Email.send({to:created.inviteEmail,subject:'INKREALM invitation: '+data.purpose,lang:'en',html:
      '<h1 style="margin:0 0 12px;font-size:24px;">Your invitation to INKREALM</h1>'+
      '<p style="margin:0 0 16px;">'+escapeInviteHtml(context.user.name||'An INKREALM member')+' invited you to '+escapeInviteHtml(data.purpose.toLowerCase())+' as a '+escapeInviteHtml(data.role)+'. This link expires in seven days and can be used once.</p>'+
      '<a class="button" href="'+escapeInviteHtml(inviteUrl)+'">Accept your INKREALM invitation</a>'+
      '<p style="margin:20px 0 0;font-size:13px;">If you weren’t expecting this invitation, you can ignore this email.</p>'});
    emailSent=result.success;warnings=result.warnings??[];
  }catch(error){warnings=[error instanceof Error?error.message:'Email could not be sent'];}
  if(emailSent)await platformInvitations.update({id:created.id,record:{inviteSentAt:new Date().toISOString()}});
  const matched=await listAuthUsers();const invitedAccount=matched.find(u=>(u.email??'').toLowerCase()===email);if(invitedAccount){await platformNotifications.create({record:{notificationTitle:'You have an INKREALM invitation',notificationMessage:(context.user.name||'An INKREALM member')+' invited you to '+data.purpose.toLowerCase()+' as '+data.role+'. Check your email or open the invitation page to accept.',recipientUserId:invitedAccount.id,notificationType:'Invite',targetUrl:process.env.ZITE_APP_URL+'/#invite='+encodeURIComponent(token),read:false}});}
  await zite.moderationAndAudit.create({record:{targetType:'Platform Invitation',targetId:created.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Invitation created for '+email,decisionNotes:'Purpose '+data.purpose+'; role '+storedRole+'; email sent '+emailSent+(designation?'; Designation: '+designation:''),reviewedBy:context.user.id}});
  return {created:true,emailSent,warnings,inviteUrl,expiresAt,role:data.role};
});

export const listMyPlatformInvites = signedInFn({
  method:'GET',
  description:'Lists invitations created by the signed-in member, or all invitations for protected Owner and Co-owner accounts',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const roleRows=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});
 const canManageAll=roleRows.records.some(r=>!isPendingStaffRow(r)&&['Owner','Co-owner'].includes(r.role??''));
 const {records}=await platformInvitations.findAll({sort:[{field:'createdAt',direction:'desc'}],limit:1000});
 return records.filter((i:any)=>canManageAll||i.invitedByUserId===context.user.id).map((i:any)=>({id:i.id,email:i.inviteEmail??'',role:i.inviteRole??'Reader',status:new Date(i.expiresAt??0).getTime()<Date.now()&&i.inviteStatus==='Pending'?'Expired':i.inviteStatus??'Pending',expiresAt:i.expiresAt??'',sent:Boolean(i.inviteSentAt)}));
});

export const revokePlatformInvite = signedInFn({
  method:'POST',
  description:'Revokes a pending invitation created by the signed-in member',
}).validator(z.object({inviteId:z.string()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
  const invite=await platformInvitations.findOne({id:data.inviteId});
  if(!invite)throw new ZiteError('NOT_FOUND','Invitation not found');
  const actorRows=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});const elevated=actorRows.records.some(r=>!isPendingStaffRow(r)&&['Owner','Co-owner'].includes(r.role??''));if(invite.invitedByUserId!==context.user.id&&!elevated)throw new ZiteError('FORBIDDEN','Only the inviter, Owner or Co-owner can revoke this invitation.');
  if(invite.inviteStatus!=='Pending')throw new ZiteError('CONFLICT','Only pending invitations can be revoked');
  await platformInvitations.update({id:invite.id,record:{inviteStatus:'Revoked'}});
  await zite.moderationAndAudit.create({record:{targetType:'Platform Invitation',targetId:invite.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Pending staff invitation revoked for '+String(invite.inviteEmail??'unknown recipient')+'.',decisionNotes:'Invitation role '+String(invite.inviteRole??'Reader')+'; revoked by '+context.user.id+'.',reviewedBy:context.user.id}});
  return {revoked:true};
});

export const resendPlatformInvite = signedInFn({
 method:'POST',
 description:'Rotates and resends a pending INKREALM invitation with a fresh seven-day single-use link',
}).validator(z.object({inviteId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const invite=await platformInvitations.findOne({id:data.inviteId});
 if(!invite||!['Pending','Expired'].includes(invite.inviteStatus??''))throw new ZiteError('NOT_FOUND','Only a pending or expired invitation can be resent.');
 const actorRoles=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});
 const actorRolesActive=actorRoles.records.filter(r=>!isPendingStaffRow(r));
 const actor=actorRolesActive.some(r=>r.role==='Owner')?'Owner':actorRolesActive.some(r=>r.role==='Co-owner')?'Co-owner':actorRolesActive.some(r=>r.role==='Admin')?'Admin':'';
 const isInviter=invite.invitedByUserId===context.user.id;
 if(!isInviter&&!['Owner','Co-owner','Admin'].includes(actor))throw new ZiteError('FORBIDDEN','Only the inviter or authorized platform staff can resend this invitation.');
 const invitedRole=String(invite.inviteRole??'Reader');
 if(invitedRole==='Admin'&&!['Owner','Co-owner'].includes(actor))throw new ZiteError('FORBIDDEN','Only the Owner or Co-owner can resend an Administrator invitation.');
 if(['Moderator','Editor'].includes(invitedRole)&&!['Owner','Co-owner','Admin'].includes(actor))throw new ZiteError('FORBIDDEN','Administrator authority is required to resend this staff invitation.');
 const token=crypto.randomUUID()+'.'+crypto.randomUUID();
 const expiresAt=new Date(Date.now()+7*24*60*60*1000).toISOString();
 await platformInvitations.update({id:invite.id,record:{inviteTokenHash:await hashInviteToken(token),inviteStatus:'Pending',expiresAt,inviteSentAt:null}});
 const inviteUrl=process.env.ZITE_APP_URL+'/#invite='+encodeURIComponent(token);
 let emailSent=false;let warnings:string[]=[];
 try{const result=await Email.send({to:invite.inviteEmail,subject:'Your INKREALM invitation has been resent',lang:'en',html:'<h1>Your INKREALM invitation</h1><p>Your invitation has a new secure link and expires in seven days.</p><a class="button" href="'+escapeInviteHtml(inviteUrl)+'">Accept your INKREALM invitation</a>'});emailSent=result.success;warnings=result.warnings??[];}catch(error){warnings=[error instanceof Error?error.message:'Email could not be sent'];}
 if(emailSent)await platformInvitations.update({id:invite.id,record:{inviteSentAt:new Date().toISOString()}});
 const priorDesignation=String(optionalField<string>(invite,'inviteDesignation')??'').trim()||/Designation: ([^;]+)/.exec((await zite.moderationAndAudit.findAll({filters:{targetType:'Platform Invitation',targetId:invite.id},limit:5}).catch(()=>({records:[] as any[]}))).records.map((row:any)=>String(row.decisionNotes??'')).join(' '))?.[1]?.trim();
 await zite.moderationAndAudit.create({record:{targetType:'Platform Invitation',targetId:invite.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Invitation resent to '+String(invite.inviteEmail??'unknown recipient')+'.',decisionNotes:'Role '+invitedRole+'; email sent '+emailSent+'; expiry '+expiresAt+(priorDesignation?'; Designation: '+priorDesignation:''),reviewedBy:context.user.id}});
 return {resent:true,emailSent,warnings,inviteUrl,expiresAt};
});

export const deletePlatformInvite = signedInFn({method:'POST',description:'Permanently deletes an unaccepted invitation owned by the signed-in member or protected platform leadership'}).validator(z.object({inviteId:z.string()})).handler(async({data,context})=>{await requireAccountNotRestricted(context.user.id);const invite=await platformInvitations.findOne({id:data.inviteId});if(!invite)throw new ZiteError('NOT_FOUND','Invitation not found');const roles=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:20});const elevated=roles.records.some(r=>!isPendingStaffRow(r)&&['Owner','Co-owner'].includes(r.role??''));if(invite.invitedByUserId!==context.user.id&&!elevated)throw new ZiteError('FORBIDDEN','Only the inviter, Owner or Co-owner can delete this invitation');if(invite.inviteStatus==='Accepted')throw new ZiteError('CONFLICT','Accepted invitations are retained for account-security records');await platformInvitations.delete({id:invite.id});await zite.moderationAndAudit.create({record:{targetType:'Platform Invitation',targetId:invite.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Unaccepted invitation deleted.',decisionNotes:'Deleted by '+context.user.id,reviewedBy:context.user.id}});return{deleted:true};});

export const acceptPlatformInvite = signedInFn({
  method:'POST',
  description:'Accepts a valid single-use INKREALM invitation for the signed-in email',
}).validator(z.object({token:z.string().min(20).max(200)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
  const invite=await platformInvitations.findOne({filters:{inviteTokenHash:await hashInviteToken(data.token)}});
  if(!invite||invite.inviteStatus!=='Pending')throw new ZiteError('NOT_FOUND','This invitation is invalid, already used, or revoked');
  if(new Date(invite.expiresAt??0).getTime()<Date.now()){
    await platformInvitations.update({id:invite.id,record:{inviteStatus:'Expired'}});
    throw new ZiteError('CONFLICT','This invitation has expired');
  }
  if(!context.user.email||context.user.email.trim().toLowerCase()!==String(invite.inviteEmail??'').trim().toLowerCase())
    throw new ZiteError('FORBIDDEN','Sign in using the email address this invitation was sent to');
  const {records:roles}=await zite.platformRoles.findAll({filters:{userId:context.user.id,scope:'Platform',active:true},limit:20});
  if(!roles.some(r=>r.role===invite.inviteRole)){
    const baseInvitedRole=['Admin','Moderator','Editor','Author','Reader'].includes(invite.inviteRole??'')?invite.inviteRole:'Reader';
    if(baseInvitedRole==='Admin')await requirePlatformRole(invite.invitedByUserId??'', ['Owner','Co-owner']); else if(['Moderator','Editor'].includes(baseInvitedRole??''))await requirePlatformRole(invite.invitedByUserId??'', ['Owner','Co-owner','Admin']);
    // Delegated staff roles are invited under their base option; the exact
    // designation comes only from the structured invitation column (free-form
    // audit text is never parsed for authorization data).
    const designated=String(optionalField<string>(invite,'inviteDesignation')??'').trim();
    const exactRole=designated&&['Secondary Admin','Chief Editor','Supermoderator'].includes(designated)?designated:baseInvitedRole;
    const {composeGrantNotes}=await import('@project/components/platform/permissions');
    await zite.platformRoles.create({record:{userId:context.user.id,role:baseInvitedRole,scope:'Platform',active:true,grantedByUserId:invite.invitedByUserId,grantNotes:composeGrantNotes('Accepted verified single-use platform invitation.',{designation:exactRole==='Admin'?'Secondary Admin':exactRole,status:'Active'})}});
  }
  await platformInvitations.update({id:invite.id,record:{inviteStatus:'Accepted',acceptedUserId:context.user.id}});
  await platformNotifications.create({record:{notificationTitle:'Invitation accepted',notificationMessage:(context.user.name||context.user.email)+' accepted your INKREALM invitation.',recipientUserId:invite.invitedByUserId,notificationType:'Invite',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
  return {accepted:true,role:['Admin','Moderator','Editor','Author','Reader'].includes(invite.inviteRole??'')?invite.inviteRole:'Reader'};
});


export const listMyNotifications = signedInFn({
  method:'GET',
  description:'Lists notifications for the signed-in INKREALM account',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
  const {records}=await platformNotifications.findAll({filters:{recipientUserId:context.user.id},sort:[{field:'createdAt',direction:'desc'}],limit:100});
  return records.map((n:any)=>({id:n.id,title:n.notificationTitle??'INKREALM update',message:n.notificationMessage??'',type:n.notificationType??'System',targetUrl:n.targetUrl??'',read:Boolean(n.read),createdAt:n.createdAt??''}));
});

export const markNotificationRead = signedInFn({
  method:'POST',
  description:'Marks one of the signed-in reader’s notifications as read',
}).validator(z.object({notificationId:z.string()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
  const item=await platformNotifications.findOne({id:data.notificationId});
  if(!item||item.recipientUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Notification not found');
  await platformNotifications.update({id:item.id,record:{read:true}});
  return {read:true};
});

export const markAllNotificationsRead = signedInFn({
  method:'POST',
  description:'Marks all notifications belonging to the signed-in account as read',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
  // Page through every unread notification instead of truncating at the first
  // 1000 matches (the bounded loop guards against a misbehaving driver).
  let updated=0;
  for(let page=0;page<20;page++){
    const {records}=await platformNotifications.findAll({filters:{recipientUserId:context.user.id,read:false},limit:500});
    if(!records.length)break;
    for(const item of records){await platformNotifications.update({id:item.id,record:{read:true}});updated++;}
  }
  return {updated};
});


export const createMyReaderCollection = signedInFn({
 method:'POST',description:'Creates a reader-owned public or private story collection',
}).validator(z.object({title:z.string().trim().min(2).max(80),description:z.string().trim().max(400).default(''),visibility:z.enum(['Public','Private']).default('Public')}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const key=crypto.randomUUID();await readerCollections.bulkCreate({records:[{collectionKey:key,ownerUserId:context.user.id,title:data.title,description:data.description,visibility:data.visibility,createdAt:new Date().toISOString()}],matchOn:['collectionKey']});
 return {collectionKey:key};
});

export const addStoryToMyReaderCollection = signedInFn({
 method:'POST',description:'Adds an approved published story to a collection owned by the signed-in reader',
}).validator(z.object({collectionKey:z.string(),storyId:z.string()}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const [collection,story]=await Promise.all([readerCollections.findOne({filters:{collectionKey:data.collectionKey}}),zite.stories.findOne({id:data.storyId})]);
 if(!collection||collection.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','You can only edit your own collections');
 if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','Only published stories can be added');
 const key=data.collectionKey+'_'+data.storyId;
 const existing=await readerCollectionStories.findOne({filters:{entryKey:key}});
 if(existing)return {added:false};
 await readerCollectionStories.bulkCreate({records:[{entryKey:key,collectionKey:data.collectionKey,storyId:data.storyId,position:Date.now(),addedAt:new Date().toISOString()}],matchOn:['entryKey']});
 return {added:true};
});

export const removeStoryFromMyReaderCollection = signedInFn({
 method:'POST',description:'Removes a story from a collection owned by the signed-in reader',
}).validator(z.object({collectionKey:z.string(),storyId:z.string()}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const collection=await readerCollections.findOne({filters:{collectionKey:data.collectionKey}});
 if(!collection||collection.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','You can only edit your own collections');
 const entry=await readerCollectionStories.findOne({filters:{entryKey:data.collectionKey+'_'+data.storyId}});
 if(entry)await readerCollectionStories.delete({id:entry.id});
 return {removed:true};
});

export const listMyReaderCollections = signedInFn({
 method:'GET',description:'Lists the signed-in reader’s collections and their published stories',
}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const mine=await readerCollections.findAll({filters:{ownerUserId:context.user.id},sort:[{field:'createdAt',direction:'desc'}],limit:200});
 const entries=await readerCollectionStories.findAll({limit:2000});
 const stories=await zite.stories.findAll({filters:{storyStatus:'Published'},limit:2000});
 const byId=new Map(stories.records.map(story=>[story.id,story]));
 return mine.records.map(collection=>({key:collection.collectionKey,title:collection.title??'Untitled collection',description:collection.description??'',visibility:collection.visibility??'Private',stories:entries.records.filter(entry=>entry.collectionKey===collection.collectionKey).sort((a,b)=>Number(a.position??0)-Number(b.position??0)).map(entry=>byId.get(entry.storyId??'')).filter(Boolean).map(story=>({id:story!.id,title:story!.storyTitle??'Untitled',author:story!.author??'INKREALM Author',cover:story!.coverImage?.[0]?.url??null,synopsis:story!.synopsis??''}))}));
});

export const listPublicReaderCollections = publicFn({
 method:'GET',description:'Lists public reader-created story collections',
}).handler(async()=>{
 const [collections,entries,stories]=await Promise.all([readerCollections.findAll({filters:{visibility:'Public'},sort:[{field:'createdAt',direction:'desc'}],limit:500}),readerCollectionStories.findAll({limit:2000}),zite.stories.findAll({filters:{storyStatus:'Published'},limit:2000})]);
 const byId=new Map(stories.records.map(story=>[story.id,story]));
 return collections.records.map(collection=>({key:collection.collectionKey,title:collection.title??'Untitled collection',description:collection.description??'',stories:entries.records.filter(entry=>entry.collectionKey===collection.collectionKey).sort((a,b)=>Number(a.position??0)-Number(b.position??0)).map(entry=>byId.get(entry.storyId??'')).filter(Boolean).map(story=>({id:story!.id,title:story!.storyTitle??'Untitled',author:story!.author??'INKREALM Author',cover:story!.coverImage?.[0]?.url??null,synopsis:story!.synopsis??''}))}));
});

export const listMyReadingHistory = signedInFn({
  method:'GET',
  description:'Returns the signed-in reader’s recent saved chapter positions',
}).handler(async ({context})=>{
 await requireAccountNotRestricted(context.user.id);
  const {records:progress}=await zite.readingProgress.findAll({filters:{readerId:context.user.id},sort:[{field:'updatedAt',direction:'desc'}],limit:100});
  // Batch the chapter/story lookups so a full history page is not ~200
  // sequential round-trips.
  const result:any[]=[];
  for(let i=0;i<progress.length;i+=25){
    const chunk=progress.slice(i,i+25);
    const pairs=await Promise.all(chunk.map(async p=>({
      p,
      chapter:await zite.chapters.findOne({id:p.chapterId??''}),
      story:await zite.stories.findOne({id:p.storyId??''}),
    })));
    for(const {p,chapter,story} of pairs)
      if(chapter&&story&&chapter.publicationStatus==='Published'&&story.storyStatus==='Published')
        result.push({storyId:story.id,storyTitle:story.storyTitle??'Untitled',chapterId:chapter.id,chapterTitle:chapter.chapterTitle??'Chapter',chapterNumber:chapter.chapterNumber??0,position:p.lastReadingPosition??0,updatedAt:p.updatedAt??''});
  }
  return result;
});

export const listMyAuthorAnalytics = signedInFn({
  method:'GET',
  description:'Calculates live publication, chapter-open and signed-in reader progress metrics for the author',
}).handler(async ({context})=>{
  await requireAccountNotRestricted(context.user.id);
  const [storyResult,readerResult]=await Promise.all([
    zite.sql({query:`
      SELECT s.id, COALESCE(s."storyTitle",'Untitled') AS title,
        COALESCE(s."storyStatus",'Draft') AS status,
        COALESCE(s."rating",0) AS ratings,
        COALESCE(s."totalChapterOpens",0) AS "storyOpens",
        COALESCE(ch."chapterCount",0) AS "chapterCount",
        COALESCE(ch."chapterOpens",0) AS "chapterOpens",
        COALESCE(pr."trackedReaders",0) AS "trackedReaders",
        COALESCE(pr."activeReaders30d",0) AS "activeReaders30d",
        COALESCE(pr."chaptersWithProgress",0) AS "chaptersWithProgress",
        COALESCE(rs."trackedChapterReads",0) AS "trackedChapterReads",
        COALESCE(rs."completedReads",0) AS "completedReads",
        COALESCE(rs."averageProgress",0) AS "averageProgress",
        COALESCE(rs."averageReadDurationSeconds",0) AS "averageReadDurationSeconds"
      FROM "Stories" s
      LEFT JOIN (
        SELECT "storyId",
          COUNT(*) FILTER (WHERE "publicationStatus"='Published') AS "chapterCount",
          COALESCE(SUM("chapterOpens") FILTER (WHERE "publicationStatus"='Published'),0) AS "chapterOpens"
        FROM "Chapters" GROUP BY "storyId"
      ) ch ON ch."storyId"=s.id::text
      LEFT JOIN (
        SELECT "storyId",
          COUNT(DISTINCT "readerId") AS "trackedReaders",
          COUNT(DISTINCT "readerId") FILTER (WHERE updated_at >= now() - interval '30 days') AS "activeReaders30d",
          COUNT(DISTINCT "chapterId") AS "chaptersWithProgress"
        FROM "ReadingProgress" GROUP BY "storyId"
      ) pr ON pr."storyId"=s.id::text
      LEFT JOIN (
        SELECT "storyId",
          COUNT(*) FILTER (WHERE "progressPercent">0) AS "trackedChapterReads",
          COUNT(*) FILTER (WHERE "completed"=true) AS "completedReads",
          ROUND(AVG("progressPercent")) AS "averageProgress",
          ROUND(AVG("readDurationSeconds")) AS "averageReadDurationSeconds"
        FROM "ChapterReadingSignals" GROUP BY "storyId"
      ) rs ON rs."storyId"=s.id::text
      WHERE s."ownerUserId"=$1
      ORDER BY s.created_at DESC, s.id ASC
      LIMIT 200
    `,params:[context.user.id]}),
    zite.sql({query:`
      SELECT COUNT(DISTINCT p."readerId") AS "trackedReaders",
        COUNT(DISTINCT p."readerId") FILTER (WHERE p.updated_at >= now() - interval '30 days') AS "activeReaders30d"
      FROM "Stories" s
      JOIN "ReadingProgress" p ON p."storyId"=s.id::text
      WHERE s."ownerUserId"=$1
    `,params:[context.user.id]}),
  ]);
  const rows=storyResult.rows.map((row:any)=>({
    id:String(row.id),title:String(row.title??'Untitled'),status:String(row.status??'Draft'),
    chapterCount:Number(row.chapterCount??0),chapterOpens:Number(row.chapterOpens??0),
    storyOpens:Number(row.storyOpens??0),ratings:Number(row.ratings??0),
    trackedReaders:Number(row.trackedReaders??0),activeReaders30d:Number(row.activeReaders30d??0),
    chaptersWithProgress:Number(row.chaptersWithProgress??0),
    trackedChapterReads:Number(row.trackedChapterReads??0),completedReads:Number(row.completedReads??0),
    averageProgress:Number(row.averageProgress??0),averageReadDurationSeconds:Number(row.averageReadDurationSeconds??0),
    completionRate:Number(row.trackedChapterReads?Math.round(Number(row.completedReads??0)/Number(row.trackedChapterReads)*100):0),
  }));
  const trackedReaders=Number(readerResult.rows[0]?.trackedReaders??0);
  const activeReaders30d=Number(readerResult.rows[0]?.activeReaders30d??0);
  return {
    stories:rows,totalStories:rows.length,publishedStories:rows.filter(s=>s.status==='Published').length,
    totalPublishedChapters:rows.reduce((n,s)=>n+s.chapterCount,0),
    totalChapterOpens:rows.reduce((n,s)=>n+s.chapterOpens,0),
    totalStoryOpens:rows.reduce((n,s)=>n+s.storyOpens,0),
    trackedReaders,activeReaders30d,
  };
});


export const listMyEditorialFeedback = signedInFn({
  method:'GET',
  description:'Lists review notes for the signed-in author’s own story and chapter submissions',
}).handler(async({context})=>{
  await requireAccountNotRestricted(context.user.id);
  const [stories,chapters,cases]=await Promise.all([
    zite.stories.findAll({filters:{ownerUserId:context.user.id},limit:200}),
    zite.chapters.findAll({filters:{authorId:context.user.id},limit:2000}),
    zite.moderationAndAudit.findAll({filters:{caseType:'Story Submission',caseStatus:'Actioned'},sort:[{field:'createdAt',direction:'desc'}],limit:2000}),
  ]);
  const owned=new Map<string,{title:string;type:'Story'|'Chapter'}>();
  for(const story of stories.records)owned.set(story.id,{title:story.storyTitle??'Untitled story',type:'Story'});
  for(const chapter of chapters.records)owned.set(chapter.id,{title:chapter.chapterTitle??'Untitled chapter',type:'Chapter'});
  return cases.records.filter(item=>item.targetId&&owned.has(item.targetId)&&['Story','Chapter'].includes(item.targetType??'')).map(item=>{
    const target=owned.get(item.targetId!)!;
    const note=item.decisionNotes??'';
    const split=note.indexOf(':');
    return {id:item.id,title:target.title,targetType:target.type,decision:split>0?note.slice(0,split):'Reviewed',notes:split>0?note.slice(split+1).trim():note,reviewedAt:item.createdAt??''};
  });
});

export const recordPublishedChapterOpen = publicFn({
  method:'POST',
  description:'Records a chapter open for public reading analytics (idempotent per open key)',
}).validator(z.object({chapterId:z.string(),openKey:z.string().trim().max(64).default(''),referrerSource:z.string().trim().max(120).default(''),referrerMedium:z.string().trim().max(120).default(''),referrerCampaign:z.string().trim().max(160).default('')}))
.handler(async ({data})=>{
  const chapter=await zite.chapters.findOne({id:data.chapterId});
  if(!chapter||chapter.publicationStatus!=='Published')return {recorded:false};
  const story=await zite.stories.findOne({id:chapter.storyId??''});
  if(!story||story.storyStatus!=='Published')return {recorded:false};
  // Idempotent recording: clients send one random openKey per chapter view, so a
  // retried, double-fired or refreshed beacon never inserts twice or double-counts.
  const safeKey=data.openKey.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,64);
  const eventReference=safeKey?chapter.id+'-open-'+safeKey:chapter.id+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
  if(safeKey){
    const prior=await chapterOpenEvents.findOne({filters:{eventReference}});
    if(prior)return {recorded:true,duplicate:true,openedAt:prior.openedAt??''};
  }
  // Anti-flood backpressure: no chapter can record more opens than the cap in a
  // minute, which bounds counter inflation from scripted beaconing. Fail open —
  // if the window cannot be counted the open is still recorded honestly below.
  const windowStart=new Date(Date.now()-OPEN_EVENT_WINDOW_MS).toISOString();
  try{
    const recent=await chapterOpenEvents.findAll({filters:{chapterId:chapter.id,openedAt:{gte:windowStart}},limit:OPEN_EVENT_WINDOW_LIMIT+1});
    if((recent.records??[]).length>OPEN_EVENT_WINDOW_LIMIT)return {recorded:false,throttled:true};
  }catch{/* window probe unavailable — do not block recording */}
  const openedAt=new Date().toISOString();
  const cleanAttribution=(value:string,max:number)=>value.replace(/[^a-zA-Z0-9 ._:/-]/g,'').trim().slice(0,max);
  const referrerSource=cleanAttribution(data.referrerSource,120)||'direct';
  const referrerMedium=cleanAttribution(data.referrerMedium,120);
  const referrerCampaign=cleanAttribution(data.referrerCampaign,160);
  await chapterOpenEvents.create({record:{eventReference,storyId:story.id,chapterId:chapter.id,openedAt,referrerSource,referrerMedium,referrerCampaign}});
  // Atomic SQL increments so concurrent opens never lose counts; fall back to a
  // fresh read-modify-write per table if the SQL mirror rejects the UPDATE.
  try{
    await zite.sql({query:'UPDATE "Chapters" SET "chapterOpens"=COALESCE("chapterOpens",0)+1 WHERE id::text=$1',params:[chapter.id]});
  }catch{
    const fresh=await zite.chapters.findOne({id:chapter.id});
    await zite.chapters.update({id:chapter.id,record:{chapterOpens:Number(fresh?.chapterOpens??0)+1}});
  }
  try{
    await zite.sql({query:'UPDATE "Stories" SET "totalChapterOpens"=COALESCE("totalChapterOpens",0)+1 WHERE id::text=$1',params:[story.id]});
  }catch{
    const fresh=await zite.stories.findOne({id:story.id});
    await zite.stories.update({id:story.id,record:{totalChapterOpens:Number(fresh?.totalChapterOpens??0)+1}});
  }
  return {recorded:true,openedAt};
});


export const listGuildHallPosts=publicFn({
 method:'GET',description:'Lists published community discussions in the INKREALM Guild Hall',
}).handler(async()=>{
 const {records}=await guildPosts.findAll({filters:{postStatus:'Published'},sort:[{field:'createdAt',direction:'desc'}],limit:100});
 return records.map((p:any)=>({id:p.id,title:p.postTitle??'Community post',content:p.postContent??'',author:p.postAuthorName??'INKREALM Member',authorId:p.postAuthorUserId??'',category:p.postCategory??'Reader Discussion',createdAt:p.createdAt??''}));
});
export const createGuildHallPost=signedInFn({
 method:'POST',description:'Publishes a community discussion in the INKREALM Guild Hall',
}).validator(z.object({title:z.string().trim().min(4).max(180),content:z.string().trim().min(10).max(6000),category:z.enum(['Reader Discussion','Author Q&A','Writing Advice','Community Event','Genre Club','Reading Challenge','Book Recommendations'])}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const created=await guildPosts.create({record:{postTitle:data.title,postContent:data.content,postAuthorUserId:context.user.id,postAuthorName:publicAccountName(context.user.name,'INKREALM Member'),postCategory:data.category,postStatus:'Published'}});
 return {created:true,id:created.id};
});
export const listGuildHallReplies=publicFn({
 method:'GET',description:'Lists visible replies to a published Guild Hall discussion',
}).validator(z.object({postId:z.string()}))
.handler(async({data})=>{
 const post=await guildPosts.findOne({id:data.postId});
 if(!post||post.postStatus!=='Published')return [];
 const {records}=await guildReplies.findAll({filters:{replyPostId:data.postId,replyStatus:'Visible'},sort:[{field:'createdAt',direction:'asc'}],limit:250});
 return records.map((r:any)=>({id:r.id,content:r.replyContent??'',author:r.replyAuthorName??'Member',authorId:r.replyAuthorUserId??'',createdAt:r.createdAt??''}));
});
export const createGuildHallReply=signedInFn({
 method:'POST',description:'Adds a reply to a published Guild Hall discussion',
}).validator(z.object({postId:z.string(),content:z.string().trim().min(2).max(3000)}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const post=await guildPosts.findOne({id:data.postId});
 if(!post||post.postStatus!=='Published')throw new ZiteError('NOT_FOUND','Discussion not found');
 if(post.postAuthorUserId&&await hasBlockBetween(context.user.id,post.postAuthorUserId))throw new ZiteError('FORBIDDEN','Replies are unavailable between these accounts because a block is active');
 const created=await guildReplies.create({record:{replyContent:data.content,replyPostId:data.postId,replyAuthorUserId:context.user.id,replyAuthorName:publicAccountName(context.user.name,'INKREALM Member'),replyStatus:'Visible'}});
 return {created:true,id:created.id};
});


export const submitSupportRequest=signedInFn({
 method:'POST',description:'Creates a private INKREALM support request for the signed-in account',
}).validator(z.object({category:z.enum(['Account','Reading','Authoring','Safety','Other']),message:z.string().trim().min(10).max(4000)}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const ticket=await zite.moderationAndAudit.create({record:{targetType:'Support',targetId:context.user.id,caseType:'Community Report',caseStatus:'Open',reasonAndEvidence:'Support category: '+data.category+'\nFrom: '+context.user.email+'\n\n'+data.message,decisionNotes:null,reviewedBy:null}});
 const {records:staff}=await zite.platformRoles.findAll({filters:{active:true},limit:500});
 const recipients=[...new Set(staff.filter(r=>!isPendingStaffRow(r)&&['Owner','Co-owner','Admin','Moderator'].includes(r.role??'')).map(r=>r.userId).filter((id):id is string=>Boolean(id)))];
 for(const recipientUserId of recipients)await platformNotifications.create({record:{notificationTitle:'New support request',notificationMessage:'A member submitted a support request in the '+data.category+' category.',recipientUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
 return {submitted:true,ticketId:ticket.id};
});

export const listSupportQueue=signedInFn({
 method:'GET',description:'Lists private support requests for authorized INKREALM staff',
}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);
 const {records}=await zite.moderationAndAudit.findAll({filters:{caseType:'Community Report',caseStatus:'Open',targetType:'Support'},sort:[{field:'createdAt',direction:'asc'}],limit:100});
 return records.map(r=>({id:r.id,details:r.reasonAndEvidence??'',createdAt:r.createdAt??''}));
});

export const closeSupportRequest=signedInFn({
 method:'POST',description:'Closes a support request after staff review',
}).validator(z.object({ticketId:z.string(),notes:z.string().trim().min(3).max(1000)}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);
 const item=await zite.moderationAndAudit.findOne({id:data.ticketId});
 if(!item||item.targetType!=='Support'||item.caseStatus!=='Open')throw new ZiteError('NOT_FOUND','Open support ticket not found');
 await zite.moderationAndAudit.update({id:item.id,record:{caseStatus:'Closed',decisionNotes:data.notes,reviewedBy:context.user.id}});
 return {closed:true};
});


export const listChapterDraftVersions = signedInFn({
  method:'GET',
  description:'Lists preserved manuscript versions for a chapter owned by the author',
}).validator(z.object({chapterId:z.string()}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('chapter_workshop');
  const chapter=await zite.chapters.findOne({id:data.chapterId});
  if(!chapter||chapter.authorId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned chapter found');
  const {records}=await zite.chapterDraftVersions.findAll({
    filters:{chapterId:chapter.id,authorUserId:context.user.id},
    sort:[{field:'snapshotCreatedAt',direction:'desc'}],limit:100,
  });
  return records.map(v=>({id:v.id,label:v.versionLabel??'Saved version',title:v.chapterTitle??'Untitled',
    body:v.chapterBody??'',words:v.wordCount??0,reason:v.snapshotReason??'',createdAt:v.snapshotCreatedAt??''}));
});

export const createChapterDraftVersion = signedInFn({
  method:'POST',
  description:'Creates a named snapshot of an author-owned chapter',
}).validator(z.object({chapterId:z.string(),label:z.string().trim().min(1).max(120)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('chapter_workshop');
  const chapter=await zite.chapters.findOne({id:data.chapterId});
  if(!chapter||chapter.authorId!==context.user.id||chapter.publicationStatus==='Removed')
    throw new ZiteError('FORBIDDEN','Only an active chapter in your workspace can be snapshotted');
  const story=await zite.stories.findOne({id:chapter.storyId??''});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','This chapter is outside your workspace');
  const record=await zite.chapterDraftVersions.create({record:{
    versionLabel:data.label,chapterId:chapter.id,storyId:story.id,authorUserId:context.user.id,
    chapterTitle:chapter.chapterTitle??'Untitled chapter',chapterBody:chapter.chapterBody??'',
    wordCount:chapter.wordCount??0,snapshotReason:'Author-created checkpoint',
    snapshotCreatedAt:new Date().toISOString(),
  }});
  return {created:true,id:record.id};
});

export const restoreChapterDraftVersion = signedInFn({
  method:'POST',
  description:'Restores a preserved version into an author-owned chapter',
}).validator(z.object({versionId:z.string(),confirmation:z.literal(true)}))
.handler(async ({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('chapter_workshop');
  const version=await zite.chapterDraftVersions.findOne({id:data.versionId});
  if(!version||version.authorUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Saved version not found');
  const chapter=await zite.chapters.findOne({id:version.chapterId??''});
  if(!chapter||chapter.authorId!==context.user.id||!['Draft','Approved'].includes(chapter.publicationStatus??''))
    throw new ZiteError('FORBIDDEN','Only draft or approved chapters can be restored. Published chapters must remain unchanged; duplicate one to create a revision.');
  const story=await zite.stories.findOne({id:chapter.storyId??''});
  if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('FORBIDDEN','This chapter is outside your workspace');
  await zite.chapterDraftVersions.create({record:{
    versionLabel:'Before restore · '+new Date().toLocaleString('en-GB'),
    chapterId:chapter.id,storyId:story.id,authorUserId:context.user.id,
    chapterTitle:chapter.chapterTitle??'Untitled chapter',chapterBody:chapter.chapterBody??'',
    wordCount:chapter.wordCount??0,snapshotReason:'Automatic safety snapshot before restore',
    snapshotCreatedAt:new Date().toISOString(),
  }});
  await zite.chapters.update({id:chapter.id,record:{
    chapterTitle:version.chapterTitle??'Untitled chapter',chapterBody:version.chapterBody??'',
    wordCount:version.wordCount??0,
    ...(chapter.publicationStatus==='Approved'?{publicationStatus:'Draft'}:{}),
  }});
  return {restored:true,chapterId:chapter.id};
});


// Private author planning: task and goal records are always scoped to the caller.
export const listMyAuthorTasks = signedInFn({
 method:'GET',description:'Lists tasks belonging to the signed-in author'
}).validator(z.object({storyId:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const filters:any={ownerUserId:context.user.id};
 if(data.storyId&&data.storyId!=='ALL')filters.storyId=data.storyId;
 const {records}=await zite.authorTasks.findAll({filters,sort:[{field:'dueDate',direction:'asc'}],limit:500});
 return records.map(t=>({id:t.id,title:t.taskTitle??'Untitled task',storyId:t.storyId??'GLOBAL',details:t.taskDetails??'',status:t.taskStatus??'To Do',priority:t.priority??'Normal',dueDate:t.dueDate??'',chapterId:t.relatedChapterId??''}));
});

export const createMyAuthorTask = signedInFn({
 method:'POST',description:'Creates a private task in the author workspace'
}).validator(z.object({title:z.string().trim().min(1).max(180),storyId:z.string(),details:z.string().max(4000).default(''),priority:z.enum(['Low','Normal','High','Urgent']),dueDate:z.string().optional(),chapterId:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 if(data.storyId!=='GLOBAL'){const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned work found');}
 if(data.chapterId){const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.authorId!==context.user.id||chapter.storyId!==data.storyId)throw new ZiteError('FORBIDDEN','Related chapter is outside your project');}
 const task=await zite.authorTasks.create({record:{taskTitle:data.title,ownerUserId:context.user.id,storyId:data.storyId,taskDetails:data.details,taskStatus:'To Do',priority:data.priority,dueDate:data.dueDate||null,relatedChapterId:data.chapterId||null}});
 return {created:true,id:task.id};
});

export const updateMyAuthorTask = signedInFn({
 method:'POST',description:'Updates the status or scheduling of an author-owned task'
}).validator(z.object({taskId:z.string(),status:z.enum(['To Do','In Progress','Done','Cancelled']),priority:z.enum(['Low','Normal','High','Urgent']).optional(),dueDate:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const task=await zite.authorTasks.findOne({id:data.taskId});
 if(!task||task.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Task not found in your workspace');
 await zite.authorTasks.update({id:task.id,record:{taskStatus:data.status,...(data.priority?{priority:data.priority}:{}),...(data.dueDate!==undefined?{dueDate:data.dueDate||null}:{})}});
 return {saved:true};
});

export const listMyWritingGoals = signedInFn({
 method:'GET',description:'Lists writing goals owned by the signed-in author'
}).validator(z.object({storyId:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const filters:any={ownerUserId:context.user.id};
 if(data.storyId&&data.storyId!=='ALL')filters.storyId=data.storyId;
 const {records}=await zite.authorWritingGoals.findAll({filters,sort:[{field:'goalStartDate',direction:'desc'}],limit:100});
 return records.map(g=>({id:g.id,name:g.goalName??'Writing goal',storyId:g.storyId??'GLOBAL',period:g.goalPeriod??'Project',target:g.targetWords??0,current:g.currentWords??0,start:g.goalStartDate??'',end:g.goalEndDate??'',status:g.goalStatus??'Active'}));
});

export const createMyWritingGoal = signedInFn({
 method:'POST',description:'Creates a private word-count or manuscript writing goal'
}).validator(z.object({name:z.string().trim().min(1).max(180),storyId:z.string(),period:z.enum(['Daily','Weekly','Monthly','Project']),target:z.number().int().min(1).max(10000000),start:z.string().optional(),end:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 if(data.storyId!=='GLOBAL'){const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned work found');}
 const goal=await zite.authorWritingGoals.create({record:{goalName:data.name,ownerUserId:context.user.id,storyId:data.storyId,goalPeriod:data.period,targetWords:data.target,currentWords:0,goalStartDate:data.start||null,goalEndDate:data.end||null,goalStatus:'Active'}});
 return {created:true,id:goal.id};
});

export const updateMyWritingGoal = signedInFn({
 method:'POST',description:'Updates progress or completion for an author writing goal'
}).validator(z.object({goalId:z.string(),current:z.number().int().min(0).max(10000000),status:z.enum(['Active','Completed','Archived']).optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('writer_studio');
 const goal=await zite.authorWritingGoals.findOne({id:data.goalId});
 if(!goal||goal.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Writing goal not found in your workspace');
 const nextStatus=data.status??(data.current>=(goal.targetWords??0)?'Completed':'Active');
 await zite.authorWritingGoals.update({id:goal.id,record:{currentWords:data.current,goalStatus:nextStatus}});
 return {saved:true};
});

export const scanMyCharacterAppearances = signedInFn({
 method:'GET',description:'Scans an author manuscript for character name mentions without assuming a mention is an appearance'
}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned project found');
 const [{records:chapters},{records:characters},{records:reviewed}]=await Promise.all([
  zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:500}),
  zite.storyKnowledge.findAll({filters:{storyId:story.id,ownerUserId:context.user.id,entryType:'Character'},limit:300}),
  zite.characterAppearances.findAll({filters:{storyId:story.id,ownerUserId:context.user.id},limit:2000}),
 ]);
 const saved=new Map(reviewed.map(r=>[(r.characterEntryId??'')+'|'+(r.chapterId??''),r]));
 const output:any[]=[];
 for(const ch of chapters){
  const manuscript=ch.chapterBody??'';
  if(!manuscript.trim())continue;
  for(const character of characters){
   const primary=(character.entryTitle??'').trim();
   if(!primary)continue;
   const lines=(character.entryContent??'').split('\n');
   const aliasLine=lines.find(line=>/aliases|also known as|other names/i.test(line))??'';
   const aliasText=aliasLine.slice(aliasLine.indexOf(':')+1);
   const names=[primary,...aliasText.split(/[,;|]/).map(s=>s.trim()).filter(Boolean)].filter(n=>n.length>=2);
   let matched='';let count=0;let index=-1;
   for(const name of names){
    const escaped=name.split('').map(ch=>'\\.^$|?*+()[]{}'.includes(ch)?'\\'+ch:ch).join('');
    const re=new RegExp('\\b'+escaped+'\\b','gi');const found=manuscript.match(re);
    if(found&&found.length){count+=found.length;if(index<0)index=manuscript.search(re);if(!matched)matched=name;}
   }
   if(count){
    const savedRow=saved.get(character.id+'|'+ch.id);
    const start=Math.max(0,index-100);
    const excerpt=manuscript.slice(start,Math.min(manuscript.length,index+matched.length+150)).replace(/\s+/g,' ').trim();
    output.push({characterEntryId:character.id,characterName:primary,chapterId:ch.id,chapterTitle:ch.chapterTitle??'Chapter '+(ch.chapterNumber??''),chapterNumber:ch.chapterNumber??0,occurrences:count,excerpt,appearanceType:savedRow?.appearanceType??'Mention only',reviewed:Boolean(savedRow?.authorReviewed),savedId:savedRow?.id??''});
   }
  }
 }
 return output.sort((a,b)=>a.chapterNumber-b.chapterNumber||a.characterName.localeCompare(b.characterName)).slice(0,500);
});

export const saveMyCharacterAppearance = signedInFn({
 method:'POST',description:'Saves an author-reviewed character appearance classification'
}).validator(z.object({storyId:z.string(),characterEntryId:z.string(),chapterId:z.string(),appearanceType:z.enum(['Direct appearance','Mention only','Flashback','Historical reference','Planned appearance']),excerpt:z.string().max(1200)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const [story,character,chapter]=await Promise.all([zite.stories.findOne({id:data.storyId}),zite.storyKnowledge.findOne({id:data.characterEntryId}),zite.chapters.findOne({id:data.chapterId})]);
 if(!story||story.ownerUserId!==context.user.id||!character||character.ownerUserId!==context.user.id||character.storyId!==story.id||character.entryType!=='Character'||!chapter||chapter.authorId!==context.user.id||chapter.storyId!==story.id)
  throw new ZiteError('FORBIDDEN','The character or chapter is outside your private project');
 const key=story.id+':'+chapter.id+':'+character.id;
 await zite.characterAppearances.bulkCreate({records:[{appearanceRecord:key,ownerUserId:context.user.id,storyId:story.id,characterEntryId:character.id,characterName:character.entryTitle??'Character',chapterId:chapter.id,chapterTitle:chapter.chapterTitle??'Chapter',appearanceType:data.appearanceType,contextExcerpt:data.excerpt,authorReviewed:true}],matchOn:['appearanceRecord']});
 return {saved:true,reviewed:true};
});


export const listMyKnowledgeHubPages = signedInFn({
 method:'GET',description:'Lists active private Knowledge Hub pages for the author'
}).validator(z.object({storyId:z.string().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const filters:any={ownerUserId:context.user.id,pageStatus:'Active'};
 if(data.storyId&&data.storyId!=='ALL')filters.storyId=data.storyId;
 const {records}=await zite.knowledgeHubPages.findAll({filters,sort:[{field:'pageTitle',direction:'asc'}],limit:1000});
 return records.map(p=>({id:p.id,title:p.pageTitle??'Untitled page',storyId:p.storyId??'GLOBAL',parentId:p.parentPageId??'',content:p.pageContent??'',category:p.pageCategory??'Page',tags:p.pageTags??'',status:p.pageStatus??'Active'}));
});

export const createMyKnowledgeHubPage = signedInFn({
 method:'POST',description:'Creates a private nested page or folder in the author Knowledge Hub'
}).validator(z.object({storyId:z.string(),parentId:z.string().optional(),title:z.string().trim().min(1).max(180),content:z.string().max(50000).default(''),category:z.enum(['Page','Folder','Research','Template']),tags:z.string().max(500).default('')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 if(data.storyId!=='GLOBAL'){const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned work found');}
 if(data.parentId){const parent=await zite.knowledgeHubPages.findOne({id:data.parentId});if(!parent||parent.ownerUserId!==context.user.id||parent.storyId!==data.storyId||parent.pageStatus==='Archived')throw new ZiteError('FORBIDDEN','Parent page is outside this workspace');}
 const row=await zite.knowledgeHubPages.create({record:{pageTitle:data.title,ownerUserId:context.user.id,storyId:data.storyId,parentPageId:data.parentId||null,pageContent:data.content,pageCategory:data.category,pageTags:data.tags,pageStatus:'Active'}});
 return {created:true,id:row.id};
});

export const updateMyKnowledgeHubPage = signedInFn({
 method:'POST',description:'Edits, moves or archives a private Knowledge Hub page'
}).validator(z.object({pageId:z.string(),title:z.string().trim().min(1).max(180),content:z.string().max(50000),category:z.enum(['Page','Folder','Research','Template']),tags:z.string().max(500),parentId:z.string().optional(),status:z.enum(['Active','Archived'])})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const page=await zite.knowledgeHubPages.findOne({id:data.pageId});
 if(!page||page.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','Page not found in your private workspace');
 if(data.parentId===page.id)throw new ZiteError('BAD_REQUEST','A page cannot be its own parent');
 if(data.parentId){const parent=await zite.knowledgeHubPages.findOne({id:data.parentId});if(!parent||parent.ownerUserId!==context.user.id||parent.storyId!==page.storyId||parent.pageStatus==='Archived')throw new ZiteError('FORBIDDEN','Parent page is outside this workspace');}
 let cursor=data.parentId??'';let depth=0;
 while(cursor&&depth++<100){if(cursor===page.id)throw new ZiteError('CONFLICT','Moving this page would create a folder cycle');const ancestor=await zite.knowledgeHubPages.findOne({id:cursor});cursor=ancestor?.parentPageId??'';}
 if(depth>=100)throw new ZiteError('CONFLICT','Folder hierarchy exceeds the safe nesting limit');
 await zite.knowledgeHubPages.update({id:page.id,record:{pageTitle:data.title,pageContent:data.content,pageCategory:data.category,pageTags:data.tags,parentPageId:data.parentId||null,pageStatus:data.status}});
 return {saved:true};
});



export const createAuthorStoryProject=signedInFn({method:'POST',description:'Creates an author-owned story project in the shared INKREALM writing workspace'}).validator(z.object({title:z.string().trim().min(2).max(160),synopsis:z.string().trim().max(6000).default(''),genres:z.array(z.string()).max(5).default([]),seriesId:z.string().optional(),seriesOrder:z.number().int().min(1).max(10000).optional(),audienceRating:z.string().trim().max(60).default('General Audience').default('General Audience'),contentWarnings:z.array(z.string().max(60)).max(40).default([]),language:z.string().trim().min(2).max(40).default('English'),aiAssisted:z.boolean().default(false),aiDisclosure:z.string().trim().max(2000).default('')})).handler(async({data,context})=>{await requireAccountNotRestricted(context.user.id);await requireAuthorFeature('writer_studio');if(data.aiAssisted&&data.aiDisclosure.trim().length<10)throw new ZiteError('BAD_REQUEST','Provide an AI-assistance disclosure before creating this story');let nextOrder:number|null=null;if(data.seriesId){const series=await zite.authorSeries.findOne({id:data.seriesId});if(!series||series.ownerUserId!==context.user.id||series.seriesStatus==='Archived')throw new ZiteError('FORBIDDEN','Choose a series in your own author workspace');const existing=(await zite.stories.findAll({filters:{ownerUserId:context.user.id,seriesId:data.seriesId},limit:2000})).records;nextOrder=data.seriesOrder??(existing.reduce((max,n)=>Math.max(max,n.seriesOrder??0),0)+1);}const created=await zite.stories.create({record:{storyTitle:data.title,author:publicAccountName(context.user.name,'INKREALM Author'),synopsis:data.synopsis,coverImage:null,genres:data.genres,tags:[],storyStatus:'Draft',publicationType:'Ongoing',rating:0,chapterCount:0,totalChapterOpens:0,ownerUserId:context.user.id,seriesId:data.seriesId??null,seriesOrder:nextOrder,audienceRating:data.audienceRating,contentWarnings:data.contentWarnings,language:data.language,aiAssisted:data.aiAssisted,aiDisclosure:data.aiAssisted?data.aiDisclosure:'',storyId:null,homepageSections:[],homepageRecommendedBy:null,homepageRecommendedAt:null}});return{created:true,id:created.id};});

export const listMySeries = signedInFn({method:'GET',description:'Lists series created by the signed-in author'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('series_management');
 const {records}=await zite.authorSeries.findAll({filters:{ownerUserId:context.user.id},sort:[{field:'createdAt',direction:'desc'}],limit:200});
 const novels=(await zite.stories.findAll({filters:{ownerUserId:context.user.id},limit:2000})).records;
 return records.map(s=>({id:s.id,title:s.seriesTitle??'Untitled Series',synopsis:s.seriesSynopsis??'',status:s.seriesStatus??'Draft',novels:novels.filter(n=>n.seriesId===s.id).length,publishedNovels:novels.filter(n=>n.seriesId===s.id&&n.storyStatus==='Published').length}));
});

export const createMySeries = signedInFn({method:'POST',description:'Creates a private series collection for the signed-in author'}).validator(z.object({title:z.string().trim().min(2).max(160),synopsis:z.string().trim().max(6000).default('')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('series_management');
 const created=await zite.authorSeries.create({record:{seriesTitle:data.title,ownerUserId:context.user.id,seriesSynopsis:data.synopsis,seriesStatus:'Draft'}});
 return {created:true,id:created.id};
});

export const setMyNovelSeries = signedInFn({method:'POST',description:'Assigns an author-owned novel to an author-owned series'}).validator(z.object({storyId:z.string(),seriesId:z.string().nullable(),seriesOrder:z.number().int().min(1).max(10000).optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('series_management');
 const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id||story.storyStatus==='Published')throw new ZiteError('FORBIDDEN','Only your unpublished novel can be organized into a series');
 let order:number|null=null;if(data.seriesId){const series=await zite.authorSeries.findOne({id:data.seriesId});if(!series||series.ownerUserId!==context.user.id||series.seriesStatus==='Archived')throw new ZiteError('FORBIDDEN','Series is outside your author workspace');const existing=(await zite.stories.findAll({filters:{ownerUserId:context.user.id,seriesId:data.seriesId},limit:2000})).records.filter(n=>n.id!==story.id);order=data.seriesOrder??(existing.reduce((max,n)=>Math.max(max,n.seriesOrder??0),0)+1);}
 await zite.stories.update({id:story.id,record:{seriesId:data.seriesId,seriesOrder:order}});return {saved:true};
});

export const publishMySeries = signedInFn({method:'POST',description:'Publishes an author series after at least one book has been published'}).validator(z.object({seriesId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('series_management');
 const series=await zite.authorSeries.findOne({id:data.seriesId});if(!series||series.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned series found');
 const {records}=await zite.stories.findAll({filters:{ownerUserId:context.user.id,seriesId:series.id,storyStatus:'Published'},limit:1000});
 if(!records.length)throw new ZiteError('CONFLICT','Publish at least one approved novel in this series first');
 await zite.authorSeries.update({id:series.id,record:{seriesStatus:'Published'}});return {published:true,books:records.length};
});

export const uploadMyNovelManuscript = signedInFn({
 method:'POST',description:'Attaches a complete uploaded manuscript to the author-owned draft novel before review'
}).validator(z.object({storyId:z.string(),url:safeAsset(),filename:z.string().trim().min(1).max(240)}))
.handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned novel found');
 if(!['Draft','Rejected'].includes(story.storyStatus??''))throw new ZiteError('CONFLICT','Upload is available only before the novel enters review');
 const {records}=await zite.novelManuscriptSubmissions.findAll({filters:{storyId:story.id,ownerUserId:context.user.id},limit:100});
 const eligible=records.filter(r=>['Draft','Uploaded'].includes(r.submissionStatus??''));const existing=eligible[0];
 for(const previous of eligible.slice(1))await zite.novelManuscriptSubmissions.update({id:previous.id,record:{manuscriptFile:[],submissionStatus:'Draft'}});
 if(existing)await zite.novelManuscriptSubmissions.update({id:existing.id,record:{manuscriptFile:[{url:data.url,filename:data.filename}],submissionStatus:'Draft'}});
 else await zite.novelManuscriptSubmissions.create({record:{submissionTitle:story.storyTitle??data.filename,storyId:story.id,ownerUserId:context.user.id,manuscriptFile:[{url:data.url,filename:data.filename}],submissionStatus:'Draft',reviewerNotes:null,reviewedByUserId:null,reviewedAt:null}});
 return {uploaded:true,replaced:Boolean(existing),filename:data.filename};
});

export const removeMyNovelManuscript = signedInFn({method:'POST',description:'Removes the attached manuscript from an author-owned unpublished story project'}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned novel found');
 if(!['Draft','Rejected'].includes(story.storyStatus??''))throw new ZiteError('CONFLICT','A manuscript can only be removed while the story is unpublished and outside review');
 const {records}=await zite.novelManuscriptSubmissions.findAll({filters:{storyId:story.id,ownerUserId:context.user.id},limit:100});
 for(const submission of records.filter(r=>['Draft','Uploaded'].includes(r.submissionStatus??'')&&(r.manuscriptFile?.length??0)>0)){
  await zite.novelManuscriptSubmissions.update({id:submission.id,record:{manuscriptFile:[],submissionStatus:'Draft'}});
 }
 return {removed:true};
});

export const submitMyNovelForReview = signedInFn({
 method:'POST',description:'Submits an author-owned unpublished story project to moderation for publication'
}).validator(z.object({storyId:z.string(),rightsConfirmed:z.literal(true)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('publishing_bridge');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned novel found');
 if(!['Draft','Rejected'].includes(story.storyStatus??''))throw new ZiteError('CONFLICT','Only an unpublished or rejected story project can be submitted again');
 const {records:manuscripts}=await zite.novelManuscriptSubmissions.findAll({filters:{storyId:story.id,ownerUserId:context.user.id},limit:100});
 if(!manuscripts.some(m=>m.manuscriptFile?.length&&['Draft','Uploaded'].includes(m.submissionStatus??'')))throw new ZiteError('BAD_REQUEST','Upload the complete novel manuscript in Writer Studio before submitting it for approval.');
 const {records:openCases}=await zite.moderationAndAudit.findAll({filters:{targetType:'Story',targetId:story.id,caseType:'Story Submission',caseStatus:'Open'},limit:10});
 if(openCases.length)throw new ZiteError('CONFLICT','This novel already has a pending review');
 if(!story.storyTitle?.trim()||!story.synopsis?.trim()||!story.coverImage?.length)throw new ZiteError('BAD_REQUEST','Add a title, synopsis and cover image before submitting this story.');
 const firstOrdered=(await zite.chapters.findAll({filters:{storyId:story.id,authorId:context.user.id},sort:[{field:'chapterNumber',direction:'asc'}],limit:2000})).records.filter(c=>c.publicationStatus!=='Removed').sort((a,b)=>(a.chapterNumber??999999)-(b.chapterNumber??999999));const firstCh=firstOrdered[0];
 if(!firstCh||!firstCh.chapterTitle?.trim()||!firstCh.chapterBody?.trim())throw new ZiteError('BAD_REQUEST','Save the first chapter before submitting. The story and its first chapter are reviewed together.');
 if(!['Draft','Rejected','Submitted'].includes(firstCh.publicationStatus??''))throw new ZiteError('CONFLICT','The first chapter is not in a state that can be submitted with this story.');
 await recordAuthorRightsDeclaration(context.user.id, story.id, story.storyStatus==='Rejected'?'Resubmission':'Novel Submission');
 if(firstCh.publicationStatus!=='Submitted')await zite.chapters.update({id:firstCh.id,record:{publicationStatus:'Submitted'}});
 const chapterCases=(await zite.moderationAndAudit.findAll({filters:{targetType:'Chapter',targetId:firstCh.id,caseType:'Story Submission',caseStatus:'Open'},limit:5})).records;
 if(!chapterCases.length)await zite.moderationAndAudit.create({record:{targetType:'Chapter',targetId:firstCh.id,caseType:'Story Submission',caseStatus:'Open',reasonAndEvidence:'Required first chapter submitted together with its parent story for initial moderation approval.',decisionNotes:null,reviewedBy:null}});
 const issuedStoryId = await ensurePermanentStoryId(story, new Date());
 await zite.stories.update({id:story.id,record:{storyStatus:'Submitted'}});
 for(const manuscript of manuscripts.filter(m=>m.manuscriptFile?.length&&['Draft','Uploaded'].includes(m.submissionStatus??'')))await zite.novelManuscriptSubmissions.update({id:manuscript.id,record:{submissionStatus:'Submitted'}});
 await zite.moderationAndAudit.create({record:{targetType:'Story',targetId:story.id,caseType:'Story Submission',caseStatus:'Open',reasonAndEvidence:'Author submitted an existing unpublished story project and confirmed publication rights. Manuscript file attached in Novel Manuscript Submissions.',decisionNotes:null,reviewedBy:null}});
 return {submitted:true,storyId:issuedStoryId};
});


export const listMyStoryAtlas = signedInFn({
 method:'GET',description:'Lists private character relationships, knowledge, timeline and plot threads for an author project'
}).validator(z.object({storyId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned project found');
 const filters={storyId:story.id,ownerUserId:context.user.id};
 const [rels,knowledge,timeline,threads]=await Promise.all([
 zite.storyCharacterRelationships.findAll({filters,limit:1000}),
 zite.characterKnowledgeRecords.findAll({filters,limit:1000}),
 zite.storyTimelineEvents.findAll({filters,sort:[{field:'chronologyOrder',direction:'asc'}],limit:1000}),
 zite.storyPlotThreads.findAll({filters,sort:[{field:'createdAt',direction:'desc'}],limit:1000})
 ]);
 return {
 relationships:rels.records.map(r=>({id:r.id,sourceId:r.sourceCharacterId??'',source:r.sourceCharacterName??'',targetId:r.targetCharacterId??'',target:r.targetCharacterName??'',type:r.relationshipType??'Other',details:r.relationshipDetails??'',status:r.relationshipStatus??'Current'})),
 knowledge:knowledge.records.map(k=>({id:k.id,characterId:k.characterEntryId??'',character:k.characterName??'',detail:k.knowledgeDetail??'',chapterId:k.sourceChapterId??'',chapter:k.sourceChapterTitle??'',number:k.learnedAtChapter??0,state:k.knowledgeState??'Known',reviewed:Boolean(k.authorReviewed)})),
 timeline:timeline.records.map(t=>({id:t.id,title:t.timelineEventTitle??'Event',chronology:t.chronologyOrder??0,storyOrder:t.storyOrder??0,description:t.eventDescription??'',chapterId:t.linkedChapterId??'',status:t.timelineStatus??'Planned'})),
 threads:threads.records.map(t=>({id:t.id,title:t.plotThreadTitle??'Plot thread',type:t.threadType??'Subplot',status:t.threadStatus??'Open',opening:t.openingChapterId??'',resolution:t.resolutionChapterId??'',notes:t.threadNotes??''}))
 };
});

export const createMyCharacterRelationship = signedInFn({
 method:'POST',description:'Records a relationship between two canon characters in an author project'
}).validator(z.object({storyId:z.string(),sourceId:z.string(),targetId:z.string(),type:z.enum(['Family','Ally','Rival','Romantic','Mentor','Enemy','Other']),details:z.string().max(5000).default(''),status:z.enum(['Current','Former','Secret']).default('Current')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 if(data.sourceId===data.targetId)throw new ZiteError('BAD_REQUEST','Choose two different characters');
 const story=await zite.stories.findOne({id:data.storyId});const [a,b]=await Promise.all([zite.storyKnowledge.findOne({id:data.sourceId}),zite.storyKnowledge.findOne({id:data.targetId})]);
 if(!story||story.ownerUserId!==context.user.id||!a||!b||a.ownerUserId!==context.user.id||b.ownerUserId!==context.user.id||a.storyId!==story.id||b.storyId!==story.id||a.entryType!=='Character'||b.entryType!=='Character')throw new ZiteError('FORBIDDEN','Both characters must belong to your selected Story Bible');
 await zite.storyCharacterRelationships.create({record:{relationshipName:(a.entryTitle??'Character')+' ↔ '+(b.entryTitle??'Character'),ownerUserId:context.user.id,storyId:story.id,sourceCharacterId:a.id,sourceCharacterName:a.entryTitle??'',targetCharacterId:b.id,targetCharacterName:b.entryTitle??'',relationshipType:data.type,relationshipDetails:data.details,relationshipStatus:data.status}});
 return {created:true};
});

export const createMyCharacterKnowledge = signedInFn({
 method:'POST',description:'Records what a character knows and where they learned it'
}).validator(z.object({storyId:z.string(),characterId:z.string(),detail:z.string().trim().min(1).max(10000),chapterId:z.string().optional(),number:z.number().int().min(0).max(100000).default(0),state:z.enum(['Known','Secret','False belief','Unknown'])})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const story=await zite.stories.findOne({id:data.storyId});const character=await zite.storyKnowledge.findOne({id:data.characterId});
 if(!story||story.ownerUserId!==context.user.id||!character||character.ownerUserId!==context.user.id||character.storyId!==story.id||character.entryType!=='Character')throw new ZiteError('FORBIDDEN','Character is outside your selected Story Bible');
 let chapterTitle='';if(data.chapterId){const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.authorId!==context.user.id||chapter.storyId!==story.id)throw new ZiteError('FORBIDDEN','Source chapter is outside this project');chapterTitle=chapter.chapterTitle??'';}
 await zite.characterKnowledgeRecords.create({record:{knowledgeRecord:(character.entryTitle??'Character')+' knowledge',ownerUserId:context.user.id,storyId:story.id,characterEntryId:character.id,characterName:character.entryTitle??'',knowledgeDetail:data.detail,sourceChapterId:data.chapterId||null,sourceChapterTitle:chapterTitle,learnedAtChapter:data.number,knowledgeState:data.state,authorReviewed:true}});
 return {created:true};
});

export const createMyTimelineEvent = signedInFn({
 method:'POST',description:'Adds a private chronological or story-order timeline event'
}).validator(z.object({storyId:z.string(),title:z.string().trim().min(1).max(180),chronology:z.number().int().min(0).max(1000000),storyOrder:z.number().int().min(0).max(1000000),description:z.string().max(10000).default(''),chapterId:z.string().optional(),status:z.enum(['Planned','Drafted','Canon','Retconned'])})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned project found');
 if(data.chapterId){const ch=await zite.chapters.findOne({id:data.chapterId});if(!ch||ch.authorId!==context.user.id||ch.storyId!==story.id)throw new ZiteError('FORBIDDEN','Linked chapter is outside this project');}
 await zite.storyTimelineEvents.create({record:{timelineEventTitle:data.title,ownerUserId:context.user.id,storyId:story.id,chronologyOrder:data.chronology,storyOrder:data.storyOrder,eventDescription:data.description,linkedChapterId:data.chapterId||null,timelineStatus:data.status}});
 return {created:true};
});

export const createMyPlotThread = signedInFn({
 method:'POST',description:'Creates and tracks a private story arc, mystery, clue or payoff'
}).validator(z.object({storyId:z.string(),title:z.string().trim().min(1).max(180),type:z.enum(['Main Arc','Subplot','Mystery','Foreshadowing','Clue','Payoff']),status:z.enum(['Open','Resolved','Abandoned']),openingId:z.string().optional(),resolutionId:z.string().optional(),notes:z.string().max(10000).default('')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('storyvault');
 const story=await zite.stories.findOne({id:data.storyId});if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned project found');
 for(const id of [data.openingId,data.resolutionId].filter(Boolean)){const ch=await zite.chapters.findOne({id:id!});if(!ch||ch.authorId!==context.user.id||ch.storyId!==story.id)throw new ZiteError('FORBIDDEN','Thread chapter link is outside this project');}
 await zite.storyPlotThreads.create({record:{plotThreadTitle:data.title,ownerUserId:context.user.id,storyId:story.id,threadType:data.type,threadStatus:data.status,openingChapterId:data.openingId||null,resolutionChapterId:data.resolutionId||null,threadNotes:data.notes}});
 return {created:true};
});

export const listOwnerStoryPerformance = signedInFn({method:'GET',description:'Lists every story with verified publication, rating and recorded chapter-open metrics for owner/admin review'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const [stories,chapters]=await Promise.all([zite.stories.findAll({sort:[{field:'createdAt',direction:'desc'}],limit:2000}),zite.chapters.findAll({limit:2000})]);
 const chapterRows=chapters.records;return stories.records.map(st=>{const ch=chapterRows.filter(c=>c.storyId===st.id);const chapterOpens=ch.reduce((sum,c)=>sum+(Number(c.chapterOpens)||0),0);return {id:st.id,storyId:st.storyId??'',title:st.storyTitle??'Untitled',author:st.author??'Author',status:st.storyStatus??'Draft',rating:Number(st.rating)||0,storyOpens:Number(st.totalChapterOpens)||0,chapterOpens,opens:Math.max(Number(st.totalChapterOpens)||0,chapterOpens),chapters:ch.filter(c=>c.publicationStatus==='Published').length,createdAt:st.createdAt??''};});
});

export const listPublicAnnouncements = publicFn({method:'GET',description:'Lists published INKREALM announcements addressed to everyone'}).handler(async()=>{
 const {records}=await zite.platformAnnouncements.findAll({filters:{status:'Published',audience:'Everyone'},sort:[{field:'publishedAt',direction:'desc'}],limit:50});const now=Date.now();return records.filter(a=>!a.expiresAt||new Date(a.expiresAt).getTime()>now).map(a=>({id:a.id,title:a.announcementTitle??'INKREALM Announcement',body:a.announcementBody??'',publishedAt:a.publishedAt??''}));
});

export const listMyAnnouncements = signedInFn({method:'GET',description:'Lists INKREALM announcements authorized for the current account role'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const {records}=await zite.platformAnnouncements.findAll({filters:{status:'Published'},sort:[{field:'publishedAt',direction:'desc'}],limit:50});const roleRows=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:30});const roles=roleRows.records.map(r=>r.role??'Reader');const staff=roles.some(r=>['Owner','Co-owner','Admin','Moderator','Editor'].includes(r));const author=roles.includes('Author');const now=Date.now();return records.filter(a=>(a.audience==='Everyone'||a.audience==='Staff'&&staff||a.audience==='Authors'&&author)&&(!a.expiresAt||new Date(a.expiresAt).getTime()>now)).map(a=>({id:a.id,title:a.announcementTitle??'INKREALM Announcement',body:a.announcementBody??'',audience:a.audience??'Everyone',publishedAt:a.publishedAt??''}));
});

export const createPlatformAnnouncement = signedInFn({method:'POST',description:'Creates a real INKREALM announcement visible to its selected audience'}).validator(z.object({title:z.string().trim().min(3).max(180),body:z.string().trim().min(5).max(10000),audience:z.enum(['Everyone','Authors','Staff']),publishNow:z.boolean().default(true),expiresAt:z.string().datetime().optional()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);const record=await zite.platformAnnouncements.create({record:{announcementTitle:data.title,announcementBody:data.body,audience:data.audience,status:data.publishNow?'Published':'Draft',publishedAt:data.publishNow?new Date().toISOString():null,expiresAt:data.expiresAt??null,createdByUserId:context.user.id}});
 let notified=0,emailSent=0;const warnings:string[]=[];if(data.publishNow){const [users,roles,stories]=await Promise.all([listAuthUsers(),findAllRows<any>(zite.platformRoles,{filters:{active:true}}),findAllRows<any>(zite.stories,{})]);const staffIds=new Set(roles.filter(r=>['Owner','Co-owner','Admin','Moderator','Editor'].includes(r.role??'')).map(r=>r.userId??''));const authorIds=new Set([...roles.filter(r=>r.role==='Author').map(r=>r.userId??''),...stories.map(r=>r.ownerUserId??'')]);const recipients=users.filter(u=>data.audience==='Everyone'||data.audience==='Staff'&&staffIds.has(u.id)||data.audience==='Authors'&&authorIds.has(u.id));for(let i=0;i<recipients.length;i+=500){const chunk=recipients.slice(i,i+500);try{await zite.platformNotifications.bulkCreate({records:chunk.map(recipient=>({notificationTitle:data.title,notificationMessage:data.body,recipientUserId:recipient.id,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}))});notified+=chunk.length;}catch(e){for(const recipient of chunk){try{await zite.platformNotifications.create({record:{notificationTitle:data.title,notificationMessage:data.body,recipientUserId:recipient.id,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});notified++;}catch{warnings.push('In-app notification failed for '+recipient.id);}}}}for(let i=0;i<recipients.length;i+=100){const chunk=recipients.slice(i,i+100).filter(r=>r.email);if(!chunk.length)continue;try{const results=await Email.sendBatch(chunk.map(recipient=>({to:recipient.email,subject:data.title,lang:'en',html:'<h1>'+escapeInviteHtml(data.title)+'</h1><p>'+escapeInviteHtml(data.body).replace(/\n/g,'<br/>')+'</p><p>INKREALM platform announcement</p>'})));for(let j=0;j<chunk.length;j++){const sent=results?.[j];if(sent?.success)emailSent++;else warnings.push('Email delivery not confirmed for '+chunk[j].email);}}catch{
     // Batch delivery failed (e.g. an SDK without sendBatch support) — fall
     // back to per-recipient sends for this chunk so the announcement still
     // reaches the audience instead of being dropped with only a warning.
     for(const recipient of chunk){try{const sent=await Email.send({to:recipient.email,subject:data.title,lang:'en',html:'<h1>'+escapeInviteHtml(data.title)+'</h1><p>'+escapeInviteHtml(data.body).replace(/\n/g,'<br/>')+'</p><p>INKREALM platform announcement</p>'});if(sent.success)emailSent++;else warnings.push('Email delivery not confirmed for '+recipient.email);}catch{warnings.push('Email delivery failed for '+recipient.email);}}
    }}}
 await zite.moderationAndAudit.create({record:{targetType:'Platform Announcement',targetId:record.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Staff created platform announcement.',decisionNotes:data.title+'; audience '+data.audience+'; in-app notifications '+notified+'; email sent '+emailSent,reviewedBy:context.user.id}});return {created:true,id:record.id,notified,emailSent,warnings};
});

export const getOwnerDashboardOverview = signedInFn({method:'GET',description:'Returns verified live database totals for the owner dashboard'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const [users,stats]=await Promise.all([
  listAuthUsers().then(records=>({records,total:records.length})),
  zite.sql({query:`
   WITH chapter_totals AS (
    SELECT "storyId", COALESCE(SUM("chapterOpens"),0) AS chapter_opens
    FROM "Chapters"
    GROUP BY "storyId"
   )
   SELECT
    (SELECT COUNT(*) FROM "Stories" WHERE "storyStatus"='Published') AS "publishedStories",
    (SELECT COUNT(*) FROM "Chapters" WHERE "publicationStatus"='Published') AS "publishedChapters",
    (SELECT COUNT(*) FROM "Stories" WHERE "storyStatus" IN ('Submitted','Under Review')) AS "pendingStories",
    (SELECT COUNT(*) FROM "Chapters" WHERE "publicationStatus" IN ('Submitted','Under Review')) AS "pendingChapters",
    (SELECT COUNT(*) FROM "ReaderProfiles") AS "activeAccounts",
    (SELECT COUNT(*) FROM "ReadingProgress") AS "readingSessions",
    (SELECT COUNT(*) FROM "ModerationAndAudit") AS "auditEvents",
    (SELECT COUNT(*) FROM "ModerationAndAudit" WHERE "caseStatus"='Open' AND (LOWER("caseType") LIKE '%report%' OR LOWER("caseType") LIKE '%abuse%')) AS "reportedItems",
    (SELECT COUNT(DISTINCT "userId") FROM "PlatformRoles" WHERE "active"=true AND "role" IN ('Author','Verified Author')) AS authors,
    (SELECT COALESCE(SUM(GREATEST(COALESCE(s."totalChapterOpens",0),COALESCE(c.chapter_opens,0))),0)
     FROM "Stories" s LEFT JOIN chapter_totals c ON c."storyId"=s.id::text) AS "totalTrackedOpens"
  `}),
 ]);
 const totals=stats.rows[0]??{};
 return {
  registeredAccounts:Number(users.total??users.records.length),
  activeAccounts:Number(totals.activeAccounts??0),
  authors:Number(totals.authors??0),
  publishedStories:Number(totals.publishedStories??0),
  publishedChapters:Number(totals.publishedChapters??0),
  pendingStories:Number(totals.pendingStories??0),
  pendingChapters:Number(totals.pendingChapters??0),
  reportedItems:Number(totals.reportedItems??0),
  totalTrackedOpens:Number(totals.totalTrackedOpens??0),
  readingSessions:Number(totals.readingSessions??0),
  auditEvents:Number(totals.auditEvents??0),
  pendingAppeals:Number(((await zite.accountAppeals.findAll({filters:{status:{in:['Submitted','Under Review','Awaiting Information']}},limit:500}).catch(()=>({records:[] as any[]}))).records).length),
  scheduledChapters:Number(((await zite.chapters.findAll({filters:{publicationStatus:'Scheduled'},limit:500}).catch(()=>({records:[] as any[]}))).records).length),
  hasMore:false,
  trackingSourceAvailable:false,
 };
});

export const listAuthorFeatureFlags = signedInFn({method:'GET',description:'Lists author feature switches for platform administrators'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const {records}=await zite.authorFeatureFlags.findAll({sort:[{field:'featureKey',direction:'asc'}],limit:200});
 return records.map(f=>({id:f.id,key:f.featureKey??'',enabled:f.enabled??false,label:f.featureLabel??f.featureKey??'Feature',notes:f.adminNotes??''}));
});

export const updateAuthorFeatureFlag = signedInFn({method:'POST',description:'Updates a global author feature switch with an administrator audit record'}).validator(z.object({featureKey:z.string().trim().min(1).max(100),enabled:z.boolean(),notes:z.string().max(1000).default('')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const existing=await zite.authorFeatureFlags.findOne({filters:{featureKey:data.featureKey}});
 if(!existing)throw new ZiteError('NOT_FOUND','Feature key not found');
 await zite.authorFeatureFlags.update({id:existing.id,record:{enabled:data.enabled,adminNotes:data.notes||existing.adminNotes||''}});
 await zite.moderationAndAudit.create({record:{targetType:'Author Feature Flag',targetId:existing.id,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Administrator changed feature availability: '+data.featureKey,decisionNotes:'Enabled='+data.enabled+'; '+data.notes,reviewedBy:context.user.id}});
 return {saved:true};
});

export const getHeroBanner = publicFn({method:'GET',description:'Returns the public INKREALM hero artwork configured by platform administrators'}).handler(async()=>{
 const banner=await zite.platformBranding.findOne({filters:{brandKey:'hero_banner'}});
 return {url:banner?.assetUrl??'',alt:banner?.altText??'INKREALM fantasy-literary banner'};
});

export const updateHeroBanner = signedInFn({method:'POST',description:'Sets the public INKREALM hero banner after administrator upload'}).validator(z.object({url:safeAsset(),alt:z.string().trim().min(3).max(240)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const current=await zite.platformBranding.findOne({filters:{brandKey:'hero_banner'}});
 if(current)await zite.platformBranding.update({id:current.id,record:{assetUrl:data.url,altText:data.alt,updatedBy:context.user.id}});
 else await zite.platformBranding.create({record:{brandKey:'hero_banner',assetUrl:data.url,altText:data.alt,updatedBy:context.user.id}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Branding',targetId:current?.id??'hero_banner',caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Administrator updated the public INKREALM hero banner.',decisionNotes:data.alt,reviewedBy:context.user.id}});
 return {saved:true};
});

export const generateAuthorWritingAssist = signedInFn({method:'POST',description:'Generates private writing assistance from the connected OpenAI account for the signed-in author'}).validator(z.object({storyId:z.string(),mode:z.enum(['brainstorm','outline','draft_scene','revise','continuity']),chapterTitle:z.string().trim().max(180).default(''),instruction:z.string().trim().min(3).max(4000),draftContext:z.string().max(12000).default('')})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requireAuthorFeature('ai_writing_assist');
 const story=await zite.stories.findOne({id:data.storyId});
 if(!story||story.ownerUserId!==context.user.id)throw new ZiteError('NOT_FOUND','No author-owned manuscript was found');
 const {accessToken}=await integrations.get('openai' as any);
 const client=new OpenAI({apiKey:accessToken});
 const modeGuide={brainstorm:'Offer 8 fresh, specific story possibilities. Avoid generic tropes; explain the dramatic promise of each.',outline:'Build a coherent scene/chapter outline with beats, conflict, turning point, and a strong ending hook.',draft_scene:'Write an original prose scene of about 600–900 words. Maintain the author’s POV, tense, character voice and established canon.',revise:'Give a brief diagnosis, then provide a revised passage that preserves the author’s intent, voice, POV and facts.',continuity:'Check the supplied passage against its own facts. List continuity risks and questions; do not invent canon.'};
 const system='You are INKREALM Author Studio, a private writing partner. Manuscripts and notes are confidential. Do not claim to publish, save, or modify records. Respect author ownership and originality. '+modeGuide[data.mode];
 const userPrompt='Novel: '+(story.storyTitle??'Untitled')+'\nSynopsis/canon context: '+(story.synopsis??'')+'\nChapter: '+data.chapterTitle+'\nAuthor instruction: '+data.instruction+'\nDraft/context (private; use only for this request):\n'+data.draftContext;
 try{const response=await client.chat.completions.create({model:'gpt-4.1-mini',temperature:data.mode==='continuity'?0.2:0.8,max_tokens:data.mode==='draft_scene'?1800:1400,messages:[{role:'system',content:system},{role:'user',content:userPrompt}]});
 const text=response.choices[0]?.message?.content;
 if(!text)throw new Error('The writing service returned an empty result');
 return {text,model:response.model};
 }catch(error){console.error('Author writing assist failed',error);throw new ZiteError('INTERNAL_ERROR','The writing assistant could not complete this request. Check that INKREALM has an OpenAI connection and try again.');}
});

// Reader engagement additions from the INKREALM feature blueprint.
export const toggleChapterBookmark = signedInFn({method:'POST',description:'Adds or removes a private bookmark for a published chapter'}).validator(z.object({chapterId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const chapter=await zite.chapters.findOne({id:data.chapterId});
 if(!chapter||chapter.publicationStatus!=='Published')throw new ZiteError('NOT_FOUND','Only published chapters can be bookmarked');
 const story=await zite.stories.findOne({id:chapter.storyId??''});
 if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','Published story not found');
 const existing=await zite.libraryAndFollows.findOne({filters:{readerId:context.user.id,targetType:'Chapter',targetId:chapter.id,listCategory:'Bookmarks'}});
 if(existing){await zite.libraryAndFollows.delete({id:existing.id});return {bookmarked:false};}
 await zite.libraryAndFollows.bulkCreate({records:[{readerId:context.user.id,targetType:'Chapter',targetId:chapter.id,listCategory:'Bookmarks'}],matchOn:['readerId','targetType','targetId','listCategory']});
 return {bookmarked:true};
});

export const listMyChapterBookmarks = signedInFn({method:'GET',description:'Lists the signed-in reader’s saved published chapter bookmarks'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const {records:saved}=await zite.libraryAndFollows.findAll({filters:{readerId:context.user.id,targetType:'Chapter',listCategory:'Bookmarks'},sort:[{field:'createdAt',direction:'desc'}],limit:500});
 if(!saved.length)return [];
 const chapterIds=new Set(saved.map(r=>r.targetId).filter((id):id is string=>Boolean(id)));
 const [{records:chapters},{records:stories}]=await Promise.all([zite.chapters.findAll({filters:{publicationStatus:'Published'},limit:2000}),zite.stories.findAll({filters:{storyStatus:'Published'},limit:2000})]);
 const chapterMap=new Map(chapters.filter(c=>chapterIds.has(c.id)).map(c=>[c.id,c]));
 const storyMap=new Map(stories.map(s=>[s.id,s]));
 return saved.flatMap(row=>{const chapter=chapterMap.get(row.targetId??'');const story=chapter?storyMap.get(chapter.storyId??''):undefined;if(!chapter||!story)return [];return [{bookmarkId:row.id,chapterId:chapter.id,chapterTitle:chapter.chapterTitle??'Chapter',chapterNumber:chapter.chapterNumber??0,storyId:story.id,storyTitle:story.storyTitle??'Untitled',author:story.author??'INKREALM Author',savedAt:row.createdAt??''}];});
});

export const listChapterDiscussion = publicFn({method:'GET',description:'Lists visible reader comments for a published chapter'}).validator(z.object({chapterId:z.string()})).handler(async({data})=>{
 const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.publicationStatus!=='Published')return [];
 const story=await zite.stories.findOne({id:chapter.storyId??''});if(!story||story.storyStatus!=='Published')return [];
 const {records}=await zite.reviewsAndComments.findAll({filters:{targetStoryOrChapterId:chapter.id,moderationStatus:'Visible'},sort:[{field:'createdAt',direction:'asc'}],limit:150});
 const comments=records.filter(r=>!r.parentCommentId&&!r.rating);const ids=[...new Set(comments.map(r=>r.authorUserId).filter((id):id is string=>Boolean(id)))];const users=ids.length?await zite.auth.findAllUsers({filters:{id:{in:ids}},limit:200}):{records:[]};const names=new Map<string,string>(users.records.map(u=>[u.id,String(u.name||[u.firstName,u.lastName].filter(Boolean).join(' ')||'INKREALM Reader')] as [string,string]));
 return comments.map(r=>({id:r.id,content:r.content??'',authorId:r.authorUserId??'',authorName:names.get(r.authorUserId??'')??'INKREALM Reader',createdAt:r.createdAt??''}));
});

export const postChapterComment = signedInFn({method:'POST',description:'Posts a reader comment on a published chapter'}).validator(z.object({chapterId:z.string(),content:z.string().trim().min(2).max(2500)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.publicationStatus!=='Published')throw new ZiteError('NOT_FOUND','Published chapter not found');
 const story=await zite.stories.findOne({id:chapter.storyId??''});if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','Published story not found');
 if(story.ownerUserId&&await hasBlockBetween(context.user.id,story.ownerUserId))throw new ZiteError('FORBIDDEN','Comments are unavailable between these accounts because a block is active');
 const created=await zite.reviewsAndComments.create({record:{targetStoryOrChapterId:chapter.id,authorUserId:context.user.id,content:data.content,parentCommentId:null,rating:null,moderationStatus:'Visible'}});
 return {posted:true,id:created.id};
});


export const getChapterPoll=publicFn({method:'GET',description:'Loads poll options and permitted aggregate results for a published chapter'}).validator(z.object({chapterId:z.string()})).handler(async({data,context})=>{
 const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.publicationStatus!=='Published')return null;const story=await zite.stories.findOne({id:chapter.storyId??''});if(!story||story.storyStatus!=='Published'||!chapter.pollQuestion)return null;
 const options=(chapter.pollOptions??'').split('\n').map((x:string)=>x.trim()).filter(Boolean).slice(0,10);if(!options.length)return null;
 const {records}=await chapterPollVotesTable.findAll({filters:{chapterId:chapter.id},limit:2000});const counts=options.map((option:string)=>({option,count:records.filter((r:any)=>{try{return (JSON.parse(r.selectedOptions??'[]') as string[]).includes(option)}catch{return false}}).length}));
 const previous=context.user?await chapterPollVotesTable.findAll({filters:{chapterId:chapter.id,voterUserId:context.user.id},limit:1}):{records:[]};return {question:chapter.pollQuestion,options,position:chapter.pollPosition??'Below chapter',maxAnswers:Math.max(1,Math.min(options.length,chapter.pollMaximumAnswers??1)),closed:Boolean(chapter.pollClosed),publicResults:Boolean(chapter.pollResultsPublic),resultsVisible:Boolean(chapter.pollResultsPublic)||context.user?.id===chapter.authorId,totalVotes:records.length,hasVoted:previous.records.length>0,results:(chapter.pollResultsPublic||context.user?.id===chapter.authorId)?counts:[]};
});
export const voteChapterPoll=signedInFn({method:'POST',description:'Records one reader vote in a published chapter poll'}).validator(z.object({chapterId:z.string(),options:z.array(z.string()).min(1).max(10)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);const chapter=await zite.chapters.findOne({id:data.chapterId});if(!chapter||chapter.publicationStatus!=='Published'||!chapter.pollQuestion)throw new ZiteError('NOT_FOUND','This chapter poll is unavailable.');const story=await zite.stories.findOne({id:chapter.storyId??''});if(!story||story.storyStatus!=='Published')throw new ZiteError('NOT_FOUND','Published story not found.');if(chapter.authorId===context.user.id)throw new ZiteError('FORBIDDEN','Authors cannot vote in their own chapter poll.');if(chapter.pollClosed)throw new ZiteError('CONFLICT','This poll is closed.');const allowed=(chapter.pollOptions??'').split('\n').map((x:string)=>x.trim()).filter(Boolean);const unique=[...new Set(data.options)];if(unique.some(x=>!allowed.includes(x)))throw new ZiteError('BAD_REQUEST','Choose only the poll answers shown.');if(unique.length>Math.max(1,Math.min(allowed.length,chapter.pollMaximumAnswers??1)))throw new ZiteError('BAD_REQUEST','You selected more answers than this poll allows.');const existing=await chapterPollVotesTable.findAll({filters:{chapterId:chapter.id,voterUserId:context.user.id},limit:1});if(existing.records.length)throw new ZiteError('CONFLICT','You have already voted in this poll.');await chapterPollVotesTable.create({record:{voteReference:'POLL-'+crypto.randomUUID().slice(0,8).toUpperCase(),chapterId:chapter.id,voterUserId:context.user.id,selectedOptions:JSON.stringify(unique),votedAt:new Date().toISOString()}});return {voted:true};
});

export const toggleAuthorFollow = signedInFn({method:'POST',description:'Follows or unfollows a public INKREALM author'}).validator(z.object({authorUserId:z.string()})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 if(data.authorUserId===context.user.id)throw new ZiteError('BAD_REQUEST','You cannot follow your own author profile');
 if(await hasBlockBetween(context.user.id,data.authorUserId))throw new ZiteError('FORBIDDEN','Following is unavailable between these accounts because a block is active');
 const {records:publicWorks}=await zite.stories.findAll({filters:{ownerUserId:data.authorUserId,storyStatus:'Published'},limit:2000});
 if(!publicWorks.length)throw new ZiteError('NOT_FOUND','This author has no public published stories yet');
 const existing=await zite.libraryAndFollows.findOne({filters:{readerId:context.user.id,targetType:'Author',targetId:data.authorUserId,listCategory:'Following'}});
 if(existing){await zite.libraryAndFollows.delete({id:existing.id});return {following:false};}
 await zite.libraryAndFollows.bulkCreate({records:[{readerId:context.user.id,targetType:'Author',targetId:data.authorUserId,listCategory:'Following'}],matchOn:['readerId','targetType','targetId','listCategory']});
 return {following:true};
});

export const listMyFollowedAuthors = signedInFn({method:'GET',description:'Lists followed authors and their published INKREALM novels'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const {records:follows}=await zite.libraryAndFollows.findAll({filters:{readerId:context.user.id,targetType:'Author',listCategory:'Following'},sort:[{field:'createdAt',direction:'desc'}],limit:500});
 if(!follows.length)return [];
 const ids=new Set(follows.map(f=>f.targetId).filter((id):id is string=>Boolean(id)));
 const stories=await findAllRows<any>(zite.stories,{filters:{storyStatus:'Published'}});
 return [...ids].flatMap(id=>{const works=stories.filter(s=>s.ownerUserId===id);if(!works.length)return [];return [{authorId:id!,name:works[0].author??'INKREALM Author',storyCount:works.length,stories:works.map(s=>({id:s.id,title:s.storyTitle??'Untitled',cover:s.coverImage?.[0]?.url??null}))}];});
});


export const listStaffHierarchy = signedInFn({method:'GET',description:'Returns the live INKREALM staff family tree in authority order for staff portals'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator','Editor']);
 const [users,roles,profiles]=await Promise.all([listAuthUsers().then(records=>({records})),findAllRows<any>(zite.platformRoles,{filters:{active:true}}).then(records=>({records})),findAllRows<any>(zite.readerProfiles,{}).then(records=>({records}))]);
 const names=new Map(profiles.records.map(p=>[(p.accountEmail??'').toLowerCase(),p.displayName??'']));
 const level=(role:string)=>({Owner:0,'Co-owner':1,Admin:2,Moderator:3,Editor:4}[role]??9);
 return roles.records.filter(r=>!isPendingStaffRow(r)&&['Owner','Co-owner','Admin','Moderator','Editor'].includes(r.role??'')).map(r=>{const u=users.records.find(x=>x.id===r.userId);const email=u?.email??'';const raw=String(u?.name??'').trim();return {userId:r.userId??'',name:names.get(email.toLowerCase())||[u?.firstName,u?.lastName].filter(Boolean).join(' ').trim()||(raw&&raw!==u?.id&&!/^\d+$/.test(raw)?raw:'Staff member'),email,role:r.role??'Staff'};}).sort((a,b)=>level(a.role)-level(b.role)||a.name.localeCompare(b.name));
});

export const getStaffDashboardOverview=signedInFn({method:'GET',description:'Returns permission-safe live platform overview metrics for authorized staff portals'}).handler(async({context})=>{await requireAccountNotRestricted(context.user.id);await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator','Editor']);const [stories,chapters,queue]=await Promise.all([zite.stories.findAll({limit:2000}),zite.chapters.findAll({limit:2000}),zite.moderationAndAudit.findAll({filters:{caseStatus:'Open'},limit:2000})]);const publishedStories=stories.records.filter(s=>s.storyStatus==='Published');const publishedChapters=chapters.records.filter(c=>c.publicationStatus==='Published');return{publishedStories:publishedStories.length,publishedChapters:publishedChapters.length,pendingReviews:queue.records.filter(q=>['Story Submission','Chapter Submission'].includes(q.caseType??'')).length,totalChapterOpens:publishedChapters.reduce((n,c)=>n+(Number(c.chapterOpens)||0),0),scheduledChapters:chapters.records.filter(c=>c.publicationStatus==='Scheduled').length,updatedAt:new Date().toISOString()};});

export const listStaffEnforcementTargets = signedInFn({method:'GET',description:'Lists lower-authority accounts and their active restriction timers for the current staff role'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const actor=await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin','Moderator']);
 const [users,roles,restrictions,profiles]=await Promise.all([listAuthUsers().then(records=>({records})),findAllRows<any>(zite.platformRoles,{filters:{active:true}}).then(records=>({records})),findAllRows<any>(zite.accountEnforcement,{filters:{status:'Active'}}).then(records=>({records})),findAllRows<any>(zite.readerProfiles,{}).then(records=>({records}))]);
 const names=new Map(profiles.records.map(p=>[(p.accountEmail??'').toLowerCase(),p.displayName??'']));
 const roleMap=new Map<string,string[]>();for(const r of roles.records){const list=roleMap.get(r.userId??'')??[];list.push(r.role??'Reader');roleMap.set(r.userId??'',list);}
 const rank=(rs:string[])=>rs.includes('Owner')?0:rs.includes('Co-owner')?1:rs.includes('Admin')?2:rs.includes('Moderator')?3:rs.includes('Editor')?4:rs.includes('Author')?5:6;
 const now=Date.now();
 return users.records.map(u=>{const rs=roleMap.get(u.id)??['Reader'];const highest=Math.min(...rs.map(x=>rank([x])));const allowed=(actor==='Owner'||actor==='Co-owner'?highest>0:actor==='Admin'?highest>2:highest>3)&&!rs.includes('Owner')&&!rs.includes('Co-owner');const active=restrictions.records.filter(x=>x.targetUserId===u.id&&['Suspension','Temporary Ban','Permanent Ban'].includes(x.enforcementType??'')&&(x.enforcementType==='Permanent Ban'||!x.expiresAt||new Date(x.expiresAt).getTime()>now)).sort((a,b)=>new Date(b.startedAt??0).getTime()-new Date(a.startedAt??0).getTime())[0];const raw=String(u.name??'').trim();return {id:u.id,name:names.get((u.email??'').toLowerCase())||[u.firstName,u.lastName].filter(Boolean).join(' ').trim()||(raw&&raw!==u.id&&!/^\d+$/.test(raw)?raw:'Account'),email:u.email??'',roles:rs,canAct:allowed&&u.id!==context.user.id,restriction:active?{type:active.enforcementType??'',expiresAt:active.expiresAt??'',status:active.status??''}:null};}).filter(u=>u.canAct).sort((a,b)=>Math.min(...a.roles.map(x=>rank([x])))-Math.min(...b.roles.map(x=>rank([x])))||a.name.localeCompare(b.name));
});

export const getEnforcementDashboardStats = signedInFn({method:'GET',description:'Calculates enforcement and appeal dashboard totals from live database records'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const result=await zite.sql({query:`SELECT
 COUNT(*) FILTER (WHERE "enforcementType" = 'Warning' AND "status" = 'Active') AS "activeWarnings",
 COUNT(*) FILTER (WHERE "enforcementType" = 'Suspension' AND "status" = 'Active' AND ("expiresAt" IS NULL OR "expiresAt" > NOW())) AS "activeSuspensions",
 COUNT(*) FILTER (WHERE "enforcementType" = 'Temporary Ban' AND "status" = 'Active' AND ("expiresAt" IS NULL OR "expiresAt" > NOW())) AS "activeTemporaryBans",
 COUNT(*) FILTER (WHERE "enforcementType" = 'Permanent Ban' AND "status" = 'Active') AS "permanentBans",
 COUNT(*) FILTER (WHERE "status" = 'Expired') AS "expiredRestrictions"
 FROM "AccountEnforcement"`});
 const appealResult=await zite.sql({query:`SELECT
 COUNT(*) FILTER (WHERE "status" IN ('Submitted','Under Review','Awaiting Information')) AS "pendingAppeals",
 COUNT(*) FILTER (WHERE "status" = 'Approved') AS "approvedAppeals",
 COUNT(*) FILTER (WHERE "status" = 'Rejected') AS "rejectedAppeals"
 FROM "AccountAppeals"`});
 const n=(v:unknown)=>Number(v??0);
 return {activeWarnings:n(result.rows[0]?.activeWarnings),activeSuspensions:n(result.rows[0]?.activeSuspensions),activeTemporaryBans:n(result.rows[0]?.activeTemporaryBans),permanentBans:n(result.rows[0]?.permanentBans),expiredRestrictions:n(result.rows[0]?.expiredRestrictions),pendingAppeals:n(appealResult.rows[0]?.pendingAppeals),approvedAppeals:n(appealResult.rows[0]?.approvedAppeals),rejectedAppeals:n(appealResult.rows[0]?.rejectedAppeals)};
});

export const listOwnerEnforcementHistory = signedInFn({method:'GET',description:'Lists real enforcement records for authorized platform staff'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner','Admin']);
 const {records}=await zite.accountEnforcement.findAll({sort:[{field:'startedAt',direction:'desc'}],limit:2000});
 return records.map(r=>({id:r.id,reference:r.enforcementCase??r.id,userId:r.targetUserId??'',type:r.enforcementType??'',category:r.violationCategory??'',reason:r.reason??'',issuer:r.issuedByUserId??'',startedAt:r.startedAt??'',expiresAt:r.expiresAt??'',status:r.status??'Active',appealStatus:r.appealStatus??'None',durationDays:r.durationDays??null}));
});

export const listOwnerAuditLog = signedInFn({method:'GET',description:'Lists the protected administrative audit history for the Platform Owner'}).handler(async({context})=>{
 await requireAccountNotRestricted(context.user.id);
 const role=await requirePlatformRole(context.user.id,['Owner','Co-owner']); if(!['Owner','Co-owner'].includes(role))throw new ZiteError('FORBIDDEN','Only the Platform Owner or Co-owner may review the complete administrative audit log');
 const {records}=await zite.moderationAndAudit.findAll({sort:[{field:'createdAt',direction:'desc'}],limit:2000});
 return records.map(r=>({id:r.id,targetType:r.targetType??'',targetId:r.targetId??'',caseType:r.caseType??'',status:r.caseStatus??'',reason:r.reasonAndEvidence??'',decision:r.decisionNotes??'',actor:r.reviewedBy??'',timestamp:r.createdAt??''}));
});

export const listMyEnforcementHistory = signedInFn({
 method:'GET',
 description:'Lists enforcement notices and appeal outcomes belonging only to the signed-in account',
}).handler(async({context})=>{
 const {records}=await zite.accountEnforcement.findAll({filters:{targetUserId:context.user.id},sort:[{field:'startedAt',direction:'desc'}],limit:200});
 return records.map(r=>({id:r.id,reference:r.enforcementCase??r.id,type:r.enforcementType??'Notice',category:r.violationCategory??'',reason:r.reason??'',status:r.status??'Active',issuedAt:r.startedAt??'',expiresAt:r.expiresAt??'',appealStatus:r.appealStatus??'None',durationDays:r.durationDays??null}));
});

export const transferPlatformOwnership = signedInFn({
 method:'POST',
 description:'Transfers the protected Owner role after secret confirmation and explicit ownership confirmation',
}).validator(z.object({
 targetUserId:z.string().trim().min(1),
 confirmationPhrase:z.literal('TRANSFER INKREALM OWNERSHIP'),
 confirmationSecret:z.string().min(12).max(256),
}))
.handler(async({data,context})=>{
 const actorRoles=await zite.platformRoles.findAll({filters:{userId:context.user.id,active:true},limit:30});
 if(!actorRoles.records.some(r=>r.role==='Owner'))throw new ZiteError('FORBIDDEN','Only the current Platform Owner can transfer ownership');
 if(data.targetUserId===context.user.id)throw new ZiteError('BAD_REQUEST','Choose a different account for ownership transfer');
 const expected=process.env.ZITE_INKREALM_OWNER_TRANSFER_SECRET;
 if(!expected)throw new ZiteError('CONFLICT','Ownership transfer is locked until the Owner configures ZITE_INKREALM_OWNER_TRANSFER_SECRET in workspace Secrets');
 let mismatch=expected.length^data.confirmationSecret.length;
 for(let i=0;i<Math.max(expected.length,data.confirmationSecret.length);i++)mismatch|=(expected.charCodeAt(i)||0)^(data.confirmationSecret.charCodeAt(i)||0);
 if(mismatch!==0)throw new ZiteError('FORBIDDEN','Ownership transfer confirmation failed');
 const targetAccount=await findAuthUser(data.targetUserId);
 if(!targetAccount)throw new ZiteError('NOT_FOUND','The target must be an existing INKREALM account');
 const targetRoles=await zite.platformRoles.findAll({filters:{userId:data.targetUserId,active:true},limit:30});
 if(targetRoles.records.some(r=>r.role==='Owner'))throw new ZiteError('CONFLICT','The target account is already an active Owner');
 const now=new Date().toISOString();
 await zite.platformRoles.create({record:{userId:data.targetUserId,role:'Owner',scope:'Platform',active:true,grantedByUserId:context.user.id,grantNotes:'Explicit ownership transfer confirmed by the outgoing Owner.'}});
 for(const row of targetRoles.records)await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Prior staff role retired as this account received Platform Owner ownership at '+now}});
 for(const row of actorRoles.records.filter(r=>r.role==='Owner'))await zite.platformRoles.update({id:row.id,record:{active:false,grantNotes:'Ownership transferred to '+data.targetUserId+' at '+now}});
 await zite.moderationAndAudit.create({record:{targetType:'Platform Ownership',targetId:data.targetUserId,caseType:'Security',caseStatus:'Actioned',reasonAndEvidence:'Protected platform ownership transferred by the existing Owner.',decisionNotes:'Outgoing Owner '+context.user.id+'; incoming Owner '+data.targetUserId+'; confirmed '+now,reviewedBy:context.user.id}});
 await platformNotifications.create({record:{notificationTitle:'INKREALM Platform Ownership',notificationMessage:'You have been appointed the new Platform Owner. Review your security settings and administrative responsibilities.',recipientUserId:data.targetUserId,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
 await platformNotifications.create({record:{notificationTitle:'Ownership transfer completed',notificationMessage:'Platform ownership was transferred to the selected account. Your former Owner privileges have been removed.',recipientUserId:context.user.id,notificationType:'System',targetUrl:process.env.ZITE_APP_URL+'/',read:false}});
 return {transferred:true,ownerUserId:data.targetUserId};
});


export const getOwnerPlatformAnalytics = signedInFn({method:'GET',description:'Returns date-bucketed platform engagement and tracked section activity for Owner and Co-owner analytics'}).validator(z.object({days:z.union([z.literal(7),z.literal(30),z.literal(90)]).default(30)})).handler(async({data,context})=>{
 await requireAccountNotRestricted(context.user.id);
 await requirePlatformRole(context.user.id,['Owner','Co-owner']);
 const days=data.days;
 const [daily,totals]=await Promise.all([
  zite.sql({query:`
   WITH calendar AS (
    SELECT generate_series(current_date - (($1::int - 1) * interval '1 day'), current_date, interval '1 day')::date AS day
   ), opens AS (
    SELECT date_trunc('day',"openedAt")::date AS day, COUNT(*)::int AS total
    FROM "ChapterOpenEvents" WHERE "openedAt" >= current_date - (($1::int - 1) * interval '1 day')
    GROUP BY 1
   ), signals AS (
    SELECT date_trunc('day',"lastSeenAt")::date AS day,
      COUNT(*)::int AS sessions,
      COUNT(*) FILTER (WHERE "completed"=true)::int AS completions,
      COALESCE(SUM("readDurationSeconds"),0)::int AS reading_seconds
    FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day')
    GROUP BY 1
   )
   SELECT calendar.day::text AS day, COALESCE(opens.total,0)::int AS opens,
    COALESCE(signals.sessions,0)::int AS sessions,
    COALESCE(signals.completions,0)::int AS completions,
    COALESCE(signals.reading_seconds,0)::int AS reading_seconds
   FROM calendar LEFT JOIN opens USING(day) LEFT JOIN signals USING(day) ORDER BY calendar.day
  `,params:[days]}),
  zite.sql({query:`
   SELECT
    (SELECT COUNT(*) FROM "ChapterOpenEvents" WHERE "openedAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS opens,
    (SELECT COUNT(*) FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS sessions,
    (SELECT COUNT(*) FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day') AND "completed"=true)::int AS completions,
    (SELECT COALESCE(SUM("readDurationSeconds"),0) FROM "ChapterReadingSignals" WHERE "lastSeenAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS reading_seconds,
    (SELECT COUNT(*) FROM "ReadingProgress" WHERE "updatedAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS progress_updates,
    (SELECT COUNT(*) FROM "LibraryAndFollows" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS library_actions,
    (SELECT COUNT(*) FROM "ReviewsAndComments" WHERE "createdAt" >= current_date - (($1::int - 1) * interval '1 day'))::int AS community_actions
  `,params:[days]})
 ]);
 const t=totals.rows[0]??{};
 const usage=[
  {label:'Chapter opens',value:Number(t.opens??0),color:'#8b5cf6'},
  {label:'Reading sessions',value:Number(t.sessions??0),color:'#38bdf8'},
  {label:'Reading progress',value:Number(t.progress_updates??0),color:'#34d399'},
  {label:'Library & follows',value:Number(t.library_actions??0),color:'#f59e0b'},
  {label:'Reviews & comments',value:Number(t.community_actions??0),color:'#fb7185'}
 ];
 return {days,series:(daily.rows??[]).map((r:any)=>({day:String(r.day),opens:Number(r.opens??0),sessions:Number(r.sessions??0),completions:Number(r.completions??0),readingSeconds:Number(r.reading_seconds??0)})),usage,totalOpens:Number(t.opens??0),totalSessions:Number(t.sessions??0),totalCompletions:Number(t.completions??0),readingSeconds:Number(t.reading_seconds??0),trackingNote:'These figures use recorded chapter-open events, reading signals, progress updates, library actions and community records. They do not claim to measure every page view or verified reading completion.'};
});

/* ============================================================================
 * INNOVATION LAYER — genuine-data discovery, author profiles, reader
 * achievements, reading statistics and trending. Every module below computes
 * from records that already exist in the canonical INKREALM tables; nothing
 * here invents fake activity, balances or counters.
 * ========================================================================== */

type DiscoveryStoryRow = {
  id: string;
  title: string;
  author: string;
  authorId: string;
  synopsis: string;
  genres: string[];
  tags: string[];
  rating: number;
  chapterCount: number;
  opens: number;
  cover: string | null;
  status: string;
  createdAt: string;
  lastUpdatedAt: string;
  nextReleaseAt: string;
};

/* ============================================================================
 * INNOVATION LAYER — genuine-data discovery, author profiles, reader
 * achievements, reading statistics and editorial tooling. Every module below
 * computes from records that already exist in the canonical INKREALM tables;
 * nothing here invents activity, balances or counters.
 * ========================================================================== */

const PUBLIC_AUTHOR_NAME = (profileName: string | undefined, user: any) => {
  const fromProfile = String(profileName ?? '').trim();
  if (fromProfile) return fromProfile;
  const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  if (full) return full;
  const raw = String(user?.name ?? '').trim();
  return raw && raw !== user?.id && !/^\d+$/.test(raw) ? raw : 'INKREALM Author';
};

/* ------------------------------------------------------------------ */
/* Personalised recommendations (transparent, server-computed)        */
/* ------------------------------------------------------------------ */

export const getPersonalisedRecommendations = signedInFn({
  method: 'GET',
  description: 'Builds transparent recommendations from the signed-in reader’s own reading history, library, ratings and followed authors',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  const readerId = context.user.id;
  const [publishedStories, progressResult, libraryResult, reviewResult, followedResult, catalogue] = await Promise.all([
    zite.stories.findAll({ filters: { storyStatus: 'Published' }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 1000 }),
    zite.readingProgress.findAll({ filters: { readerId }, sort: [{ field: 'updatedAt', direction: 'desc' }], limit: 200 }),
    zite.libraryAndFollows.findAll({ filters: { readerId }, limit: 1000 }),
    zite.reviewsAndComments.findAll({ filters: { authorUserId: readerId }, limit: 300 }),
    zite.libraryAndFollows.findAll({ filters: { readerId, targetType: 'Author', listCategory: 'Following' }, limit: 200 }),
    listPublishedStoriesCore(),
  ]);

  const byId = new Map(publishedStories.records.map(story => [story.id, story]));
  const seedIds = new Set<string>();
  const genreWeights = new Map<string, number>();
  const tagWeights = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string, weight: number) => {
    const clean = String(key ?? '').trim();
    if (!clean) return;
    map.set(clean, (map.get(clean) ?? 0) + weight);
  };
  for (const item of progressResult.records) {
    if (item.storyId) seedIds.add(item.storyId);
    const story = byId.get(item.storyId ?? '');
    for (const genre of story?.genres ?? []) bump(genreWeights, genre, 3);
    for (const tag of story?.tags ?? []) bump(tagWeights, tag, 1);
  }
  for (const item of libraryResult.records) {
    if (item.targetType === 'Story' && item.targetId) {
      seedIds.add(item.targetId);
      const story = byId.get(item.targetId);
      for (const genre of story?.genres ?? []) bump(genreWeights, genre, 2);
      for (const tag of story?.tags ?? []) bump(tagWeights, tag, 1);
    }
  }
  for (const review of reviewResult.records) {
    const story = byId.get(review.targetStoryOrChapterId ?? '');
    if (!story) continue;
    if ((review.rating ?? 0) >= 4) {
      seedIds.add(story.id);
      for (const genre of story.genres ?? []) bump(genreWeights, genre, 2);
    } else if ((review.rating ?? 0) > 0 && (review.rating ?? 0) <= 2) {
      for (const genre of story.genres ?? []) bump(genreWeights, genre, -1);
    }
  }
  const followedAuthors = new Set(followedResult.records.map(row => row.targetId).filter((id): id is string => Boolean(id)));
  const hasHistory = seedIds.size > 0 || followedAuthors.size > 0;
  const topGenres = [...genreWeights.entries()].filter(([, score]) => score > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([genre, count]) => ({ genre, count }));

  if (!hasHistory) {
    return {
      hasHistory: false,
      seedStoryCount: 0,
      topGenres: [] as { genre: string; count: number }[],
      items: [] as any[],
      explanation: 'Recommendations are built only from your own reading history, library, ratings and followed authors. Start reading or saving stories and this shelf will fill with transparent, matched suggestions — this is a rule-based recommender, not an AI or collaborative-filtering claim.',
      generatedAt: new Date().toISOString(),
    };
  }

  const scored = catalogue
    .filter(story => !seedIds.has(story.id))
    .map(story => {
      const genreScore = (story.genres ?? []).reduce((sum, genre) => sum + Math.max(0, genreWeights.get(genre) ?? 0), 0) * 2;
      const tagScore = (story.tags ?? []).reduce((sum, tag) => sum + Math.max(0, tagWeights.get(tag) ?? 0), 0);
      const followScore = story.authorId && followedAuthors.has(story.authorId) ? 6 : 0;
      const ratingScore = Math.max(0, Number(story.rating ?? 0)) * 0.5;
      const momentumScore = Math.log10(1 + Number(story.opens ?? 0));
      const total = genreScore + tagScore + followScore + ratingScore + momentumScore;
      const matchedGenres = (story.genres ?? []).filter(genre => (genreWeights.get(genre) ?? 0) > 0).slice(0, 2);
      const reason = followScore
        ? 'Author you follow'
        : matchedGenres.length
          ? 'Matches ' + matchedGenres.join(' & ')
          : ratingScore >= 2
            ? 'Reader-rated'
            : 'Popular on INKREALM';
      return { story, total, reason };
    })
    .filter(entry => entry.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 24);

  return {
    hasHistory: true,
    seedStoryCount: seedIds.size,
    topGenres,
    items: scored.map(entry => ({ ...entry.story, reason: entry.reason, score: Math.round(entry.total * 100) / 100 })),
    explanation: 'Each score combines genres and tags from your own reading and library activity (genre ×2, tag ×1), authors you follow (+6), reader rating (×0.5) and recorded chapter opens (log scale). This is a transparent starter recommender — not an AI or collaborative-filtering claim.',
    generatedAt: new Date().toISOString(),
  };
});

/** Shared helper: the public published-story catalogue shaped for discovery shelves. */
async function listPublishedStoriesCore() {
  const records = await findAllRows<any>(zite.stories, {
    filters: { storyStatus: 'Published' },
    sort: [{ field: 'createdAt', direction: 'desc' }],
  });
  const latestChapters = await zite.chapters.findAll({
    filters: { publicationStatus: 'Published' },
    sort: [{ field: 'publishedAt', direction: 'desc' }],
    limit: 2000,
  });
  const latestByStory = new Map<string, string>();
  for (const chapter of latestChapters.records) {
    const storyId = chapter.storyId ?? '';
    const stamp = chapter.publishedAt ?? chapter.createdAt ?? '';
    if (storyId && stamp && !latestByStory.has(storyId)) latestByStory.set(storyId, stamp);
  }
  return records.map(story => ({
    id: story.id,
    title: story.storyTitle ?? 'Untitled story',
    author: story.author ?? 'INKREALM Author',
    authorId: story.ownerUserId ?? '',
    synopsis: story.synopsis ?? '',
    genres: story.genres ?? [],
    tags: story.tags ?? [],
    rating: Number(story.rating ?? 0),
    chapterCount: Number(story.chapterCount ?? 0),
    opens: Number(story.totalChapterOpens ?? 0),
    cover: story.coverImage?.[0]?.url ?? null,
    status: story.publicationType ?? 'Ongoing',
    lastUpdatedAt: latestByStory.get(story.id) ?? story.createdAt ?? '',
  }));
}

/* ------------------------------------------------------------------ */
/* Trending stories (verified recent chapter-open + follow activity)  */
/* ------------------------------------------------------------------ */

export const getTrendingStories = publicFn({
  method: 'GET',
  description: 'Ranks published stories by recorded chapter-open events and new follows inside the selected time window',
}).validator(z.object({
  window: z.enum(['24h', '7d', '30d']).default('7d'),
  limit: z.number().int().min(1).max(24).default(12),
})).handler(async ({ data }) => {
  const interval = data.window === '24h' ? '24 hours' : data.window === '7d' ? '7 days' : '30 days';
  const [catalogue, openResult, followResult] = await Promise.all([
    listPublishedStoriesCore(),
    zite.sql({
      query: `SELECT "storyId", COUNT(*)::int AS opens FROM "ChapterOpenEvents" WHERE "openedAt" >= now() - interval '${interval}' GROUP BY "storyId"`,
    }).catch(() => ({ rows: [] as any[] })),
    zite.sql({
      query: `SELECT "targetId" AS "storyId", COUNT(*)::int AS follows FROM "LibraryAndFollows" WHERE "targetType"='Story' AND "listCategory"='Following' AND "createdAt" >= now() - interval '${interval}' GROUP BY "targetId"`,
    }).catch(() => ({ rows: [] as any[] })),
  ]);
  const opensByStory = new Map<string, number>((openResult.rows ?? []).map((row: any): [string, number] => [String(row.storyId), Number(row.opens ?? 0)]));
  const followsByStory = new Map<string, number>((followResult.rows ?? []).map((row: any): [string, number] => [String(row.storyId), Number(row.follows ?? 0)]));
  const items = catalogue
    .map(story => {
      const opens = opensByStory.get(story.id) ?? 0;
      const follows = followsByStory.get(story.id) ?? 0;
      return { ...story, momentum: { opens, follows, score: opens + follows * 4 } };
    })
    .filter(entry => entry.momentum.opens > 0 || entry.momentum.follows > 0)
    .sort((a, b) => b.momentum.score - a.momentum.score)
    .slice(0, data.limit);
  return {
    window: data.window,
    items,
    explanation: 'Ranked only by verified activity recorded inside the selected window: chapter-open events plus new story follows (weighted ×4). Stories with no recorded activity are not listed.',
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Author reputation profile & featured authors                       */
/* ------------------------------------------------------------------ */

function scoreReputation(signals: { ratingAverage: number; ratingsCount: number; followers: number; publishedStories: number; publishedChapters: number; totalOpens: number }) {
  const ratingComponent = signals.ratingsCount ? Math.min(100, (signals.ratingAverage / 5) * 100) : 0;
  const followersComponent = Math.min(100, Math.log10(1 + signals.followers) * 50);
  const outputComponent = Math.min(100, signals.publishedChapters * 8 + signals.publishedStories * 10);
  const opensComponent = Math.min(100, Math.log10(1 + signals.totalOpens) * 30);
  const breakdown = [
    { key: 'reader ratings', value: Math.round(ratingComponent), weight: 35 },
    { key: 'followers', value: Math.round(followersComponent), weight: 25 },
    { key: 'published work', value: Math.round(outputComponent), weight: 25 },
    { key: 'chapter opens', value: Math.round(opensComponent), weight: 15 },
  ];
  const score = breakdown.reduce((sum, part) => sum + (part.value * part.weight) / 100, 0);
  return { score: Math.round(score * 10) / 10, breakdown };
}

const reputationTier = (score: number) => score >= 75 ? 'Beloved Storyteller' : score >= 50 ? 'Established Author' : score >= 25 ? 'Rising Author' : 'New Voice';

export const getAuthorReputationProfile = publicFn({
  method: 'GET',
  description: 'Returns a public author’s verified reputation score, reader ratings and published stories',
}).validator(z.object({ authorId: z.string() })).handler(async ({ data }) => {
  const [usersResult, profileResult, storiesResult, chapterResult, followResult, reviewResult] = await Promise.all([
    findAuthUser(data.authorId).then(user => ({ records: user ? [user] : [] })).catch(() => ({ records: [] as any[] })),
    zite.readerProfiles.findAll({ limit: 2000 }).catch(() => ({ records: [] as any[] })),
    zite.stories.findAll({ filters: { ownerUserId: data.authorId, storyStatus: 'Published' }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 200 }),
    zite.chapters.findAll({ filters: { authorId: data.authorId, publicationStatus: 'Published' }, limit: 2000 }),
    zite.libraryAndFollows.findAll({ filters: { targetType: 'Author', targetId: data.authorId, listCategory: 'Following' }, limit: 2000 }),
    zite.reviewsAndComments.findAll({ filters: { moderationStatus: 'Visible' }, limit: 2000 }),
  ]);
  const authorUser = usersResult.records[0];
  const storyIds = new Set(storiesResult.records.map(story => story.id));
  const profile = profileResult.records.find(row => authorUser?.email && String(row.accountEmail ?? '').toLowerCase() === String(authorUser.email).toLowerCase())
    ?? profileResult.records.find(row => String(row.accountEmail ?? '').toLowerCase() === `${data.authorId}`.toLowerCase());
  const name = PUBLIC_AUTHOR_NAME(profile?.displayName, authorUser);
  const storyReviews = reviewResult.records.filter(row => storyIds.has(row.targetStoryOrChapterId ?? '') && typeof row.rating === 'number' && (row.rating ?? 0) > 0);
  const ratingsCount = storyReviews.length;
  const ratingAverage = ratingsCount ? Math.round((storyReviews.reduce((sum, row) => sum + Number(row.rating ?? 0), 0) / ratingsCount) * 100) / 100 : 0;
  const ratingDistribution = [1, 2, 3, 4, 5].map(stars => ({ stars, count: storyReviews.filter(row => row.rating === stars).length }));
  const publishedStories = storiesResult.records.length;
  const publishedChapters = chapterResult.records.length;
  const followers = followResult.records.length;
  const totalChapterOpens = storiesResult.records.reduce((sum, story) => sum + Number(story.totalChapterOpens ?? 0), 0);
  const reputation = scoreReputation({ ratingAverage, ratingsCount, followers, publishedStories, publishedChapters, totalOpens: totalChapterOpens });
  const genreCounts = new Map<string, number>();
  for (const story of storiesResult.records) for (const genre of story.genres ?? []) genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([genre, count]) => ({ genre, count }));
  return {
    id: data.authorId,
    name,
    image: String(profile?.profilePicture?.[0]?.url ?? authorUser?.image ?? '') || null,
    bio: String(profile?.bio ?? ''),
    reputationScore: reputation.score,
    tier: reputationTier(reputation.score),
    breakdown: reputation.breakdown,
    ratingDistribution,
    topGenres,
    stats: {
      publishedStories,
      publishedChapters,
      followers,
      ratingsCount,
      ratingAverage,
      totalChapterOpens,
      completedStories: storiesResult.records.filter(story => story.publicationType === 'Completed').length,
      longestStoryChapters: storiesResult.records.reduce((max, story) => Math.max(max, Number(story.chapterCount ?? 0)), 0),
    },
    stories: storiesResult.records.map(story => ({
      id: story.id,
      title: story.storyTitle ?? 'Untitled story',
      cover: story.coverImage?.[0]?.url ?? null,
      rating: Number(story.rating ?? 0),
      chapterCount: Number(story.chapterCount ?? 0),
      genres: story.genres ?? [],
      opens: Number(story.totalChapterOpens ?? 0),
    })),
    explanation: 'Reputation is a transparent weighted score over verified reader signals — reader ratings (35%), followers (25%), published chapters and stories (25%) and recorded chapter opens (15%). It is not an editorial award or a payout.',
    generatedAt: new Date().toISOString(),
  };
});

export const getFeaturedAuthors = publicFn({
  method: 'GET',
  description: 'Ranks published authors by reader ratings, recorded chapter opens, followers and chapter output',
}).validator(z.object({ limit: z.number().int().min(1).max(24).default(8) })).handler(async ({ data }) => {
  const [usersResult, profileResult, storiesResult, chapterResult, followResult, reviewResult] = await Promise.all([
    listAuthUsers().then(records=>({records})).catch(() => ({ records: [] as any[] })),
    findAllRows<any>(zite.readerProfiles, {}).then(records=>({records})).catch(() => ({ records: [] as any[] })),
    findAllRows<any>(zite.stories, { filters: { storyStatus: 'Published' } }).then(records=>({records})),
    findAllRows<any>(zite.chapters, { filters: { publicationStatus: 'Published' } }).then(records=>({records})),
    findAllRows<any>(zite.libraryAndFollows, { filters: { targetType: 'Author', listCategory: 'Following' } }).then(records=>({records})),
    zite.reviewsAndComments.findAll({ filters: { moderationStatus: 'Visible' }, limit: 2000 }),
  ]);
  const userById = new Map<string, any>(usersResult.records.map((user: any) => [String(user.id), user] as [string, any]));
  const profileByEmail = new Map<string, any>(profileResult.records.map((profile: any) => [String(profile.accountEmail ?? '').toLowerCase(), profile] as [string, any]));
  const followersByAuthor = new Map<string, number>();
  for (const row of followResult.records) followersByAuthor.set(row.targetId ?? '', (followersByAuthor.get(row.targetId ?? '') ?? 0) + 1);
  const chaptersByAuthor = new Map<string, number>();
  for (const chapter of chapterResult.records) chaptersByAuthor.set(chapter.authorId ?? '', (chaptersByAuthor.get(chapter.authorId ?? '') ?? 0) + 1);
  const ratingByStory = new Map<string, { sum: number; count: number }>();
  for (const review of reviewResult.records) {
    if (typeof review.rating !== 'number' || review.rating <= 0) continue;
    const key = review.targetStoryOrChapterId ?? '';
    const current = ratingByStory.get(key) ?? { sum: 0, count: 0 };
    current.sum += review.rating;
    current.count += 1;
    ratingByStory.set(key, current);
  }
  const byAuthor = new Map<string, any>();
  for (const story of storiesResult.records) {
    const authorId = story.ownerUserId ?? '';
    if (!authorId) continue;
    const entry = byAuthor.get(authorId) ?? { authorId, stories: [], ratingsSum: 0, ratingsCount: 0, totalOpens: 0, totalChapters: 0 };
    entry.stories.push({ id: story.id, title: story.storyTitle ?? 'Untitled story', cover: story.coverImage?.[0]?.url ?? null, rating: Number(story.rating ?? 0) });
    const rating = ratingByStory.get(story.id);
    if (rating) { entry.ratingsSum += rating.sum; entry.ratingsCount += rating.count; }
    entry.totalOpens += Number(story.totalChapterOpens ?? 0);
    entry.totalChapters += Number(story.chapterCount ?? 0);
    byAuthor.set(authorId, entry);
  }
  const authors = [...byAuthor.values()].map(entry => {
    const user = userById.get(entry.authorId);
    const profile = user?.email ? profileByEmail.get(String(user.email).toLowerCase()) : undefined;
    const averageRating = entry.ratingsCount ? entry.ratingsSum / entry.ratingsCount : entry.stories.reduce((sum: number, story: any) => sum + Number(story.rating ?? 0), 0 as number) / Math.max(1, entry.stories.length);
    const followers = followersByAuthor.get(entry.authorId) ?? 0;
    const publishedChapters = chaptersByAuthor.get(entry.authorId) ?? entry.totalChapters;
    const score = Math.min(100, averageRating * 10) * 0.35 + Math.min(100, Math.log10(1 + entry.totalOpens) * 30) * 0.25 + Math.min(100, Math.log10(1 + followers) * 50) * 0.2 + Math.min(100, publishedChapters * 8) * 0.2;
    return {
      authorId: entry.authorId,
      name: PUBLIC_AUTHOR_NAME(profile?.displayName, user),
      image: String(profile?.profilePicture?.[0]?.url ?? user?.image ?? '') || null,
      bio: String(profile?.bio ?? ''),
      averageRating: Math.round(averageRating * 100) / 100,
      followers,
      publishedStories: entry.stories.length,
      totalChapters: publishedChapters,
      totalOpens: entry.totalOpens,
      stories: entry.stories.slice(0, 4),
      score: Math.round(score * 10) / 10,
    };
  }).sort((a, b) => b.score - a.score).slice(0, data.limit);
  return {
    authors,
    explanation: 'Author ranking uses only verified reader signals: reader ratings, recorded chapter opens, followers and published chapter output. No editorial payment or promotional boost is applied.',
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Reader achievements (derived milestones)                           */
/* ------------------------------------------------------------------ */

type AchievementDefinition = { key: string; title: string; description: string; goal: number; unit: string; metric: (stats: any) => number };

const achievementCatalogue: AchievementDefinition[] = [
  { key: 'first-chapter', title: 'Opening Page', description: 'Open your first chapter on INKREALM.', goal: 1, unit: 'chapters opened', metric: stats => stats.chaptersOpened },
  { key: 'bookworm', title: 'Bookworm', description: 'Open 10 chapters across the catalogue.', goal: 10, unit: 'chapters opened', metric: stats => stats.chaptersOpened },
  { key: 'shelf-builder', title: 'Shelf Builder', description: 'Save 5 stories to your library.', goal: 5, unit: 'saved stories', metric: stats => stats.librarySaved },
  { key: 'critic', title: 'Thoughtful Critic', description: 'Leave 3 written reviews or comments.', goal: 3, unit: 'reviews written', metric: stats => stats.reviewsWritten },
  { key: 'supporter', title: 'Author Supporter', description: 'Follow 3 authors.', goal: 3, unit: 'authors followed', metric: stats => stats.authorsFollowed },
  { key: 'dedicated', title: 'Dedicated Reader', description: 'Record 2 hours of tracked reading time.', goal: 2, unit: 'hours read', metric: stats => Math.floor(stats.readingSeconds / 3600) },
  { key: 'marathon', title: 'Reading Marathon', description: 'Record 10 tracked reading sessions.', goal: 10, unit: 'sessions', metric: stats => stats.trackedSessions },
  { key: 'finisher', title: 'Chapter Finisher', description: 'Complete 5 tracked reading sessions.', goal: 5, unit: 'completions', metric: stats => stats.completions },
  { key: 'genre-explorer', title: 'Genre Explorer', description: 'Read stories from 5 different genres.', goal: 5, unit: 'genres read', metric: stats => stats.distinctGenres },
  { key: 'guild-member', title: 'Guild Member', description: 'Post 3 comments in chapter or story conversations.', goal: 3, unit: 'comments', metric: stats => stats.commentsPosted },
  { key: 'varied-taste', title: 'Varied Taste', description: 'Rate 5 different stories.', goal: 5, unit: 'rated stories', metric: stats => stats.storiesRated },
  { key: 'collector', title: 'Curator', description: 'Create a private reader collection.', goal: 1, unit: 'collections', metric: stats => stats.collectionsCreated },
];

const achievementStanding = (stats: any) => {
  const achievements = achievementCatalogue.map(definition => {
    const raw = Math.max(0, Math.floor(definition.metric(stats) || 0));
    const unlocked = raw >= definition.goal;
    return {
      key: definition.key,
      title: definition.title,
      description: definition.description,
      goal: definition.goal,
      unit: definition.unit,
      progress: Math.min(raw, definition.goal),
      percent: Math.min(100, Math.round((raw / definition.goal) * 100)),
      unlocked,
    };
  });
  const unlockedCount = achievements.filter(item => item.unlocked).length;
  return { achievements, unlockedCount, totalAchievements: achievements.length, level: 1 + Math.floor(unlockedCount / 3) };
};

export const listPublicAchievements = publicFn({
  method: 'GET',
  description: 'Lists the INKREALM achievement definitions and goals',
}).handler(async () => achievementCatalogue.map(definition => ({
  key: definition.key,
  title: definition.title,
  description: definition.description,
  goal: definition.goal,
  unit: definition.unit,
})));

export const getReaderAchievements = signedInFn({
  method: 'GET',
  description: 'Computes the signed-in reader’s achievements from their real reading, library and community records',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  const readerId = context.user.id;
  const [progressResult, libraryResult, followResult, reviewResult, commentResult, signalResult, collectionResult] = await Promise.all([
    zite.readingProgress.findAll({ filters: { readerId }, limit: 2000 }),
    zite.libraryAndFollows.findAll({ filters: { readerId, targetType: 'Story' }, limit: 2000 }),
    zite.libraryAndFollows.findAll({ filters: { readerId, targetType: 'Author', listCategory: 'Following' }, limit: 2000 }),
    zite.reviewsAndComments.findAll({ filters: { authorUserId: readerId }, limit: 2000 }),
    zite.sql({ query: `SELECT COUNT(*)::int AS comments FROM "ReviewsAndComments" WHERE "authorUserId"=$1 AND ("rating" IS NULL OR "rating"=0) AND "moderationStatus"='Visible'`, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
    zite.sql({ query: `SELECT COUNT(*)::int AS sessions, COUNT(*) FILTER (WHERE "completed"=true)::int AS completions, COALESCE(SUM("readDurationSeconds"),0)::int AS seconds FROM "ChapterReadingSignals" WHERE "readerUserId"=$1`, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
    readerCollections.findAll({ filters: { ownerUserId: readerId }, limit: 200 }).catch(() => ({ records: [] as any[] })),
  ]);
  const storyIds = new Set(progressResult.records.map(row => row.storyId).filter((id): id is string => Boolean(id)));
  for (const item of libraryResult.records) if (item.targetId) storyIds.add(item.targetId);
  const genresRead = new Set<string>();
  if (storyIds.size) {
    const stories = await zite.stories.findAll({ filters: { id: { in: [...storyIds] } }, limit: 2000 }).catch(() => ({ records: [] as any[] }));
    for (const story of stories.records) for (const genre of story.genres ?? []) genresRead.add(genre);
  }
  const signalRow = signalResult.rows?.[0] ?? {};
  const stats = {
    chaptersOpened: progressResult.records.length,
    librarySaved: libraryResult.records.length,
    authorsFollowed: followResult.records.length,
    reviewsWritten: reviewResult.records.filter(row => String(row.content ?? '').trim().length > 0).length,
    commentsPosted: Number(commentResult.rows?.[0]?.comments ?? 0),
    storiesRated: new Set(reviewResult.records.filter(row => typeof row.rating === 'number' && (row.rating ?? 0) > 0).map(row => row.targetStoryOrChapterId ?? '')).size,
    distinctGenres: genresRead.size,
    readingSeconds: Number(signalRow.seconds ?? 0),
    trackedSessions: Number(signalRow.sessions ?? 0),
    completions: Number(signalRow.completions ?? 0),
    collectionsCreated: collectionResult.records.length,
  };
  const standing = achievementStanding(stats);
  return {
    ...standing,
    statistics: { readingSeconds: stats.readingSeconds, trackedSessions: stats.trackedSessions, completions: stats.completions },
    explanation: 'Every achievement is computed live from your own reading progress, library, follows, ratings, comments, collections and recorded reading signals. Nothing is stored as a fake counter.',
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Reader statistics                                                  */
/* ------------------------------------------------------------------ */

export const getMyReadingStatistics = signedInFn({
  method: 'GET',
  description: 'Returns the signed-in reader’s truthful reading statistics from saved progress and reading signals',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  const readerId = context.user.id;
  const [progressResult, libraryResult, followResult, recentResult, dailySignals, dailyOpens, signalTotals] = await Promise.all([
    zite.readingProgress.findAll({ filters: { readerId }, sort: [{ field: 'updatedAt', direction: 'desc' }], limit: 2000 }),
    zite.libraryAndFollows.findAll({ filters: { readerId, targetType: 'Story' }, limit: 2000 }),
    zite.libraryAndFollows.findAll({ filters: { readerId, targetType: 'Author', listCategory: 'Following' }, limit: 500 }),
    zite.readingProgress.findAll({ filters: { readerId }, sort: [{ field: 'updatedAt', direction: 'desc' }], limit: 8 }),
    zite.sql({ query: `SELECT date_trunc('day',"lastSeenAt")::date::text AS day, COUNT(*)::int AS sessions, COUNT(*) FILTER (WHERE "completed"=true)::int AS completions, COALESCE(SUM("readDurationSeconds"),0)::int AS seconds FROM "ChapterReadingSignals" WHERE "readerUserId"=$1 AND "lastSeenAt" >= current_date - interval '29 days' GROUP BY 1 ORDER BY 1`, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
    zite.sql({ query: `SELECT date_trunc('day',"openedAt")::date::text AS day, COUNT(*)::int AS opens FROM "ChapterOpenEvents" WHERE "storyId" IN (SELECT "storyId" FROM "ReadingProgress" WHERE "readerId"=$1) AND "openedAt" >= current_date - interval '29 days' GROUP BY 1 ORDER BY 1`, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
    zite.sql({ query: `SELECT COUNT(*)::int AS sessions, COUNT(*) FILTER (WHERE "completed"=true)::int AS completions, COALESCE(SUM("readDurationSeconds"),0)::int AS seconds FROM "ChapterReadingSignals" WHERE "readerUserId"=$1`, params: [readerId] }).catch(() => ({ rows: [] as any[] })),
  ]);
  const storyIds = new Set(progressResult.records.map(row => row.storyId).filter((id): id is string => Boolean(id)));
  for (const item of libraryResult.records) if (item.targetId) storyIds.add(item.targetId);
  const stories = storyIds.size ? (await zite.stories.findAll({ filters: { id: { in: [...storyIds] } }, limit: 2000 }).catch(() => ({ records: [] as any[] }))).records : [];
  const storyById = new Map(stories.map(story => [story.id, story]));
  const genreCounts = new Map<string, number>();
  for (const story of stories) for (const genre of story.genres ?? []) genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([genre, count]) => ({ genre, count }));
  const sessionsByDay = new Map<string, { sessions: number; completions: number; seconds: number }>((dailySignals.rows ?? []).map((row: any): [string, { sessions: number; completions: number; seconds: number }] => [String(row.day), { sessions: Number(row.sessions ?? 0), completions: Number(row.completions ?? 0), seconds: Number(row.seconds ?? 0) }]));
  const opensByDay = new Map<string, number>((dailyOpens.rows ?? []).map((row: any): [string, number] => [String(row.day), Number(row.opens ?? 0)]));
  const daily: { day: string; sessions: number; opens: number }[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    daily.push({ day: key, sessions: sessionsByDay.get(key)?.sessions ?? 0, opens: opensByDay.get(key) ?? 0 });
  }
  const totals30d = {
    sessions: daily.reduce((sum, day) => sum + day.sessions, 0),
    completions: ((dailySignals.rows ?? []) as any[]).reduce((sum, row) => sum + Number(row.completions ?? 0), 0),
    seconds: ((dailySignals.rows ?? []) as any[]).reduce((sum, row) => sum + Number(row.seconds ?? 0), 0),
    opens: daily.reduce((sum, day) => sum + day.opens, 0),
  };
  const recent = recentResult.records.map(row => ({
    storyTitle: storyById.get(row.storyId ?? '')?.storyTitle ?? 'Untitled story',
    chapterId: row.chapterId ?? '',
    position: Number(row.lastReadingPosition ?? 0),
    updatedAt: row.updatedAt ?? '',
  }));
  const totalRow = signalTotals.rows?.[0] ?? {};
  return {
    storiesInProgress: progressResult.records.length,
    chaptersTracked: progressResult.records.length,
    libraryCount: libraryResult.records.length,
    followedAuthors: followResult.records.length,
    totalReadingSeconds: Number(totalRow.seconds ?? 0),
    totalSessions: Number(totalRow.sessions ?? 0),
    daily,
    totals30d,
    topGenres,
    recent,
    explanation: 'Reading time and session counts come from recorded ChapterReadingSignals; opens come from recorded ChapterOpenEvents for stories you have progress in. If a figure is zero, no matching records exist yet — nothing is estimated.',
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Author advanced analytics insights                                 */
/* ------------------------------------------------------------------ */

export const getAuthorAnalyticsInsights = signedInFn({
  method: 'GET',
  description: 'Returns per-chapter reader retention, referral sources and daily opens for one of the signed-in author’s stories',
}).validator(z.object({ storyId: z.string().optional() })).handler(async ({ data, context }) => {
  await requireAccountNotRestricted(context.user.id);
  const { records: stories } = await zite.stories.findAll({
    filters: { ownerUserId: context.user.id },
    sort: [{ field: 'createdAt', direction: 'desc' }],
    limit: 200,
  });
  const storyOptions = stories.map(story => ({ id: story.id, title: story.storyTitle ?? 'Untitled story' }));
  const target = data.storyId ? stories.find(story => story.id === data.storyId) : stories[0];
  if (!target) {
    return {
      empty: true,
      storyId: '',
      stories: storyOptions,
      explanation: stories.length
        ? 'Choose one of your stories to view its chapter-by-chapter performance.'
        : 'You have not created any story projects yet. Create a story in Writer Studio to unlock author insights.',
      generatedAt: new Date().toISOString(),
    };
  }
  const [chapterResult, signalRows, openRows, referrerRows, followRows, favoriteRows, reviewRows] = await Promise.all([
    zite.chapters.findAll({ filters: { storyId: target.id, authorId: context.user.id }, sort: [{ field: 'chapterNumber', direction: 'asc' }], limit: 2000 }),
    zite.sql({ query: `SELECT "chapterId", COUNT(*)::int AS reads, COUNT(DISTINCT COALESCE("readerUserId","sessionKey"))::int AS readers, COUNT(*) FILTER (WHERE "completed"=true)::int AS completions, COALESCE(AVG("progressPercent"),0)::float AS avg_progress FROM "ChapterReadingSignals" WHERE "storyId"=$1 GROUP BY "chapterId"`, params: [target.id] }).catch(() => ({ rows: [] as any[] })),
    zite.sql({ query: `SELECT date_trunc('day',"openedAt")::date::text AS day, COUNT(*)::int AS opens FROM "ChapterOpenEvents" WHERE "storyId"=$1 AND "openedAt" >= current_date - interval '29 days' GROUP BY 1 ORDER BY 1`, params: [target.id] }).catch(() => ({ rows: [] as any[] })),
    zite.sql({ query: `SELECT COALESCE(NULLIF("referrerSource",''),'direct') AS source, COUNT(*)::int AS count FROM "ChapterOpenEvents" WHERE "storyId"=$1 GROUP BY 1 ORDER BY count DESC LIMIT 8`, params: [target.id] }).catch(() => ({ rows: [] as any[] })),
    zite.libraryAndFollows.findAll({ filters: { targetType: 'Story', targetId: target.id, listCategory: 'Following' }, limit: 2000 }).catch(() => ({ records: [] as any[] })),
    zite.libraryAndFollows.findAll({ filters: { targetType: 'Story', targetId: target.id, listCategory: 'Favorites' }, limit: 2000 }).catch(() => ({ records: [] as any[] })),
    zite.reviewsAndComments.findAll({ filters: { targetStoryOrChapterId: target.id, moderationStatus: 'Visible' }, limit: 2000 }).catch(() => ({ records: [] as any[] })),
  ]);
  const signalByChapter = new Map<string, any>((signalRows.rows ?? []).map((row: any): [string, any] => [String(row.chapterId), row]));
  const perChapter = chapterResult.records.map(chapter => {
    const signal = signalByChapter.get(chapter.id) ?? {};
    return {
      id: chapter.id,
      number: Number(chapter.chapterNumber ?? 0),
      title: chapter.chapterTitle ?? 'Untitled chapter',
      status: chapter.publicationStatus ?? 'Draft',
      opens: Number(chapter.chapterOpens ?? 0),
      reads: Number(signal.reads ?? 0),
      trackedReaders: Number(signal.readers ?? 0),
      completions: Number(signal.completions ?? 0),
      averageProgress: Math.round(Number(signal.avg_progress ?? 0)),
    };
  });
  const chapters = chapterResult.records;
  const published = chapters.filter(chapter => chapter.publicationStatus === 'Published');
  const totalWords = chapters.reduce((sum, chapter) => sum + Number(chapter.wordCount ?? 0), 0);
  const createdStamp = target.createdAt ? new Date(target.createdAt).getTime() : NaN;
  const daysSinceCreation = Number.isFinite(createdStamp) ? Math.max(1, Math.ceil((Date.now() - createdStamp) / 86400000)) : 1;
  const rated = reviewRows.records.filter(row => typeof row.rating === 'number' && (row.rating ?? 0) > 0);
  const dailyOpensMap = new Map<string, number>((openRows.rows ?? []).map((row: any): [string, number] => [String(row.day), Number(row.opens ?? 0)]));
  const dailyOpens: { day: string; opens: number }[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    dailyOpens.push({ day: key, opens: dailyOpensMap.get(key) ?? 0 });
  }
  return {
    empty: false,
    storyId: target.id,
    stories: storyOptions,
    totals: {
      chapters: chapters.length,
      publishedChapters: published.length,
      totalWords,
      averageChapterWords: chapters.length ? Math.round(totalWords / chapters.length) : 0,
      wordsPerDay: Math.round(totalWords / daysSinceCreation),
      followers: followRows.records.length,
      favorites: favoriteRows.records.length,
      ratings: rated.length,
      averageRating: rated.length ? rated.reduce((sum, row) => sum + Number(row.rating ?? 0), 0) / rated.length : 0,
      recordedOpens: Number(target.totalChapterOpens ?? 0),
    },
    perChapter,
    topReferrers: (referrerRows.rows ?? []).map((row: any) => ({ source: String(row.source ?? 'direct'), count: Number(row.count ?? 0) })),
    dailyOpens,
    explanation: 'Chapter performance uses recorded chapter opens stored on each chapter plus ChapterReadingSignals for tracked readers, completions and average progress. Words per day is calculated from the story’s creation date. Figures reflect recorded activity only.',
    generatedAt: new Date().toISOString(),
  };
});

/* ------------------------------------------------------------------ */
/* Editorial toolkit (staff)                                          */
/* ------------------------------------------------------------------ */

export const getEditorialOverview = signedInFn({
  method: 'GET',
  description: 'Returns pending submissions, decision counts and turnaround computed from live moderation records',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor']);
  const [pendingRows, decidedRows] = await Promise.all([
    listModerationQueueExport(),
    zite.moderationAndAudit.findAll({ filters: { caseType: 'Story Submission', caseStatus: 'Actioned' }, sort: [{ field: 'createdAt', direction: 'desc' }], limit: 2000 }),
  ]);
  let approved = 0; let rejected = 0;
  const turnaroundHours: number[] = [];
  for (const row of decidedRows.records) {
    const notes = String(row.decisionNotes ?? '');
    if (/^Approve/i.test(notes)) approved += 1;
    else if (/^Reject/i.test(notes)) rejected += 1;
    const created = row.createdAt ? new Date(row.createdAt).getTime() : NaN;
    if (Number.isFinite(created)) turnaroundHours.push(Math.max(0, (Date.now() - created) / 3600000));
  }
  const pending = (pendingRows ?? []).map(row => ({
    storyId: row.caseId,
    title: row.title,
    author: row.author,
    status: row.status,
    genres: row.genres ?? [],
    audienceRating: row.audienceRating || 'General Audience',
    contentWarnings: row.contentWarnings ?? [],
    cover: row.cover || '',
    firstChapterTitle: row.firstChapter?.title ?? 'Not submitted',
    firstChapterWords: Number(row.firstChapter?.words ?? 0),
    firstChapterExcerpt: String(row.firstChapter?.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 220),
  }));
  return {
    pendingCount: pending.length,
    pending,
    decisionCounts: { approved, rejected },
    averageTurnaroundHours: turnaroundHours.length ? Math.round((turnaroundHours.reduce((sum, value) => sum + value, 0) / turnaroundHours.length) * 10) / 10 : null,
    explanation: 'Pending submissions and decision counts are read live from the moderation audit table. Average turnaround is measured from each decision record’s creation time to the moment this overview is computed, so it reflects open-to-now age for decided cases rather than an exact decision timestamp.',
    generatedAt: new Date().toISOString(),
  };
});

/** Internal helper: reuse the public moderation queue shape without requiring an extra round-trip. */
async function listModerationQueueExport() {
  const rows = await listModerationQueueHandler();
  return rows;
}

async function listModerationQueueHandler() {
  const records: any[] = [];
  let offset = 0;
  for (;;) {
    const page = await zite.moderationAndAudit.findAll({ filters: { caseStatus: 'Open', caseType: 'Story Submission' }, sort: [{ field: 'createdAt', direction: 'asc' }], limit: 2000, offset });
    records.push(...page.records);
    if (!page.hasMore || !page.records.length) break;
    offset += page.records.length;
  }
  const byStory = new Map<string, string>();
  for (const item of records) {
    if (!item.targetId) continue;
    let storyId: string | undefined = item.targetType === 'Story' ? item.targetId : undefined;
    if (item.targetType === 'Chapter') storyId = (await zite.chapters.findOne({ id: item.targetId }))?.storyId ?? undefined;
    if (storyId && (!byStory.has(storyId) || item.targetType === 'Story')) byStory.set(storyId, item.id!);
  }
  const rows = await Promise.all([...byStory].map(async ([storyId, caseId]) => {
    const story = await zite.stories.findOne({ id: storyId });
    if (!story || story.storyStatus !== 'Submitted') return null;
    const first = (await zite.chapters.findAll({ filters: { storyId }, sort: [{ field: 'chapterNumber', direction: 'asc' }], limit: 2000 })).records.filter(c => c.publicationStatus !== 'Removed')[0];
    return {
      caseId,
      targetType: 'Story' as const,
      targetId: story.id,
      storyId: story.storyId ?? '',
      title: story.storyTitle ?? 'Untitled',
      content: story.synopsis ?? '',
      status: story.storyStatus ?? 'Submitted',
      author: story.author ?? '',
      createdAt: '',
      cover: story.coverImage?.[0]?.url ?? '',
      genres: story.genres ?? [],
      audienceRating: story.audienceRating ?? '',
      contentWarnings: story.contentWarnings ?? [],
      firstChapter: first ? { title: first.chapterTitle ?? 'Chapter 1', body: first.chapterBody ?? '', status: first.publicationStatus ?? '', words: first.wordCount ?? 0 } : null,
    };
  }));
  return rows.filter((row): row is NonNullable<typeof row> => row !== null);
}

export const listModerationCaseAssignments = signedInFn({
  method: 'GET',
  description: 'Lists open moderation cases with age and their assigned reviewer, plus eligible staff reviewers',
}).handler(async ({ context }) => {
  await requireAccountNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor']);
  const [caseResult, roleResult, userResult] = await Promise.all([
    zite.moderationAndAudit.findAll({ filters: { caseStatus: 'Open' }, sort: [{ field: 'createdAt', direction: 'asc' }], limit: 500 }),
    findAllRows<any>(zite.platformRoles, { filters: { active: true } }).then(records=>({records})),
    listAuthUsers().then(records=>({records})).catch(() => ({ records: [] as any[] })),
  ]);
  const userById = new Map<string, any>(userResult.records.map((user: any): [string, any] => [String(user.id), user]));
  const staffRoleByUser = new Map<string, string>();
  const staff: { userId: string; name: string; role: string }[] = [];
  for (const row of roleResult.records) {
    const role = row.role ?? '';
    if (!['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor'].includes(role)) continue;
    const userId = row.userId ?? '';
    if (!userId) continue;
    const user = userById.get(userId);
    const name = PUBLIC_AUTHOR_NAME(undefined, user);
    staff.push({ userId, name, role });
    if (!staffRoleByUser.has(userId) || role === 'Owner') staffRoleByUser.set(userId, role);
  }
  const reviewerNameByUserId = new Map(staff.map(member => [member.userId, member.name]));
  const cases = caseResult.records.map(row => {
    const created = row.createdAt ? new Date(row.createdAt).getTime() : Date.now();
    const reviewerId = String(row.reviewedBy ?? '');
    return {
      caseId: row.id!,
      targetType: row.targetType ?? 'Story',
      targetId: row.targetId ?? '',
      caseType: row.caseType ?? 'Story Submission',
      status: row.caseStatus ?? 'Open',
      ageHours: Math.max(0, Math.round(((Date.now() - created) / 3600000) * 10) / 10),
      assignedReviewerId: reviewerId,
      assignedReviewerName: reviewerNameByUserId.get(reviewerId) ?? '',
    };
  });
  return {
    cases,
    staff: staff.sort((a, b) => a.name.localeCompare(b.name)),
    explanation: 'Case age is measured from each open moderation record’s creation time. “Assigned to” shows the staff account recorded on the case’s reviewedBy field; unassigned cases simply have no reviewer yet.',
    generatedAt: new Date().toISOString(),
  };
});

export const assignModerationCase = signedInFn({
  method: 'POST',
  description: 'Assigns an open moderation case to an appointed staff reviewer and records the assignment in the audit trail',
}).validator(z.object({ caseId: z.string(), reviewerUserId: z.string(), note: z.string().trim().max(600).default('') })).handler(async ({ data, context }) => {
  await requireAccountNotRestricted(context.user.id);
  await requirePlatformRole(context.user.id, ['Owner', 'Co-owner', 'Admin', 'Moderator']);
  const [caseRow, reviewerRoles] = await Promise.all([
    zite.moderationAndAudit.findOne({ id: data.caseId }),
    zite.platformRoles.findAll({ filters: { userId: data.reviewerUserId, active: true }, limit: 20 }),
  ]);
  if (!caseRow) throw new ZiteError('NOT_FOUND', 'Moderation case not found.');
  if (caseRow.caseStatus !== 'Open') throw new ZiteError('CONFLICT', 'Only open cases can be assigned.');
  const reviewerRolesList = reviewerRoles.records.map(row => row.role ?? '');
  const reviewerRole = ['Owner', 'Co-owner', 'Admin', 'Moderator', 'Editor'].find(role => reviewerRolesList.includes(role));
  if (!reviewerRole) throw new ZiteError('FORBIDDEN', 'The selected account is not an appointed staff reviewer.');
  await zite.moderationAndAudit.update({ id: caseRow.id, record: { reviewedBy: data.reviewerUserId } });
  return {
    assigned: true,
    caseId: caseRow.id,
    reviewerUserId: data.reviewerUserId,
    reviewerRole,
    note: data.note,
    assignedBy: context.user.id,
    assignedAt: new Date().toISOString(),
  };
});

const secretEmails = (...values: (string | undefined)[]) =>
  [...new Set(values.filter(Boolean).join(',').split(/[;,\n\r]+/).map(v => v.trim().toLowerCase()).filter(Boolean))];

/** Tells the signed-in user whether their verified account email matches the owner or co-owner secret. Never returns the secret itself. */
export const getLeadershipEligibility = signedInFn({
  method: 'GET',
  description: 'Checks whether the signed-in account email matches the configured owner or co-owner secret',
}).handler(async ({ context }) => {
  const email = String(context.user.email ?? '').trim().toLowerCase();
  if (!email || !context.user.emailVerified) return { owner: false, coOwner: false };
  const owner = secretEmails(process.env.ZITE_INKREALM_OWNER_EMAILS, process.env.ZITE_INKREALM_OWNER_EMAIL).includes(email);
  const coOwner = !owner && secretEmails(process.env.ZITE_INKREALM_COOWNER_EMAIL, process.env.ZITE_INKREALM_COONWER_EMAIL).includes(email);
  return { owner, coOwner };
});
