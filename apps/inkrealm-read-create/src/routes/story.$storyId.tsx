import { createFileRoute, Link } from '@tanstack/react-router';
import { getPublishedStoryPage, listPublishedChapters } from '../lib/stories.functions';
import { CopyableId } from '../components/CopyableId';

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
  return <main className="min-h-screen bg-background px-4 py-8 text-foreground">
    <div className="mx-auto max-w-5xl">
      <Link to="/" className="text-sm font-bold text-primary hover:underline">← INKREALM home</Link>
      <section className="mt-5 grid gap-6 rounded-2xl border border-border bg-card p-5 shadow-sm md:grid-cols-[210px_1fr] md:p-8">
        <div className="mx-auto aspect-[2/3] w-full max-w-[210px] overflow-hidden rounded-xl border border-border bg-muted">
          {story.cover ? <img src={story.cover} alt={story.title + ' cover'} className="h-full w-full object-contain"/> : <div className="grid h-full place-items-center p-4 text-center font-serif text-xl text-card-foreground">{story.title}</div>}
        </div>
        <div>
          <div className="flex flex-wrap gap-2">{story.genres.map(g=><span key={g} className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold text-secondary-foreground">{g}</span>)}</div>
          {story.tags.length>0&&<div className="mt-2 flex flex-wrap gap-2">{story.tags.map(t=><span key={t} className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">#{t}</span>)}</div>}
          <h1 className="mt-3 text-3xl font-black">{story.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">By {story.author} {story.authorId ? <Link to="/author/$authorId" params={{authorId:story.authorId}} className="ml-2 font-bold text-primary hover:underline">View author profile →</Link> : null}</p>
          <p className="mt-3 text-xs font-bold text-[var(--brand-accent)]">{story.audienceRating} · {story.language} · {story.status}</p>
          {story.contentWarnings.length>0&&<div className="mt-2 flex flex-wrap items-center gap-1.5"><span className="text-xs font-semibold text-muted-foreground">Content notices:</span>{story.contentWarnings.map(w=><span key={w} className="rounded-full border border-border bg-destructive/10 px-2.5 py-0.5 text-[11px] font-bold text-destructive">{w}</span>)}</div>}
          <p className="mt-5 whitespace-pre-wrap leading-7 text-card-foreground">{story.synopsis || 'A new story waiting to be explored.'}</p>
          {story.storyId && <div className="mt-3"><CopyableId label="Book ID" tone="day" value={story.storyId} hint="Share this ID to reference the book anywhere on INKREALM." /></div>}
          <div className="mt-5 flex flex-wrap gap-4 text-sm font-bold text-muted-foreground"><span>★ {Number(story.rating).toFixed(1)}</span><span>{story.chapterCount} chapters</span><span>{Number(story.opens).toLocaleString()} recorded opens</span></div>
          {story.aiAssisted&&<p className="mt-3 text-xs text-muted-foreground">AI-assisted writing disclosed by the author{story.aiDisclosure ? ': ' + story.aiDisclosure : ''}</p>}
        </div>
      </section>
      <section className="mt-7 rounded-2xl border border-border bg-card p-5 shadow-sm md:p-7">
        <h2 className="text-xl font-black">Published Chapters</h2>
        {chapters.length ? <ol className="mt-4 divide-y divide-border">{chapters.map(ch=><li key={ch.id}><Link to="/chapter/$chapterId" params={{chapterId:ch.id}} className="flex items-center justify-between gap-3 py-4 text-card-foreground transition-colors hover:text-primary"><span><span className="block font-bold">Chapter {ch.number}: {ch.title}</span>{ch.volumeTitle&&<span className="mt-1 block text-xs text-muted-foreground">{ch.volumeTitle}</span>}</span><span aria-hidden className="text-primary">→</span></Link></li>)}</ol> : <p className="mt-3 text-sm text-muted-foreground">No published chapters are available yet.</p>}
      </section>
    </div>
  </main>;
}
