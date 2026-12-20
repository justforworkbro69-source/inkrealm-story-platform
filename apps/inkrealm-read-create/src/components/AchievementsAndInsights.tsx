import { useEffect, useMemo, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { Award, BarChart3, BookOpen, Clock3, Flame, RefreshCw, Star, Target, TrendingUp } from 'lucide-react';
import {
  getReaderAchievements,
  getMyReadingStatistics,
  getAuthorAnalyticsInsights,
  getEditorialOverview,
  listModerationCaseAssignments,
  assignModerationCase,
  listPublicAchievements,
} from '../lib/stories.functions';

type Achievement = Awaited<ReturnType<typeof getReaderAchievements>>['achievements'][number];
type ReadingStats = Awaited<ReturnType<typeof getMyReadingStatistics>>;
type AuthorInsights = Awaited<ReturnType<typeof getAuthorAnalyticsInsights>>;
type EditorialOverview = Awaited<ReturnType<typeof getEditorialOverview>>;
type CaseAssignments = Awaited<ReturnType<typeof listModerationCaseAssignments>>;

const formatDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60);
  return h ? h + 'h ' + m + 'm' : m + 'm';
};

/* ------------------------------------------------------------------ */
/* Reader achievements                                                */
/* ------------------------------------------------------------------ */

