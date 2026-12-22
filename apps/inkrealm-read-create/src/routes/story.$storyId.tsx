import { createFileRoute, Link } from '@tanstack/react-router';
import { getPublishedStoryPage, listPublishedChapters } from '../lib/stories.functions';
import { genreDisplayName } from '@project/components/genres/catalogue';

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
  const cleanChapterTitle = (number: number, title: string) => {
    const stripped = String(title ?? '').replace(/^chapter\s+\d+\s*[:.\-\u2013—]?\s*/i, '').trim();
    return stripped || title || ('Chapter ' + number);
  };
  const genreLabels = Array.from(new Set((story.genres ?? []).map((g: string) => genreDisplayName(g))));
  return <main className="min-h-screen bg-background px-4 py-8 text-foreground">
    <div className="mx-auto max-w-5xl">
      <Link to="/" className="text-sm font-bold text-primary hover:underline">← Back to INKREALM</Link>
      <section className="mt-5 grid gap-7 rounded-2xl border border-border bg-card p-5 shadow-sm md:grid-cols-[210px_1fr] md:p-8">
        <div className="mx-auto aspect-[2/3] w-full max-w-[210px] overflow-hidden rounded-xl border border-border bg-muted shadow-md">
          {story.cover ? <img src={story.cover} alt={story.title + ' cover'} className="h-full w-full object-contain"/> : <div className="grid h-full place-items-center p-4 text-center font-serif text-xl text-card-foreground">{story.title}</div>}
        </div>
        <div>
          {genreLabels.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="text-[12px] font-black uppercase tracking-widest text-muted-foreground">Genres</span>{genreLabels.map(g => <span key={g} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{g}</span>)}</div>}
          {(story.tags ?? []).length > 0 && <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-[12px] font-black uppercase tracking-widest text-muted-foreground">Tags</span>{story.tags.map((t: string) => <span key={t} className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[13px] font-semibold text-muted-foreground">#{t}</span>)}</div>}
          <h1 className="mt-4 text-3xl font-black leading-tight">{story.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">By <span className="font-bold text-foreground">{story.author}</span> {story.authorId ? <Link to="/author/$authorId" params={{authorId: story.authorId}} className="ml-2 font-bold text-primary hover:underline">View author profile →</Link> : null}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-secondary px-3 py-1 font-bold text-secondary-foreground">{story.audienceRating}</span>
            <span className="rounded-full border border-border px-3 py-1 font-semibold text-muted-foreground">{story.language}</span>
            <span className="rounded-full border border-border px-3 py-1 font-semibold text-muted-foreground">{story.status}</span>
            </div>
          {story.contentWarnings.length > 0 && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10"><div className="flex flex-wrap items-center gap-2"><span className="text-[12px] font-black uppercase tracking-widest text-amber-800 dark:text-amber-300">Content notices</span>{story.contentWarnings.map(w => <span key={w} className="rounded-full border border-amber-300 bg-white/70 px-2.5 py-0.5 text-[13px] font-bold text-amber-800 dark:border-amber-500/40 dark:bg-transparent dark:text-amber-200">{w}</span>)}</div></div>}
          <p className="mt-4 whitespace-pre-wrap leading-7 text-card-foreground">{story.synopsis || 'A new story waiting to be explored.'}</p>
          {story.aiAssisted && <p className="mt-3 text-xs text-muted-foreground">AI-assisted writing disclosed by the author{story.aiDisclosure ? ': ' + story.aiDisclosure : ''}</p>}
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-muted px-4 py-2 font-bold">★ {Number(story.rating).toFixed(1)} rating</span>
            <span className="rounded-full bg-muted px-4 py-2 font-bold">{story.chapterCount} chapters</span>
            <span className="rounded-full bg-muted px-4 py-2 font-bold">{Number(story.opens).toLocaleString('en-US')} reads</span>
          </div>
        </div>
      </section>
      <section className="mt-7 rounded-2xl border border-border bg-card p-5 shadow-sm md:p-7">
        <h2 className="text-xl font-black">Chapters</h2>
        <p className="mt-1 text-sm text-muted-foreground">{chapters.length ? 'Start reading — pick up wherever you left off any time.' : 'Chapters appear here as the author publishes them.'}</p>
        {chapters.length ? <ol className="mt-4 divide-y divide-border">{chapters.map(ch => <li key={ch.id}><Link to="/chapter/$chapterId" params={{chapterId: ch.id}} className="group flex items-center justify-between gap-3 rounded-xl px-2 py-4 text-card-foreground transition-colors hover:bg-primary/5 hover:text-primary"><span className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-black text-primary">{ch.number}</span><span className="min-w-0"><span className="block truncate font-bold">{cleanChapterTitle(ch.number, ch.title)}</span>{ch.volumeTitle && <span className="mt-0.5 block text-xs text-muted-foreground">{ch.volumeTitle}</span>}</span></span><span aria-hidden className="text-primary opacity-0 transition-opacity group-hover:opacity-100">→</span></Link></li>)}</ol> : <p className="mt-3 text-sm text-muted-foreground">No published chapters are available yet.</p>}
      </section>
    </div>
  </main>;
}
