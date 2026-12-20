import { useEffect, useMemo, useState } from 'react';
import { BookOpen, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { listAdminApprovedStories, publishAdminApprovedStory, setStoryHomepageRecommendation } from '../lib/stories.functions';

type ApprovedRow = Awaited<ReturnType<typeof listAdminApprovedStories>>[number];

const n = (value: number) => Number(value ?? 0).toLocaleString();

export default function ApprovedStoriesPanel() {
  const [rows, setRows] = useState<ApprovedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [lastPublishedId, setLastPublishedId] = useState('');
  const [recommendSection, setRecommendSection] = useState<'Discover Stories' | 'Published Stories' | 'Trending Now' | 'Top Rated' | 'New Voices' | 'Fresh Stories' | 'Upcoming Releases' | 'Most Read in INKREALM' | 'Recently Updated'>('Discover Stories');
  const [lastRecommendedId, setLastRecommendedId] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await listAdminApprovedStories());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approved stories awaiting release could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(row =>
      !q ||
      row.storyId.toLowerCase().includes(q) ||
      row.title.toLowerCase().includes(q) ||
      row.author.toLowerCase().includes(q)
    );
  }, [rows, query]);

  const publish = async (row: ApprovedRow) => {
    if (!row.ready) return;
    if (!window.confirm(`Publish “${row.title}” and its first chapter “${row.firstChapterTitle}” to the public INKREALM reader catalogue?`)) return;
    setBusyId(row.id);
    setError('');
    setMessage('');
    try {
      const result = await publishAdminApprovedStory({ data: { storyId: row.id } });
      if (!result.published || !result.storyPublished || !result.firstChapterPublished) {
        throw new Error('The database did not confirm the story and first chapter as Published. Refresh and check their status before trying again.');
      }
      setLastPublishedId(row.id);
      setMessage(`Published “${row.title}”. Story and first chapter are now live in the reader catalogue.`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The approved story could not be published.');
    } finally {
      setBusyId('');
    }
  };

  const recommend = async (row: ApprovedRow) => {
    if (!row.ready) return;
    if (!window.confirm(`Publish and recommend “${row.title}” in the homepage section “${recommendSection}”?`)) return;
    setBusyId(row.id);
    setError('');
    setMessage('');
    try {
      const published = await publishAdminApprovedStory({ data: { storyId: row.id } });
      if (!published.published) throw new Error('The database did not confirm publication, so the story was not recommended.');
      const result = await setStoryHomepageRecommendation({ data: { storyId: row.id, section: recommendSection, recommended: true } });
      setLastPublishedId(row.id);
      setLastRecommendedId(row.id);
      setMessage(`Published and recommended “${row.title}” in ${recommendSection}.`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The approved story could not be published and recommended.');
    } finally {
      setBusyId('');
    }
  };

  return <section className="space-y-4 text-[#e8eaf2]">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[12px] font-black uppercase tracking-[.18em] text-[#d8bf76]">Editorial release · Approved stories</p>
        <h2 className="mt-1 text-xl font-black text-white">Approved stories awaiting publication</h2>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-[#9ca5ba]">Submissions approved through the moderation queue publish automatically. This page lists any story still in the Approved state (for example after an interrupted release) so an Owner, Co-owner or Admin can complete publication. A story can only be published together with its approved first chapter.</p>
      </div>
      <div className="flex items-center gap-2">
        <span className="rounded-lg border border-[#343847] px-3 py-2 text-xs text-[#c4ccdc]">{n(filtered.length)} awaiting release</span>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-[#41495c] px-3 py-2 text-xs font-bold hover:bg-[#252b37] disabled:opacity-40"><RefreshCw size={14} /> Refresh</button>
      </div>
    </header>
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#292d3a] bg-[#171a21] p-3">
      <label className="relative min-w-[220px] flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#818ba2]" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search Story ID, title or author" className="w-full rounded-lg border border-[#343847] bg-[#10131a] py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-[#d8bf76]" /></label>
      <label className="text-xs font-bold text-[#9ca5ba]">Recommend section<select value={recommendSection} onChange={e => setRecommendSection(e.target.value as typeof recommendSection)} className="ml-2 rounded-lg border border-[#343847] bg-[#10131a] px-3 py-2 text-sm text-white outline-none focus:border-[#d8bf76]">{(['Discover Stories','Published Stories','Trending Now','Top Rated','New Voices','Fresh Stories','Upcoming Releases','Most Read in INKREALM','Recently Updated'] as const).map(section => <option key={section} value={section}>{section}</option>)}</select></label>
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-[#3f6b52] bg-[#12261c] p-3 text-sm text-emerald-200">{message}</p>}
    {loading ? <p role="status" className="p-8 text-center text-sm text-[#aab2c5]">Loading approved stories awaiting release…</p> : filtered.length ? <div className="overflow-x-auto rounded-xl border border-[#343847] bg-[#11141b]">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead className="bg-[#202431] text-[#dce2f0]"><tr>
          <th className="px-3 py-3">Story</th><th className="px-3 py-3">Story ID</th><th className="px-3 py-3">Author</th><th className="px-3 py-3">First chapter</th><th className="px-3 py-3">Chapter status</th><th className="px-3 py-3">Words</th><th className="px-3 py-3">Release</th>
        </tr></thead>
        <tbody>{filtered.map(row => <tr key={row.id} className="border-t border-[#303747] align-middle">
          <td className="px-3 py-3"><div className="flex items-center gap-3">{row.cover ? <img src={row.cover} alt={row.title + ' cover'} className="h-16 w-11 rounded object-cover" /> : <span className="grid h-16 w-11 place-items-center rounded border border-dashed border-[#3a4254] text-[11px] text-[#7d879c]">No cover</span>}<span className="font-bold text-white">{row.title}</span></div></td>
          <td className="px-3 py-3 font-mono text-[#c9d2e3]">{row.storyId || 'ID pending'}</td>
          <td className="px-3 py-3 text-[#c9d2e3]">{row.author}</td>
          <td className="px-3 py-3 text-[#c9d2e3]">{row.firstChapterTitle}</td>
          <td className="px-3 py-3"><span className="rounded-full bg-[#242b3a] px-2.5 py-1 text-[12px] font-bold text-[#d5dcec]">{row.firstChapterStatus}</span></td>
          <td className="px-3 py-3 tabular-nums text-[#c9d2e3]">{n(row.firstChapterWords)}</td>
          <td className="px-3 py-3">
            {row.ready ? <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void publish(row)} disabled={busyId === row.id} className="inline-flex items-center gap-1.5 rounded-lg bg-[#256d46] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#2b7d50] disabled:opacity-50"><BookOpen size={13} /> {busyId === row.id ? 'Publishing…' : lastPublishedId === row.id ? 'Published' : 'Publish Story'}</button><button type="button" onClick={() => void recommend(row)} disabled={busyId === row.id} className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8bf76] px-3 py-2 text-xs font-extrabold text-[#f1d78b] hover:bg-[#2a2412] disabled:opacity-50">★ {busyId === row.id ? 'Working…' : lastRecommendedId === row.id ? 'Recommended' : 'Recommend'}</button></div>
              : <span className="text-[13px] text-amber-300">First chapter must be Approved with a saved title and text before release.</span>}
          </td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="rounded-xl border border-dashed border-[#343847] p-8 text-center">
      <ShieldCheck className="mx-auto text-[#d8bf76]" size={30} />
      <p className="mt-2 font-black text-white">No approved stories are waiting for release</p>
      <p className="mt-1 text-sm text-[#9ca5ba]">When a submission is approved in the moderation queue, its story and first chapter are published together automatically.</p>
    </div>}
  </section>;
}