export function ReaderAchievementsPanel({ user }: { user: any }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getReaderAchievements>> | null>(null);
  type AchievementCatalogue = Awaited<ReturnType<typeof listPublicAchievements>>;
  const [catalogue, setCatalogue] = useState<AchievementCatalogue>([] as unknown as AchievementCatalogue);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = () => {
    setLoading(true); setError('');
    Promise.all([user ? getReaderAchievements() : Promise.resolve(null), listPublicAchievements()])
      .then(([mine, all]) => { setData(mine); setCatalogue(all); })
      .catch(e => setError(e instanceof Error ? e.message : 'Achievements could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [user?.id]);
  if (!user) return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
    <p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reader Awards</p>
    <h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><Award size={26} className="text-[#e8c879]" /> Achievements</h1>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5a9d5]">Sign in to track your reading achievements. All 12 awards are computed from your real reading, library, rating and community activity.</p>
    <button type="button" onClick={() => loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in to view achievements</button>
    <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalogue.map(a => <article key={a.key} className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-4"><h3 className="font-black text-[#f5efff]">{a.title}</h3><p className="mt-1 text-xs leading-5 text-[#b5a9d5]">{a.description}</p><span className="mt-2 inline-block rounded-full bg-[#2c2350] px-2 py-0.5 text-[12px] font-bold text-[#e8c879]">Goal: {a.goal} {a.unit}</span></article>)}</div>
  </section>;
  return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reader Awards</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><Award size={26} className="text-[#e8c879]" /> Achievements</h1></div>
      <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#6b51b7] px-4 py-2 text-sm font-bold text-[#e8dcff] disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {loading && !data ? <p role="status" className="mt-5 text-sm text-[#d8c8ff]">Calculating your achievements…</p> : data ? <>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Reader level</p><p className="mt-1 text-3xl font-black text-[#e8c879]">Level {data.level}</p><p className="mt-1 text-xs text-[#b5a9d5]">Every 3 achievements unlock a new level</p></div>
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Unlocked</p><p className="mt-1 text-3xl font-black text-[#f8f0ff]">{data.unlockedCount}<span className="text-base text-[#8f82b8]">/{data.totalAchievements}</span></p><p className="mt-1 text-xs text-[#b5a9d5]">Real derived milestones</p></div>
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Reading time tracked</p><p className="mt-1 text-3xl font-black text-[#f8f0ff]">{formatDuration(data.statistics.readingSeconds)}</p><p className="mt-1 text-xs text-[#b5a9d5]">{data.statistics.trackedSessions} sessions recorded</p></div>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.achievements.map(a => <article key={a.key} className={'rounded-2xl border p-4 ' + (a.unlocked ? 'border-[#d8bf76]/70 bg-gradient-to-br from-[#1f1938] to-[#17132e]' : 'border-[#3b2d63] bg-[#15122e]')}>
          <div className="flex items-start justify-between gap-2"><h3 className="font-black text-[#f5efff]">{a.title}</h3><span className={'rounded-full px-2 py-0.5 text-[12px] font-black ' + (a.unlocked ? 'bg-[#e8c879] text-[#20183a]' : 'bg-[#2c2350] text-[#8f82b8]')}>{a.unlocked ? 'UNLOCKED' : a.progress + '/' + a.goal}</span></div>
          <p className="mt-1 text-xs leading-5 text-[#b5a9d5]">{a.description}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#2c2350]"><div className={'h-full rounded-full ' + (a.unlocked ? 'bg-[#e8c879]' : 'bg-[#7049e8]')} style={{ width: a.percent + '%' }} /></div>
          <p className="mt-1 text-right text-[12px] font-bold text-[#8f82b8]">{a.progress}/{a.goal} {a.unit}</p>
        </article>)}
      </div>
      <p className="mt-4 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}</p>
    </> : null}
  </section>;
}

/* ------------------------------------------------------------------ */
/* Reading statistics                                                 */
/* ------------------------------------------------------------------ */

export function ReadingStatisticsPanel({ user }: { user: any }) {
  const [data, setData] = useState<ReadingStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = () => {
    if (!user) return;
    setLoading(true); setError('');
    getMyReadingStatistics().then(setData).catch(e => setError(e instanceof Error ? e.message : 'Statistics could not be loaded.')).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [user?.id]);
  if (!user) return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8"><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reading Journey</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><BarChart3 size={26} className="text-[#e8c879]" /> Reading Statistics</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5a9d5]">Sign in to see a truthful picture of your reading: titles tracked, chapters opened, favourite genres and the time you have spent reading.</p><button type="button" onClick={() => loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in to view your statistics</button></section>;
  const maxDaily = data ? Math.max(1, ...data.daily.map(d => d.sessions + d.opens)) : 1;
  return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reading Journey</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><BarChart3 size={26} className="text-[#e8c879]" /> Reading Statistics</h1></div>
      <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#6b51b7] px-4 py-2 text-sm font-bold text-[#e8dcff] disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {loading && !data ? <p role="status" className="mt-5 text-sm text-[#d8c8ff]">Gathering your reading records…</p> : data ? <>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{ label: 'Stories in progress', value: data.storiesInProgress, Icon: BookOpen }, { label: 'Chapters tracked', value: data.chaptersTracked, Icon: TrendingUp }, { label: 'Library stories', value: data.libraryCount, Icon: Star }, { label: 'Authors followed', value: data.followedAuthors, Icon: Award }].map(item => <article key={item.label} className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="flex items-center gap-2 text-[12px] font-black uppercase tracking-widest text-[#8f82b8]"><item.Icon size={13} /> {item.label}</p><p className="mt-1 text-3xl font-black text-[#f8f0ff]">{item.value.toLocaleString()}</p></article>)}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
          <h2 className="flex items-center gap-2 font-black text-[#f8f0ff]"><Clock3 size={17} className="text-[#e8c879]" /> Last 30 days</h2>
          <p className="mt-1 text-xs text-[#b5a9d5]">{data.totals30d.sessions} tracked sessions · {data.totals30d.completions} completions · {formatDuration(data.totals30d.seconds)} reading · {data.totals30d.opens} recorded chapter opens</p>
          <div className="mt-3 flex h-32 items-end gap-[3px]" role="img" aria-label="Bar chart of tracked sessions and recorded chapter opens over the last 30 days">
            {data.daily.map(d => <div key={d.day} className="flex-1 rounded-t bg-[#2c2350]" title={d.day + ': ' + d.sessions + ' sessions, ' + d.opens + ' opens'} style={{ height: Math.max(3, Math.round(((d.sessions + d.opens) / maxDaily) * 100)) + '%' }} />)}
          </div>
          <div className="mt-1 flex justify-between text-[12px] text-[#8f82b8]"><span>{data.daily[0]?.day}</span><span>{data.daily[data.daily.length - 1]?.day}</span></div>
        </div>
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
          <h2 className="font-black text-[#f8f0ff]">Favourite genres</h2>
          {data.topGenres.length ? <div className="mt-3 space-y-2">{data.topGenres.map(g => { const max = data.topGenres[0]?.count || 1; return <div key={g.genre} className="flex items-center gap-2 text-xs"><span className="w-28 shrink-0 font-bold text-[#b5a9d5]">{g.genre}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-[#2c2350]"><span className="block h-full rounded-full bg-gradient-to-r from-[#7049e8] to-[#e8c879]" style={{ width: Math.round((g.count / max) * 100) + '%' }} /></span><span className="w-6 text-right font-bold text-[#e8c879]">{g.count}</span></div>; })}</div> : <p className="mt-3 text-sm text-[#b5a9d5]">Read a few stories to build your genre profile.</p>}
        </div>
      </div>
      {data.recent.length > 0 && <div className="mt-5">
        <h2 className="font-black text-[#f8f0ff]">Recently tracked</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{data.recent.map(r => <div key={r.chapterId + r.updatedAt} className="flex items-center justify-between gap-3 rounded-xl border border-[#3b2d63] bg-[#111027] p-3"><span className="min-w-0"><span className="block truncate text-sm font-bold text-[#f5efff]">{r.storyTitle}</span><span className="text-[13px] text-[#8f82b8]">Saved position {r.position} · {r.updatedAt ? new Date(r.updatedAt).toLocaleString() : 'time not recorded'}</span></span></div>)}</div>
      </div>}
      <p className="mt-4 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}</p>
    </> : null}
  </section>;
}

/* ------------------------------------------------------------------ */
/* Author advanced insights                                           */
/* ------------------------------------------------------------------ */

export function AuthorInsightsPanel({ user }: { user: any }) {
  const [storyId, setStoryId] = useState('');
  const [data, setData] = useState<AuthorInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = (id = storyId) => {
    if (!user) return;
    setLoading(true); setError('');
    getAuthorAnalyticsInsights({ data: id ? { storyId: id } : {} })
      .then(r => { setData(r); if (r.storyId && !id) setStoryId(r.storyId); })
      .catch(e => setError(e instanceof Error ? e.message : 'Insights could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(storyId); }, [user?.id, storyId]);
  if (!user) return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8"><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Creator Intelligence</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><TrendingUp size={26} className="text-[#e8c879]" /> Advanced Author Insights</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5a9d5]">Sign in to see per-chapter retention, reader drop-off, traffic sources, follower growth and your writing pace.</p><button type="button" onClick={() => loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in to view insights</button></section>;
  return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Creator Intelligence</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><TrendingUp size={26} className="text-[#e8c879]" /> Advanced Author Insights</h1></div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-bold text-[#b5a9d5]">Story<select value={storyId} onChange={e => setStoryId(e.target.value)} className="ml-2 rounded-lg border border-[#49356f] bg-[#1b1737] px-3 py-2 text-xs text-white">{data?.stories.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
        <button type="button" onClick={() => load(storyId)} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#6b51b7] px-4 py-2 text-sm font-bold text-[#e8dcff] disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
    </div>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {loading && !data ? <p role="status" className="mt-5 text-sm text-[#d8c8ff]">Analysing your chapter records…</p> : data?.empty ? <p className="mt-5 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">{data.explanation}</p> : data ? <>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{ label: 'Published chapters', value: data.totals.publishedChapters + '/' + data.totals.chapters }, { label: 'Total words written', value: data.totals.totalWords.toLocaleString() }, { label: 'Avg words / chapter', value: data.totals.averageChapterWords.toLocaleString() }, { label: 'Words per day (since creation)', value: data.totals.wordsPerDay.toLocaleString() }, { label: 'Followers', value: data.totals.followers.toLocaleString() }, { label: 'Favorites', value: data.totals.favorites.toLocaleString() }, { label: 'Ratings', value: data.totals.ratings + (data.totals.ratings ? ' (★ ' + data.totals.averageRating.toFixed(2) + ')' : '') }, { label: 'Recorded opens', value: data.totals.recordedOpens.toLocaleString() }].map(item => <article key={item.label} className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">{item.label}</p><p className="mt-1 text-2xl font-black text-[#f8f0ff]">{item.value}</p></article>)}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
          <h2 className="flex items-center gap-2 font-black text-[#f8f0ff]"><Flame size={17} className="text-[#e8c879]" /> Chapter performance &amp; reader drop-off</h2>
          <p className="mt-1 text-xs text-[#b5a9d5]">Tracked readers and completion rate per chapter, ordered by chapter number.</p>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[420px] text-left text-xs"><thead className="text-[12px] uppercase tracking-wider text-[#8f82b8]"><tr><th className="py-2 pr-2">Ch</th><th className="py-2 pr-2">Title</th><th className="py-2 pr-2 text-right">Opens</th><th className="py-2 pr-2 text-right">Readers</th><th className="py-2 pr-2 text-right">Avg %</th><th className="py-2 text-right">Completion</th></tr></thead><tbody>{data.perChapter.map(c => <tr key={c.id} className="border-t border-[#2a2148]"><td className="py-2 pr-2 font-bold text-[#e8c879]">{c.number}</td><td className="max-w-[140px] truncate py-2 pr-2 font-bold text-[#f5efff]">{c.title}</td><td className="py-2 pr-2 text-right tabular-nums text-[#d8c8ff]">{c.opens}</td><td className="py-2 pr-2 text-right tabular-nums text-[#d8c8ff]">{c.trackedReaders}</td><td className="py-2 pr-2 text-right tabular-nums text-[#d8c8ff]">{c.averageProgress}%</td><td className="py-2 text-right tabular-nums text-[#d8c8ff]">{c.reads ? Math.round((c.completions / c.reads) * 100) : 0}%</td></tr>)}</tbody></table></div>
        </div>
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
            <h2 className="font-black text-[#f8f0ff]">Traffic sources (last 2000 recorded opens)</h2>
            {data.topReferrers.length ? <div className="mt-3 space-y-2">{data.topReferrers.map(r => { const max = data.topReferrers[0]?.count || 1; return <div key={r.source} className="flex items-center gap-2 text-xs"><span className="w-36 shrink-0 truncate font-bold text-[#b5a9d5]">{r.source}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-[#2c2350]"><span className="block h-full rounded-full bg-gradient-to-r from-[#7049e8] to-[#e8c879]" style={{ width: Math.round((r.count / max) * 100) + '%' }} /></span><span className="w-8 text-right font-bold text-[#e8c879]">{r.count}</span></div>; })}</div> : <p className="mt-3 text-xs text-[#b5a9d5]">No referrer data recorded yet. Opens recorded directly from the app show as "Direct / unknown".</p>}
          </div>
          <div className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
            <h2 className="font-black text-[#f8f0ff]">Recorded opens — last 30 days</h2>
            <div className="mt-3 flex h-24 items-end gap-[3px]">{data.dailyOpens.map(d => { const max = Math.max(1, ...data.dailyOpens.map(x => x.opens)); return <div key={d.day} className="flex-1 rounded-t bg-[#7049e8]" title={d.day + ': ' + d.opens + ' opens'} style={{ height: Math.max(3, Math.round((d.opens / max) * 100)) + '%' }} />; })}</div>
            <div className="mt-1 flex justify-between text-[12px] text-[#8f82b8]"><span>{data.dailyOpens[0]?.day}</span><span>{data.dailyOpens[data.dailyOpens.length - 1]?.day}</span></div>
          </div>
        </div>
      </div>
      <p className="mt-4 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}</p>
    </> : null}
  </section>;
}

/* ------------------------------------------------------------------ */
/* Editorial toolkit                                                  */
/* ------------------------------------------------------------------ */

export function EditorialToolkitPanel({ user }: { user: any }) {
  const [data, setData] = useState<EditorialOverview | null>(null);
  const [assignments, setAssignments] = useState<CaseAssignments | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewer, setReviewer] = useState<Record<string, string>>({});
  const load = () => {
    if (!user) return;
    setLoading(true); setError('');
    Promise.all([getEditorialOverview(), listModerationCaseAssignments()])
      .then(([o, a]) => { setData(o); setAssignments(a); })
      .catch(e => setError(e instanceof Error ? e.message : 'Editorial data could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [user?.id]);
  const assign = async (caseId: string) => {
    const target = reviewer[caseId];
    if (!target) { setNotice('Choose a reviewer first.'); return; }
    setBusy(caseId); setNotice(''); setError('');
    try {
      const result = await assignModerationCase({ data: { caseId, reviewerUserId: target, note: '' } });
      setNotice('Case assigned to ' + result.reviewerRole + ' reviewer.');
      load();
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Assignment failed.'); } finally { setBusy(''); }
  };
  if (!user) return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8"><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Staff workspace</p><h1 className="mt-1 text-3xl font-black text-[#f8f0ff]">Editorial Toolkit</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5a9d5]">Sign in with an appointed staff account to review submissions, balance the queue and track editorial turnaround.</p></section>;
  return <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Editorial Tooling</p><h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-[#f8f0ff]"><Target size={26} className="text-[#e8c879]" /> Editorial Toolkit</h1><p className="mt-1 max-w-2xl text-xs leading-5 text-[#b5a9d5]">Submissions awaiting a decision, reviewer assignment, decision counts and turnaround — computed from live moderation records.</p></div>
      <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#6b51b7] px-4 py-2 text-sm font-bold text-[#e8dcff] disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {notice && <p role="status" className="mt-3 rounded-xl border border-[#49356f] bg-[#1c1735] p-3 text-sm text-[#e8dcff]">{notice}</p>}
    {loading && !data ? <p role="status" className="mt-5 text-sm text-[#d8c8ff]">Loading editorial queue…</p> : data ? <>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Awaiting decision</p><p className="mt-1 text-3xl font-black text-[#f8f0ff]">{data.pendingCount}</p></article>
        <article className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Approved</p><p className="mt-1 text-3xl font-black text-[#34d399]">{data.decisionCounts.approved}</p></article>
        <article className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Rejected</p><p className="mt-1 text-3xl font-black text-[#fb7185]">{data.decisionCounts.rejected}</p></article>
        <article className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4"><p className="text-[12px] font-black uppercase tracking-widest text-[#8f82b8]">Avg turnaround</p><p className="mt-1 text-3xl font-black text-[#e8c879]">{data.averageTurnaroundHours === null ? '—' : data.averageTurnaroundHours + 'h'}</p></article>
      </div>
      <h2 className="mt-6 font-black text-[#f8f0ff]">Pending submissions</h2>
      {data.pending.length ? <div className="mt-3 space-y-3">{data.pending.map(p => <article key={p.storyId} className="rounded-2xl border border-[#3b2d63] bg-[#111027] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-black text-[#f5efff]">{p.title}</h3>
            <p className="text-xs text-[#b5a9d5]">{p.author} · {p.status} · {p.genres.join(', ') || 'No genres set'} · {p.audienceRating}</p>
            <p className="mt-1 text-[13px] text-[#8f82b8]">First chapter: “{p.firstChapterTitle}” · {p.firstChapterWords.toLocaleString()} words</p>
            {p.firstChapterExcerpt && <p className="mt-2 line-clamp-2 max-w-3xl text-xs italic leading-5 text-[#b5a9d5]">{p.firstChapterExcerpt}</p>}
            {p.contentWarnings.length > 0 && <p className="mt-1 text-[13px] font-bold text-[#e8c879]">Content notices: {p.contentWarnings.join(', ')}</p>}
          </div>
          {p.cover && <img src={p.cover} alt={p.title + ' cover'} className="h-24 w-16 rounded-lg object-cover" />}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label={'Assign reviewer for ' + p.title} value={reviewer[p.storyId] || ''} onChange={e => setReviewer(v => ({ ...v, [p.storyId]: e.target.value }))} className="rounded-lg border border-[#49356f] bg-[#1b1737] px-3 py-2 text-xs text-white"><option value="">Choose reviewer…</option>{assignments?.staff.map(s => <option key={s.userId} value={s.userId}>{s.name} · {s.role}</option>)}</select>
          <button type="button" disabled={busy === p.storyId || !reviewer[p.storyId]} onClick={() => assign(p.storyId)} className="rounded-lg bg-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-white disabled:opacity-40">{busy === p.storyId ? 'Assigning…' : 'Assign case'}</button>
        </div>
      </article>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">No submissions are waiting for editorial review right now.</p>}
      <h2 className="mt-6 font-black text-[#f8f0ff]">Open cases &amp; queue age</h2>
      {assignments && assignments.cases.length ? <div className="mt-3 overflow-x-auto rounded-2xl border border-[#3b2d63]"><table className="w-full min-w-[640px] text-left text-xs"><thead className="bg-[#1b1737] text-[12px] uppercase tracking-wider text-[#8f82b8]"><tr><th className="p-3">Case</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3 text-right">Age</th><th className="p-3">Assigned to</th></tr></thead><tbody>{assignments.cases.map(c => <tr key={c.caseId} className="border-t border-[#2a2148]"><td className="p-3 font-bold text-[#f5efff]">{c.targetType} · {c.targetId.slice(0, 10)}…</td><td className="p-3 text-[#b5a9d5]">{c.caseType}</td><td className="p-3 text-[#b5a9d5]">{c.status}</td><td className="p-3 text-right tabular-nums text-[#e8c879]">{c.ageHours}h</td><td className="p-3 text-[#b5a9d5]">{c.assignedReviewerName || 'Unassigned'}</td></tr>)}</tbody></table></div> : <p className="mt-3 rounded-xl border border-dashed border-[#49356f] p-6 text-sm text-[#b2a8ca]">No open moderation cases.</p>}
      <p className="mt-4 text-[13px] leading-5 text-[#8f82b8]">{data.explanation}</p>
    </> : null}
  </section>;
}

/** Small achievement progress ribbon reused on the profile page. */
export function ReaderLevelRibbon({ user, onOpen }: { user: any; onOpen: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getReaderAchievements>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    getReaderAchievements().then(setData).catch(e => setError(e instanceof Error ? e.message : ''));
  }, [user?.id]);
  const next = useMemo(() => data?.achievements.filter(a => !a.unlocked).sort((a, b) => b.percent - a.percent)[0], [data]);
  if (!user || error || !data) return null;
  return <button type="button" onClick={onOpen} className="flex w-full flex-wrap items-center gap-3 rounded-2xl border border-[#3b2d63] bg-[#15122e] p-4 text-left transition hover:border-[#d8bf76]">
    <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-[#7049e8] to-[#e8c879] text-lg font-black text-[#17132e]">{data.level}</span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-black text-[#f5efff]">Reader Level {data.level} · {data.unlockedCount}/{data.totalAchievements} achievements</span><span className="block truncate text-xs text-[#b5a9d5]">{next ? 'Next: ' + next.title + ' (' + next.progress + '/' + next.goal + ' ' + next.unit + ')' : 'All achievements unlocked — remarkable reading!'}</span></span>
    <span className="text-xs font-extrabold text-[#e8c879]">View achievements →</span>
  </button>;
}
