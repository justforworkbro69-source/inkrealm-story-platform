import { createFileRoute, Link } from '@tanstack/react-router';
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
  return <main className="min-h-screen bg-[#100e22] px-4 py-8 text-[#f8f0ff]">
    <div className="mx-auto max-w-5xl">
      <Link to="/" className="text-sm font-bold text-[#e8c879]">← INKREALM home</Link>
      <section className="mt-5 flex flex-col gap-5 rounded-2xl border border-[#49356f] bg-[#17132e] p-6 sm:flex-row sm:items-center">
        <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full border border-[#6b51b7] bg-[#211b3b] text-3xl font-black text-[#e8c879]">{author.image?<img src={author.image} alt={author.name} className="h-full w-full object-cover"/>:author.name.slice(0,1).toUpperCase()}</div>
        <div><p className="text-xs font-black uppercase tracking-[.18em] text-[#d8bf76]">INKREALM Author</p><h1 className="mt-1 text-3xl font-black">{author.name}</h1><p className="mt-2 max-w-3xl whitespace-pre-wrap leading-7 text-[#c9bedb]">{author.bio || 'This author has not added a public biography yet.'}</p><p className="mt-3 text-xs font-bold text-[#e8c879]">{author.stories.length} published {author.stories.length===1?'story':'stories'}</p></div>
      </section>
      <section className="mt-7"><h2 className="text-xl font-black">Published Stories</h2>
        {author.stories.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{author.stories.map(story=><Link key={story.id} to="/story/$storyId" params={{storyId:story.id}} className="overflow-hidden rounded-xl border border-[#49356f] bg-[#17132e] transition hover:border-[#d8bf76]"><div className="aspect-[2/3] max-h-72 bg-[#0d0b1c]">{story.cover?<img src={story.cover} alt={story.title+' cover'} className="h-full w-full object-contain"/>:<div className="grid h-full place-items-center p-5 text-center font-serif text-xl">{story.title}</div>}</div><div className="p-4"><h3 className="font-black">{story.title}</h3><p className="mt-2 line-clamp-3 text-sm leading-6 text-[#b9adcf]">{story.synopsis}</p><p className="mt-3 text-xs font-bold text-[#e8c879]">★ {Number(story.rating).toFixed(1)} · {story.chapterCount} chapters · {story.status}</p></div></Link>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b9adcf]">This author has not published a public story yet.</p>}
      </section>
    </div>
  </main>;
}
