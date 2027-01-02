import { useEffect, useState } from 'react';
import { BookOpen, Flame, Sparkles, Trophy, Star, Users } from 'lucide-react';
import {
  getPersonalisedRecommendations,
  getTrendingStories,
  getFeaturedAuthors,
  getAuthorReputationProfile,
} from '../lib/stories.functions';

type RecItem = Awaited<ReturnType<typeof getPersonalisedRecommendations>>['items'][number];
type TrendingItem = Awaited<ReturnType<typeof getTrendingStories>>['items'][number];
type FeaturedAuthor = Awaited<ReturnType<typeof getFeaturedAuthors>>['authors'][number];

/** Story card used by the innovation shelves; matches the public catalogue card shape. */
function DiscoveryCard({ story, badge, onOpen }: { story: { id: string; title: string; author: string; cover: string | null; rating: number; chapterCount: number; genres: string[]; opens?: number }; badge?: string; onOpen: (id: string) => void }) {
  return <button type="button" onClick={() => onOpen(story.id)} className="group flex w-full gap-3 rounded-2xl border border-[#3b2d63] bg-[#15122e] p-3 text-left transition hover:border-[#cfcbe0] hover:bg-[#1d183c]">
    <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-[#3b2d63] bg-gradient-to-br from-[#34216e] to-[#8f88aa]">
      {story.cover ? <img src={story.cover} alt={story.title + ' cover'} className="absolute inset-0 h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-[#f5efff]"><BookOpen size={22} /></span>}
    </div>
    <div className="min-w-0 flex-1">
      {badge && <span className="mb-1 inline-block rounded-full bg-[#2c2350] px-2 py-0.5 text-sm font-black uppercase tracking-wide text-[#dedbea]">{badge}</span>}
      <div className="line-clamp-2 text-sm font-extrabold text-[#f5efff]">{story.title}</div>
      <div className="mt-0.5 truncate text-sm text-[#b5a9d5]">{story.author}</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-[#dedbea]">
        <span>★ {Number(story.rating || 0).toFixed(1)}</span>
        <span className="text-[#8f82b8]">·</span>
        <span>{story.chapterCount} ch</span>
        {typeof story.opens === 'number' && <><span className="text-[#8f82b8]">·</span><span>{story.opens.toLocaleString()} opens</span></>}
      </div>
      {story.genres?.length > 0 && <div className="mt-2 line-clamp-1 text-sm text-[#8f82b8]">{story.genres.slice(0, 3).join(' · ')}</div>}
    </div>
  </button>;
}

/**
 * Personalised recommendations shelf. Renders its own loading, empty and error
 * states and discloses exactly which signals produced each recommendation.
 */
export function PersonalisedForYouPanel({ user, onOpen, fallbackStories }: { user: any; onOpen: (storyId: string) => void; fallbackStories: { id: string; title: string; author: string; cover: string | null; rating: number; chapterCount: number; genres: string[]; opens?: number }[] }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getPersonalisedRecommendations>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    let alive = true;
    setLoading(true); setError('');
    getPersonalisedRecommendations()
      .then(result => { if (alive) setData(result); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Recommendations could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user?.id]);
  if (!user) return null;
  return <section className="rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[12px] font-black uppercase tracking-[.2em] text-[#cfcbe0]">Server-computed recommendations</p>
        <h2 className="mt-1 text-xl font-black text-[#f8f0ff]">Picked for you</h2>
      </div>
      {data?.hasHistory && <span className="rounded-full border border-[#49356f] px-3 py-1 text-xs font-bold text-[#e8dcff]">Based on {data.seedStoryCount} {data.seedStoryCount === 1 ? 'story' : 'stories'} in your activity</span>}
    </header>
    {loading && !data ? <p role="status" className="mt-4 text-sm text-[#d8c8ff]">Reading your library and history…</p>
      : error ? <div role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}<button type="button" onClick={() => { setData(null); setError(''); setLoading(true); getPersonalisedRecommendations().then(setData).catch(e => setError(e instanceof Error ? e.message : 'Recommendations could not be loaded.')).finally(() => setLoading(false)); }} className="ml-3 rounded-lg border border-red-300/50 px-3 py-1 font-bold">Retry</button></div>
      : data ? <>
        {data.topGenres.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-[#b2a8ca]">Your strongest genres:</span>{data.topGenres.map(g => <span key={g.genre} className="rounded-full bg-[#2c2350] px-2.5 py-1 text-[13px] font-bold text-[#e8dcff]">{g.genre}</span>)}</div>}
        {data.items.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.items.map(item => <DiscoveryCard key={item.id} story={item} badge={item.reason} onOpen={onOpen} />)}</div>
          : <div className="mt-4 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">Nothing new to recommend yet — {data.hasHistory ? 'you have already explored every matching story.' : 'save stories or read chapters to build your interest profile.'} Browse the public shelves below to get started.</div>}
        <p className="mt-3 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}</p>
      </> : fallbackStories.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{fallbackStories.slice(0, 6).map(s => <DiscoveryCard key={s.id} story={s} onOpen={onOpen} />)}</div> : null}
  </section>;
}

/** Trending shelf ranked by verified recent activity from the server. */
export function TrendingLeadersPanel({ onOpen, windowLabel = '7d' }: { onOpen: (storyId: string) => void; windowLabel?: '24h' | '7d' | '30d' }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getTrendingStories>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [win, setWin] = useState<'24h' | '7d' | '30d'>(windowLabel);
  const load = (w: '24h' | '7d' | '30d') => {
    setLoading(true); setError('');
    getTrendingStories({ data: { window: w, limit: 12 } })
      .then(r => setData(r))
      .catch(e => setError(e instanceof Error ? e.message : 'Trending stories could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(win); }, [win]);
  return <section className="rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#cfcbe0]">Genuine reader momentum</p><h2 className="mt-1 flex items-center gap-2 text-xl font-black text-[#f8f0ff]"><Flame size={19} className="text-[#dedbea]" /> Trending Now</h2></div>
      <div role="group" aria-label="Trending window" className="flex gap-1 rounded-xl border border-[#49356f] p-1">{(['24h', '7d', '30d'] as const).map(w => <button key={w} type="button" onClick={() => setWin(w)} aria-pressed={win === w} className={'rounded-lg px-3 py-1.5 text-xs font-bold ' + (win === w ? 'bg-[#5D3FD3] text-white' : 'text-[#d8c8ff] hover:bg-[#1d183c]')}>{w === '24h' ? '24 hours' : w === '7d' ? '7 days' : '30 days'}</button>)}</div>
    </header>
    {loading ? <p role="status" className="mt-4 text-sm text-[#d8c8ff]">Measuring recent reader activity…</p>
      : error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>
      : data && data.items.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.items.map((item, index) => <DiscoveryCard key={item.id} story={{ ...item, opens: item.momentum.opens }} badge={'#' + (index + 1) + ' · ' + item.momentum.opens + ' opens · ' + item.momentum.follows + ' new follows'} onOpen={onOpen} />)}</div>
      : <div className="mt-4 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">No verified activity has been recorded in the last {win === '24h' ? '24 hours' : win === '7d' ? '7 days' : '30 days'}. Trending fills in as readers open chapters and follow stories.</div>}
    {data && <p className="mt-3 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}{data.generatedAt && ' Updated ' + new Date(data.generatedAt).toLocaleString() + '.'}</p>}
  </section>;
}

/** Featured authors shelf with per-author signal disclosure. */
export function FeaturedAuthorsPanel({ onSelectAuthor }: { onSelectAuthor: (authorId: string) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getFeaturedAuthors>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    getFeaturedAuthors({ data: { limit: 8 } })
      .then(r => { if (alive) setData(r); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Featured authors could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  if (loading) return <section className="rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6"><p role="status" className="text-sm text-[#d8c8ff]">Finding featured authors…</p></section>;
  if (error) return <section className="rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6"><p role="alert" className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p></section>;
  if (!data || !data.authors.length) return <section className="rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6"><h2 className="flex items-center gap-2 text-2xl font-black text-[#f8f0ff]"><Trophy size={19} className="text-[#dedbea]" /> Featured Authors</h2><p className="mt-3 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">Featured authors appear once stories are published and readers begin rating and opening chapters.</p></section>;
  return <section className="inkrealm-profile-surface rounded-2xl border border-[#34275d] bg-[#111027] p-4 md:p-6">
    <header><p className="text-sm font-black uppercase tracking-[.2em] text-[#cfcbe0]">Reader-powered recognition</p><h2 className="mt-1 flex items-center gap-2 text-2xl font-black text-[#f8f0ff]"><Trophy size={19} className="text-[#dedbea]" /> Featured Authors</h2><p className="mt-1 max-w-3xl text-sm leading-5 text-[#b2a8ca]">Ranked by reader ratings, recorded chapter opens, followers and chapter output — never editorial payment.</p></header>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {data.authors.map((author, index) => <article key={author.authorId} className="flex flex-col rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border border-[#6b51b7] bg-[#211b3b] text-2xl font-black text-[#dedbea]">{author.image ? <img src={author.image} alt={author.name + ' portrait'} className="h-full w-full object-cover" /> : author.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-full bg-[#2c2350] px-2 py-0.5 text-sm font-black text-[#dedbea]">#{index + 1}</span><h3 className="truncate text-lg font-black text-[#f5efff]">{author.name}</h3></div><p className="mt-1 text-sm font-bold text-[#dedbea]">★ {author.averageRating.toFixed(1)} · {author.followers} followers</p></div>
        </div>
        <p className="mt-2 line-clamp-2 min-h-[2.4rem] text-sm leading-5 text-[#b5a9d5]">{author.bio || author.publishedStories + ' published ' + (author.publishedStories === 1 ? 'story' : 'stories') + ' · ' + author.totalChapters + ' chapters'}</p>
        <div className="mt-2 flex flex-wrap gap-1">{author.stories.slice(0, 2).map(s => <span key={s.id} className="line-clamp-1 max-w-full rounded-lg bg-[#211b3b] px-3 py-1.5 text-sm font-bold text-[#d8c8ff]">{s.title}</span>)}</div>
        <button type="button" onClick={() => onSelectAuthor(author.authorId)} className="mt-auto pt-4 rounded-xl border border-[#49356f] px-4 py-2.5 text-left text-sm font-extrabold hover:bg-[#211b3b] text-[#dedbea] hover:underline">View author profile →</button>
      </article>)}
    </div>
    <p className="mt-3 text-sm leading-5 text-[#8f82b8]">{data.explanation}</p>
  </section>;
}

/** Full public author profile page: reputation breakdown, stats, ratings and published stories. */
export function AuthorProfileView({ authorId, onOpenStory, onBack }: { authorId: string; onOpenStory: (storyId: string) => void; onBack?: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getAuthorReputationProfile>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = () => {
    setLoading(true); setError('');
    getAuthorReputationProfile({ data: { authorId } })
      .then(setData)
      .catch(e => setError(e instanceof Error ? e.message : 'Author profile could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { if (authorId) load(); }, [authorId]);
  if (loading && !data) return <section className="rounded-3xl border border-[#3b2d63] bg-[#15122e] p-8"><p role="status" className="text-base font-bold text-[#d8c8ff]">Loading author profile…</p></section>;
  if (error) return <section className="rounded-3xl border border-[#3b2d63] bg-[#15122e] p-8"><p role="alert" className="rounded-xl border border-red-400/40 bg-red-950/30 p-4 text-base text-red-200">{error}</p><button type="button" onClick={load} className="mt-4 rounded-xl border border-[#6b51b7] px-5 py-3 text-base font-extrabold text-[#e8dcff]">Retry</button>{onBack && <button type="button" onClick={onBack} className="ml-2 mt-4 rounded-xl border border-[#49356f] px-5 py-3 text-base font-bold text-[#d8c8ff]">Back</button>}</section>;
  if (!data) return null;
  const maxDist = Math.max(1, ...data.ratingDistribution.map(r => r.count));
  const headlineStats = [
    { label: 'Published stories', value: data.stats.publishedStories.toLocaleString() },
    { label: 'Chapters', value: data.stats.publishedChapters.toLocaleString() },
    { label: 'Followers', value: data.stats.followers.toLocaleString() },
    { label: 'Reader rating', value: data.stats.ratingsCount ? '★ ' + data.stats.ratingAverage.toFixed(2) : 'New' },
  ];
  return <section className="inkrealm-profile-surface space-y-6 rounded-3xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-10">
    {onBack && <button type="button" onClick={onBack} className="rounded-xl border border-[#49356f] px-4 py-2.5 text-base font-bold text-[#d8c8ff]">← Back</button>}
    <header className="relative overflow-hidden rounded-3xl border border-[#49356f] bg-gradient-to-br from-[#231b4d] via-[#191436] to-[#111027] p-6 sm:p-9">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <span className="grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-[#a783e6]/70 bg-[#211b3b] text-5xl font-black text-[#f8f0ff] shadow-xl">{data.image ? <img src={data.image} alt={data.name + ' portrait'} className="h-full w-full object-cover" /> : data.name.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black uppercase tracking-[.2em] text-[#cfcbe0]">INKREALM Author Profile</p>
          <h1 className="mt-2 text-4xl font-black text-[#f8f0ff] sm:text-5xl">{data.name}</h1>
          <p className="mt-2 text-base font-bold text-[#dedbea]">{data.tier} · {data.stats.publishedStories} published {data.stats.publishedStories === 1 ? 'story' : 'stories'} · {data.stats.publishedChapters} chapters</p>
          <p className="mt-4 max-w-3xl whitespace-pre-wrap text-base leading-8 text-[#e8dcff]">{data.bio || 'This author has not added a public biography yet.'}</p>
        </div>
        <div className="shrink-0 rounded-2xl border border-[#cfcbe0]/50 bg-[#1b1638] px-6 py-5 text-center shadow-lg">
          <div className="text-sm font-black uppercase tracking-widest text-[#b5a9d5]">Reputation</div>
          <div className="mt-1 text-5xl font-black text-[#f8f0ff]">{data.reputationScore.toFixed(1)}</div>
          <div className="mt-1 text-sm font-extrabold uppercase tracking-wide text-[#cfcbe0]">out of 100</div>
        </div>
      </div>
    </header>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{headlineStats.map(s => <div key={s.label} className="rounded-2xl border border-[#3b2d63] bg-[#111027] px-5 py-4"><div className="text-3xl font-black text-[#f8f0ff]">{s.value}</div><div className="mt-1 text-sm font-bold text-[#b5a9d5]">{s.label}</div></div>)}</div>
    <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-5 sm:p-6">
        <h2 className="text-xl font-black text-[#f8f0ff]">Reputation breakdown</h2>
        <p className="mt-1 text-sm text-[#b5a9d5]">Each signal contributes its weight to the 0–100 score.</p>
        <div className="mt-4 space-y-3">{data.breakdown.map(b => <div key={b.key} className="flex items-center gap-3 text-sm"><span className="w-28 shrink-0 font-bold capitalize text-[#dedbea]">{b.key}</span><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#2c2350]"><span className="block h-full rounded-full bg-gradient-to-r from-[#7049e8] to-[#dedbea]" style={{ width: b.value + '%' }} /></span><span className="w-24 text-right font-extrabold text-[#f8f0ff]">{b.value}% × {b.weight}%</span></div>)}</div>
        <p className="mt-4 text-sm leading-6 text-[#b5a9d5]">{data.explanation}</p>
      </div>
      <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-5 sm:p-6">
        <h2 className="text-xl font-black text-[#f8f0ff]">Reader ratings</h2>
        {data.stats.ratingsCount ? <>
          <p className="mt-2 text-base font-extrabold text-[#f8f0ff]">★ {data.stats.ratingAverage.toFixed(2)} average from {data.stats.ratingsCount} {data.stats.ratingsCount === 1 ? 'rating' : 'ratings'}</p>
          <div className="mt-4 space-y-2">{[5, 4, 3, 2, 1].map(stars => { const row = data.ratingDistribution.find(r => r.stars === stars); return <div key={stars} className="flex items-center gap-3 text-sm"><span className="w-12 font-extrabold text-[#dedbea]">{stars} ★</span><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#2c2350]"><span className="block h-full rounded-full bg-[#dedbea]" style={{ width: Math.round(((row?.count || 0) / maxDist) * 100) + '%' }} /></span><span className="w-8 text-right font-extrabold text-[#f8f0ff]">{row?.count || 0}</span></div>; })}</div>
        </> : <p className="mt-3 text-base text-[#b5a9d5]">No reader ratings recorded yet.</p>}
        <h2 className="mt-6 text-xl font-black text-[#f8f0ff]">At a glance</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#1b1737] p-4"><div className="text-sm font-bold text-[#b5a9d5]">Chapter opens</div><div className="mt-1 text-2xl font-black text-[#f8f0ff]">{data.stats.totalChapterOpens.toLocaleString()}</div></div>
          <div className="rounded-xl bg-[#1b1737] p-4"><div className="text-sm font-bold text-[#b5a9d5]">Completed stories</div><div className="mt-1 text-2xl font-black text-[#f8f0ff]">{data.stats.completedStories}</div></div>
          <div className="rounded-xl bg-[#1b1737] p-4"><div className="text-sm font-bold text-[#b5a9d5]">Longest story</div><div className="mt-1 text-2xl font-black text-[#f8f0ff]">{data.stats.longestStoryChapters} ch</div></div>
          <div className="rounded-xl bg-[#1b1737] p-4"><div className="text-sm font-bold text-[#b5a9d5]">Top genre</div><div className="mt-1 text-2xl font-black text-[#f8f0ff]">{data.topGenres[0]?.genre || '—'}</div></div>
        </div>
      </div>
    </div>
    <div>
      <h2 className="text-2xl font-black text-[#f8f0ff]">Published Stories</h2>
      {data.stories.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.stories.map(story => <DiscoveryCard key={story.id} story={{ id: story.id, title: story.title, author: data.name, cover: story.cover, rating: story.rating, chapterCount: story.chapterCount, genres: story.genres, opens: story.opens }} onOpen={onOpenStory} />)}</div>
        : <p className="mt-4 rounded-xl border border-dashed border-[#49356f] p-6 text-base text-[#b5a9d5]">This author has not published a public story yet.</p>}
    </div>
  </section>;
}

/** Compact public author reputation card embedded on story pages. */
export function AuthorReputationCard({ authorId, onSelectAuthor }: { authorId: string; onSelectAuthor?: (authorId: string) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getAuthorReputationProfile>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!authorId) return;
    let alive = true; setLoading(true); setError('');
    getAuthorReputationProfile({ data: { authorId } })
      .then(r => { if (alive) setData(r); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Author profile could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [authorId]);
  if (!authorId) return null;
  if (loading) return <div className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-4"><p role="status" className="text-sm font-bold text-[#d8c8ff]">Loading author reputation…</p></div>;
  if (error) return <div className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-4"><p role="alert" className="text-sm text-red-200">{error}</p></div>;
  if (!data) return null;
  return <div className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-4">
    <div className="flex flex-wrap items-center gap-3">
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border border-[#6b51b7] bg-[#211b3b] font-black text-[#dedbea]">{data.image ? <img src={data.image} alt={data.name + ' portrait'} className="h-full w-full object-cover" /> : data.name.slice(0, 1).toUpperCase()}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-black uppercase tracking-[.12em] text-[#cfcbe0]">Author reputation</p><p className="truncate text-base font-black text-[#f5efff]">{data.name}</p></div>
      <div className="text-right"><div className="text-2xl font-black text-[#f8f0ff]">{data.reputationScore.toFixed(1)}<span className="text-sm text-[#b5a9d5]">/100</span></div><div className="text-sm font-bold uppercase tracking-wide text-[#cfcbe0]">{data.tier}</div></div>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      <div className="rounded-xl bg-[#211b3b] p-3"><div className="text-sm font-bold text-[#b5a9d5]">Stories</div><div className="font-black text-[#f5efff]">{data.stats.publishedStories}</div></div>
      <div className="rounded-xl bg-[#211b3b] p-3"><div className="text-sm font-bold text-[#b5a9d5]">Chapters</div><div className="font-black text-[#f5efff]">{data.stats.publishedChapters}</div></div>
      <div className="rounded-xl bg-[#211b3b] p-3"><div className="text-sm font-bold text-[#b5a9d5]">Followers</div><div className="font-black text-[#f5efff]">{data.stats.followers}</div></div>
      <div className="rounded-xl bg-[#211b3b] p-3"><div className="text-sm font-bold text-[#b5a9d5]">Avg rating</div><div className="font-black text-[#f5efff]">★ {data.stats.ratingAverage.toFixed(2)}</div></div>
    </div>
    <div className="mt-3 space-y-1.5">{data.breakdown.map(b => <div key={b.key} className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0 font-bold capitalize text-[#b5a9d5]">{b.key}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2c2350]"><span className="block h-full rounded-full bg-gradient-to-r from-[#7049e8] to-[#dedbea]" style={{ width: b.value + '%' }} /></span><span className="w-16 text-right font-bold text-[#dedbea]">{b.value}% × {b.weight}%</span></div>)}</div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="max-w-md text-sm leading-6 text-[#b5a9d5]">{data.explanation}</p>
      {onSelectAuthor && <button type="button" onClick={() => onSelectAuthor(data.id)} className="rounded-xl border border-[#cfcbe0] px-4 py-2.5 text-sm font-extrabold text-[#dedbea]">Full author profile →</button>}
    </div>
  </div>;
}

/** Compact "why this story" signal used on the For You page. */
export function RecommendationLegend() {
  return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#3b2d63] bg-[#15122e] p-3 text-[13px] text-[#b5a9d5]">
    <span className="inline-flex items-center gap-1 font-bold text-[#dedbea]"><Sparkles size={13} /> How it works</span>
    <span>Genre &amp; tag match with your activity</span><span>·</span>
    <span>Authors you follow</span><span>·</span>
    <span>Reader ratings</span><span>·</span>
    <span>7-day chapter-open momentum</span><span>·</span>
    <span>Publication freshness</span>
  </div>;
}

export { Users as FeaturedAuthorsIcon, Star as StarsIcon };
