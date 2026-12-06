import { createFileRoute, Link } from '@tanstack/react-router';
import { getPublishedStoryPage, listPublishedChapters } from '../lib/stories.functions';

export const Route = createFileRoute('/story/$storyId')({
  loader: async ({ params }) => {
    const story = await getPublishedStoryPage({ data: { storyId: params.storyId } });
    const chapters = await listPublishedChapters({ data: { storyId: params.storyId } });
    return { story, chapters };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? loaderData.story.title + ' | INKREALM' : 'Story | INKREALM' },
      { name: 'description', content: loaderData?.story.synopsis.slice(0, 180) || 'Read original fiction on INKREALM.' },
      { property: 'og:type', content: 'book' },
      { property: 'og:site_name', content: 'INKREALM' },
      { property: 'og:title', content: loaderData?.story.title || 'INKREALM story' },
      { property: 'og:description', content: loaderData?.story.synopsis.slice(0, 180) || 'Discover original fiction on INKREALM.' },
      ...(loaderData?.story.cover ? [{ property: 'og:image', content: loaderData.story.cover }] : []),
      { name: 'twitter:card', content: loaderData?.story.cover ? 'summary_large_image' : 'summary' },
    ],
  }),
  component: PublicStoryPage,
});

function PublicStoryPage() {
  const { story, chapters } = Route.useLoaderData();
  return <main className="min-h-screen bg-[#100e22] px-4 py-8 text-[#f8f0ff]">
    <div className="mx-auto max-w-5xl">
      <Link to="/" className="text-sm font-bold text-[#e8c879]">← INKREALM home</Link>
      <section className="mt-5 grid gap-6 rounded-2xl border border-[#49356f] bg-[#17132e] p-5 md:grid-cols-[210px_1fr] md:p-8">
        <div className="mx-auto aspect-[2/3] w-full max-w-[210px] overflow-hidden rounded-xl bg-[#0d0b1c]">
          {story.cover ? <img src={story.cover} alt={story.title + ' cover'} className="h-full w-full object-contain"/> : <div className="grid h-full place-items-center p-4 text-center font-serif text-xl">{story.title}</div>}
        </div>
        <div>
          <div className="flex flex-wrap gap-2">{story.genres.map(g=><span key={g} className="rounded-full bg-[#302451] px-3 py-1 text-xs font-bold text-[#e8dcff]">{g}</span>)}</div>
          <h1 className="mt-3 text-3xl font-black">{story.title}</h1>
          <p className="mt-2 text-sm text-[#b9adcf]">By {story.author} {story.authorId ? <Link to="/author/$authorId" params={{authorId:story.authorId}} className="ml-2 font-bold text-[#e8c879]">View author profile →</Link> : null}</p>
          <p className="mt-3 text-xs font-bold text-[#e8c879]">{story.audienceRating} · {story.language} · {story.status}</p>
          {story.contentWarnings.length>0&&<p className="mt-2 text-xs text-[#d8bf76]">Content notices: {story.contentWarnings.join(', ')}</p>}
          <p className="mt-5 whitespace-pre-wrap leading-7 text-[#e6def2]">{story.synopsis || 'A new story waiting to be explored.'}</p>
          <div className="mt-5 flex flex-wrap gap-4 text-sm font-bold"><span>★ {Number(story.rating).toFixed(1)}</span><span>{story.chapterCount} chapters</span><span>{Number(story.opens).toLocaleString()} recorded opens</span></div>
          {story.aiAssisted&&<p className="mt-3 text-xs text-[#b9adcf]">AI-assisted writing disclosed by the author{story.aiDisclosure ? ': ' + story.aiDisclosure : ''}</p>}
        </div>
      </section>
      <section className="mt-7 rounded-2xl border border-[#49356f] bg-[#17132e] p-5 md:p-7">
        <h2 className="text-xl font-black">Published Chapters</h2>
        {chapters.length ? <ol className="mt-4 divide-y divide-[#49356f]">{chapters.map(ch=><li key={ch.id}><Link to="/chapter/$chapterId" params={{chapterId:ch.id}} className="flex items-center justify-between gap-3 py-4 hover:text-[#f5d986]"><span><span className="block font-bold">Chapter {ch.number}: {ch.title}</span>{ch.volumeTitle&&<span className="mt-1 block text-xs text-[#b9adcf]">{ch.volumeTitle}</span>}</span><span aria-hidden>→</span></Link></li>)}</ol> : <p className="mt-3 text-sm text-[#b9adcf]">No published chapters are available yet.</p>}
      </section>
    </div>
  </main>;
}
