import { createFileRoute, Link } from '@tanstack/react-router';
import { BookOpen, Star } from 'lucide-react';
import { getPublicAuthorProfile } from '../lib/stories.functions';

export const Route = createFileRoute('/author/$authorId')({
  loader: ({ params }) => getPublicAuthorProfile({ data: { authorId: params.authorId } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? loaderData.name + ' | INKREALM Author' : 'Author | INKREALM' },
      { name: 'description', content: loaderData?.bio.slice(0, 180) || 'Discover published stories by this INKREALM author.' },
      { property: 'og:type', content: 'profile' },
      { property: 'og:site_name', content: 'INKREALM' },
      { property: 'og:title', content: loaderData ? loaderData.name + ' | INKREALM' : 'INKREALM author' },
      { property: 'og:description', content: loaderData?.bio.slice(0, 180) || 'Discover published stories by this INKREALM author.' },
      ...(loaderData?.image ? [{ property: 'og:image', content: loaderData.image }] : []),
      { name: 'twitter:card', content: loaderData?.image ? 'summary' : 'summary' },
    ],
  }),
  component: PublicAuthorPage,
});

function PublicAuthorPage() {
  const author = Route.useLoaderData();
  const chapterTotal = author.stories.reduce((sum, s) => sum + (s.chapterCount || 0), 0);
  const averageRating = author.stories.length
    ? author.stories.reduce((sum, s) => sum + Number(s.rating || 0), 0) / author.stories.length
    : 0;
  return <main className="inkrealm-profile-surface min-h-screen bg-[#100e22] px-4 py-8 text-[#f8f0ff] sm:px-8 sm:py-12">
    <div className="mx-auto max-w-5xl">
      <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#49356f] px-5 text-base font-extrabold text-[#dedbea] transition hover:border-[#cfcbe0]">← INKREALM home</Link>
      <header className="mt-6 overflow-hidden rounded-3xl border border-[#49356f] bg-gradient-to-br from-[#231b4d] via-[#17132e] to-[#111027] p-6 sm:p-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="grid h-32 w-32 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-[#a783e6]/70 bg-[#211b3b] text-5xl font-black text-[#f8f0ff] shadow-xl">{author.image?<img src={author.image} alt={author.name} className="h-full w-full object-cover"/>:author.name.slice(0,1).toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black uppercase tracking-[.2em] text-[#cfcbe0]">INKREALM Author</p>
            <h1 className="mt-2 text-4xl font-black sm:text-5xl">{author.name}</h1>
            <p className="mt-4 max-w-3xl whitespace-pre-wrap text-base leading-8 text-[#e8dcff] sm:text-lg">{author.bio || 'This author has not added a public biography yet.'}</p>
          </div>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#49356f] bg-[#111027] px-5 py-4"><div className="text-3xl font-black">{author.stories.length}</div><div className="mt-1 text-sm font-bold text-[#b5a9d5]">Published stories</div></div>
          <div className="rounded-2xl border border-[#49356f] bg-[#111027] px-5 py-4"><div className="text-3xl font-black">{chapterTotal}</div><div className="mt-1 text-sm font-bold text-[#b5a9d5]">Chapters to read</div></div>
          <div className="rounded-2xl border border-[#49356f] bg-[#111027] px-5 py-4"><div className="text-3xl font-black">{author.stories.length ? '★ ' + averageRating.toFixed(1) : 'New'}</div><div className="mt-1 text-sm font-bold text-[#b5a9d5]">Average reader rating</div></div>
        </div>
      </header>
      <section className="mt-10"><h2 className="flex items-center gap-3 text-2xl font-black"><BookOpen size={24}/> Published Stories</h2>
        {author.stories.length ? <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{author.stories.map(story=><Link key={story.id} to="/story/$storyId" params={{storyId:story.id}} className="overflow-hidden rounded-2xl border border-[#49356f] bg-[#17132e] transition hover:border-[#cfcbe0] hover:bg-[#1d183c]"><div className="aspect-[2/3] max-h-72 bg-[#0d0b1c]">{story.cover?<img src={story.cover} alt={story.title+' cover'} className="h-full w-full object-contain"/>:<div className="grid h-full place-items-center p-5 text-center font-serif text-2xl font-black">{story.title}</div>}</div><div className="p-5"><h3 className="text-lg font-black">{story.title}</h3><p className="mt-2 line-clamp-3 text-base leading-6 text-[#c9bedb]">{story.synopsis}</p><p className="mt-4 flex flex-wrap items-center gap-2 text-sm font-bold text-[#dedbea]"><Star size={15} className="text-amber-300"/> {Number(story.rating).toFixed(1)} · {story.chapterCount} chapters · {story.status}</p></div></Link>)}</div>
          : <p className="mt-4 rounded-2xl border border-dashed border-[#49356f] p-6 text-base text-[#b9adcf]">This author has not published a public story yet.</p>}
      </section>
    </div>
  </main>;
}
