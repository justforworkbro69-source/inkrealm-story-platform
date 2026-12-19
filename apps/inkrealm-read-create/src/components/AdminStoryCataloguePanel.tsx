import {useEffect,useMemo,useState} from 'react';
import {BarChart3,RefreshCw,Search,X} from 'lucide-react';
import {getAdminStoryChapterStatistics,getAdminStoryStatisticsTrends,listAdminStoryCatalogue,setStoryHomepageRecommendation} from '../lib/stories.functions';

type StoryRow=Awaited<ReturnType<typeof listAdminStoryCatalogue>>[number];
type ChapterStats=Awaited<ReturnType<typeof getAdminStoryChapterStatistics>>[number];
type StoryTrends=Awaited<ReturnType<typeof getAdminStoryStatisticsTrends>>;
const sections=['Discover Stories','Trending Now','Top Rated','New Voices','Fresh Stories','Upcoming Releases','Most Read in INKREALM','Recently Updated'] as const;
type Section=typeof sections[number];
const number=(value:number)=>Number(value??0).toLocaleString();
const duration=(seconds:number)=>{const n=Math.max(0,Math.round(seconds||0));const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return h?h+'h '+m+'m':m?m+'m '+s+'s':s+'s';};
const date=(value:string)=>value?new Date(value).toLocaleString():'—';
const peak=(hour:number|null)=>hour==null?'—':String(hour).padStart(2,'0')+':00–'+String((hour+1)%24).padStart(2,'0')+':00 UTC';

export default function AdminStoryCataloguePanel(){
 const [rows,setRows]=useState<StoryRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [query,setQuery]=useState('');
 const [statusFilter,setStatusFilter]=useState<'All'|'Approved'|'Published'>('All');
 const [busyKey,setBusyKey]=useState('');
 const [selected,setSelected]=useState<StoryRow|null>(null);
 const [chapterStats,setChapterStats]=useState<ChapterStats[]>([]);
 const [trendData,setTrendData]=useState<StoryTrends|null>(null);
 const [detailsLoading,setDetailsLoading]=useState(false);
 const refresh=async()=>{setLoading(true);setError('');try{setRows(await listAdminStoryCatalogue());}catch(e){setError(e instanceof Error?e.message:'The approved story catalogue could not be loaded.');}finally{setLoading(false);}};
 useEffect(()=>{void refresh();},[]);
 const filtered=useMemo(()=>rows.filter(row=>{
  const matchesStatus=statusFilter==='All'||row.status===statusFilter;
  const q=query.trim().toLowerCase();
  const matchesQuery=!q||row.storyId.toLowerCase().includes(q)||row.title.toLowerCase().includes(q)||row.author.toLowerCase().includes(q);
  return matchesStatus&&matchesQuery;
 }),[rows,statusFilter,query]);
 const recommend=async(row:StoryRow,section:Section)=>{
  const recommended=row.homepageSections.includes(section);
  
  const key=row.id+':'+section;setBusyKey(key);setMessage('');
  try{
   const result=await setStoryHomepageRecommendation({data:{storyId:row.id,section,recommended:!recommended}});
   setRows(current=>current.map(item=>item.id===row.id?{...item,status:result.status,homepageSections:result.homepageSections,homepageRecommendedBy:result.recommendedBy,homepageRecommendedAt:result.recommendedAt}:item));
   setMessage(recommended?'Removed from '+section+': '+row.storyId:(row.status==='Approved'?'Published and recommended in ':'Recommended in ')+section+': '+row.storyId);
  }catch(e){setMessage(e instanceof Error?e.message:'The homepage recommendation could not be saved.');}
  finally{setBusyKey('');}
 };
 const openDetails=async(row:StoryRow)=>{
  setSelected(row);setChapterStats([]);setTrendData(null);setDetailsLoading(true);
  try{const [chapters,trends]=await Promise.all([getAdminStoryChapterStatistics({data:{storyId:row.id}}),getAdminStoryStatisticsTrends({data:{storyId:row.id,days:30}})]);setChapterStats(chapters);setTrendData(trends);}
  catch(e){setMessage(e instanceof Error?e.message:'Detailed story statistics could not be loaded.');}
  finally{setDetailsLoading(false);}
 };
 return <section className="space-y-4 text-[#e8eaf2]">
  <header className="flex flex-wrap items-end justify-between gap-3">
   <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#d8bf76]">Editorial control · Story distribution</p><h2 className="mt-1 text-xl font-black text-white">Approved &amp; published stories</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-[#9ca5ba]">Published Stories is automatic: approved stories appear there as soon as moderation publishes them. Each recommendation below adds this story to that one section only; you can recommend the same story in multiple sections without changing its other placements. Recommend can also publish a legacy-approved story once its first chapter is approved.</p></div>
   <div className="flex items-center gap-2"><span className="rounded-lg border border-[#343847] px-3 py-2 text-xs text-[#c4ccdc]">{number(filtered.length)} stories</span><button type="button" onClick={()=>void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-[#41495c] px-3 py-2 text-xs font-bold hover:bg-[#252b37] disabled:opacity-40"><RefreshCw size={14}/> Refresh</button></div>
  </header>
  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#292d3a] bg-[#171a21] p-3">
   <label className="relative min-w-[220px] flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#818ba2]"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search Story ID, title or author" className="w-full rounded-lg border border-[#343847] bg-[#10131a] py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-[#d8bf76]"/></label>
   <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value as typeof statusFilter)} className="rounded-lg border border-[#343847] bg-[#10131a] px-3 py-2 text-sm text-white"><option>All</option><option>Approved</option><option>Published</option></select>
  </div>
  {error&&<p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
  {message&&<p role="status" className="rounded-lg border border-[#4b3d70] bg-[#211b36] p-3 text-sm text-[#e3d9ff]">{message}</p>}
  {loading?<p role="status" className="p-8 text-center text-sm text-[#aab2c5]">Loading approved and published books with their statistics…</p>:<div className="overflow-x-auto rounded-xl border border-[#343847] bg-[#11141b]">
   <table className="min-w-[3300px] border-collapse text-left text-[11px]">
    <thead className="sticky top-0 z-10 bg-[#202431] text-[#dce2f0]"><tr>
     <th className="sticky left-0 z-20 min-w-[235px] border-b border-r border-[#3b4253] bg-[#202431] px-3 py-3">Story ID</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Status</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Total views</th>
     <th className="border-b border-[#3b4253] px-3 py-3">7-day opens</th>
     <th className="border-b border-[#3b4253] px-3 py-3">24-hour opens</th>
     <th className="border-b border-[#3b4253] px-3 py-3">7-day change</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Average rating</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Reviews</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Comments</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Unique readers</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Active readers · 7d</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Reading sessions</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Average read time</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Total read time</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Peak reading hour</th><th className="border-b border-[#3b4253] px-3 py-3">Top referrer</th><th className="border-b border-[#3b4253] px-3 py-3">Referral opens</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Completion rate</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Average progress</th><th className="border-b border-[#3b4253] px-3 py-3">Binge rate</th><th className="border-b border-[#3b4253] px-3 py-3">Views / chapter</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Followers</th>
     <th className="border-b border-[#3b4253] px-3 py-3">New followers · 7d</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Favourites</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Reading lists</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Completed saves</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Chapters</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Total words</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Avg words / chapter</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Last updated</th>
     <th className="border-b border-[#3b4253] px-3 py-3">Next release</th>
     <th className="min-w-[150px] border-b border-[#3b4253] px-3 py-3">Published Stories · automatic</th>
     {sections.map(section=><th key={section} className="min-w-[142px] border-b border-[#3b4253] px-3 py-3">{section}</th>)}
     <th className="border-b border-[#3b4253] px-3 py-3">Statistics</th>
    </tr></thead>
    <tbody>{filtered.map(row=>{
     const growth=row.opensPrevious7d>0?((row.opens7d-row.opensPrevious7d)/row.opensPrevious7d)*100:null;
     const engagementPer100=row.totalOpens>0?((row.reviewCount+row.commentCount+row.followers+row.favorites)/row.totalOpens)*100:0;
     return <tr key={row.id} className="border-b border-[#292f3c] align-top hover:bg-[#191e29]">
      <td className="sticky left-0 z-[1] border-r border-[#343847] bg-[#151923] px-3 py-3"><div className="font-mono text-xs font-black tracking-wide text-[#f1d78b]">{row.storyId||'ID unavailable'}</div><div className="mt-1 max-w-[205px] truncate text-[10px] text-[#c2c9d8]" title={row.title}>{row.title}</div><div className="mt-1 text-[10px] text-[#7f8ba2]">{row.author}</div>{row.legacyIdBackfilled&&<span className="mt-1 inline-block rounded bg-[#46371c] px-1.5 py-0.5 text-[9px] text-[#f3d58a]">Legacy ID</span>}</td>
      <td className="px-3 py-3"><span className={`rounded px-2 py-1 font-bold ${row.status==='Published'?'bg-emerald-950 text-emerald-300':'bg-amber-950 text-amber-200'}`}>{row.status}</span></td>
      <td className="px-3 py-3 font-bold tabular-nums">{number(row.totalOpens)}</td><td className="px-3 py-3 tabular-nums">{number(row.opens7d)}</td><td className="px-3 py-3 tabular-nums">{number(row.opens24h)}</td>
      <td className="px-3 py-3 tabular-nums">{growth==null?'—':(growth>0?'+':'')+growth.toFixed(1)+'%'}</td>
      <td className="px-3 py-3 text-[#f0d78b]">{row.averageRating.toFixed(2)} / 5</td><td className="px-3 py-3">{number(row.reviewCount)}</td><td className="px-3 py-3">{number(row.commentCount)}</td>
      <td className="px-3 py-3">{number(row.uniqueReaders)}</td><td className="px-3 py-3">{number(row.activeReaders7d)}</td><td className="px-3 py-3">{number(row.readingSessions)}</td>
      <td className="px-3 py-3">{duration(row.averageReadSeconds)}</td><td className="px-3 py-3">{duration(row.totalReadSeconds)}</td><td className="px-3 py-3">{peak(row.peakReadingHour)}</td><td className="px-3 py-3">{row.topReferrer||"direct"}</td><td className="px-3 py-3">{number(row.referrerOpens)}</td>
      <td className="px-3 py-3">{row.completionRate.toFixed(1)}%</td><td className="px-3 py-3">{row.averageProgress.toFixed(1)}%</td><td className="px-3 py-3">{row.bingeRate.toFixed(1)}%</td><td className="px-3 py-3">{row.publishedChapters?number(Math.round(row.totalOpens/row.publishedChapters)):"—"}</td>
      <td className="px-3 py-3">{number(row.followers)}</td><td className="px-3 py-3">{number(row.newFollowers7d)}</td><td className="px-3 py-3">{number(row.favorites)}</td><td className="px-3 py-3">{number(row.readingLists)}</td><td className="px-3 py-3">{number(row.completedSaves)}</td>
      <td className="px-3 py-3">{number(row.publishedChapters)}</td><td className="px-3 py-3">{number(row.totalWords)}</td><td className="px-3 py-3">{number(row.averageWordsPerChapter)}</td>
      <td className="px-3 py-3">{date(row.lastUpdatedAt)}</td><td className="px-3 py-3">{date(row.nextReleaseAt)}</td>
      <td className="px-3 py-3">{row.status==='Published'?<span className="inline-flex rounded-md border border-emerald-700 bg-emerald-950 px-2 py-1 text-[10px] font-bold text-emerald-200">In published catalogue</span>:<span className="text-[10px] text-[#9ca5ba]">Appears automatically when published</span>}</td>
      {sections.map(section=>{const active=row.homepageSections.includes(section),key=row.id+':'+section;return <td key={section} className="px-3 py-3"><div className="flex min-w-[128px] flex-col gap-1.5"><button type="button" onClick={()=>void recommend(row,section)} disabled={active||busyKey===key} aria-pressed={active} title={active?'Already in '+section+'; its other placements are unchanged':'Add this story to '+section+' without changing any other section'} className={`rounded-md border px-2 py-2 text-[10px] font-black transition disabled:cursor-default disabled:opacity-100 ${active?'border-emerald-700 bg-emerald-950 text-emerald-200':'border-indigo-400 bg-indigo-600 text-white hover:bg-indigo-500'}`}>{busyKey===key?'Saving…':active?'Placed ✓':row.status==='Approved'?'Publish & Add':'Add to section'}</button>{active&&<button type="button" onClick={()=>void recommend(row,section)} disabled={busyKey===key} className="rounded-md border border-[#586074] px-2 py-1 text-[9px] font-bold text-[#c4ccdc] hover:bg-[#2b3040] disabled:opacity-50">Remove from this section only</button>}</div></td>;})}
      <td className="px-3 py-3"><button type="button" onClick={()=>void openDetails(row)} className="inline-flex items-center gap-1 rounded-md border border-[#7860b5] px-3 py-2 font-bold text-[#dfd2ff] hover:bg-[#30234f]"><BarChart3 size={13}/> Details</button><div className="mt-1 text-[9px] text-[#8c94a8]">{engagementPer100.toFixed(1)} actions / 100 views</div></td>
     </tr>;
    })}</tbody>
   </table>
   {!filtered.length&&<div className="p-10 text-center text-sm text-[#aab2c5]">No approved or published stories match this filter yet.</div>}
  </div>}
  {selected&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 md:p-8" role="dialog" aria-modal="true" aria-label="Detailed story statistics">
   <section className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-[#42495b] bg-[#121722] p-4 shadow-2xl md:p-6">
    <header className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-widest text-[#d8bf76]">Detailed story analytics</p><h3 className="mt-1 font-mono text-lg font-black text-[#f1d78b]">{selected.storyId}</h3><p className="mt-1 text-sm text-[#c1c9d8]">{selected.title} · {selected.author}</p></div><button type="button" onClick={()=>{setSelected(null);setTrendData(null);}} aria-label="Close statistics" className="rounded-lg border border-[#454d60] p-2 text-[#c8d0df] hover:bg-[#252d3b]"><X size={18}/></button></header>
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
     ['Rating distribution',Object.entries(selected.ratingDistribution||{}).map(([star,count])=>star+'★ '+number(Number(count))).join(' · ')||'No ratings yet'],
     ['Engagement growth',selected.opensPrevious7d>0?(((selected.opens7d-selected.opensPrevious7d)/selected.opensPrevious7d)*100).toFixed(1)+'% vs previous 7 days':'Not enough prior-week activity'],
     ['Reader completion',selected.completionRate.toFixed(1)+'% of recorded reading sessions'],
     ['Average progress',selected.averageProgress.toFixed(1)+'% per recorded session']
    ].map(([label,value])=><article key={label} className="rounded-xl border border-[#343d50] bg-[#1a2130] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#8e9bb4]">{label}</p><p className="mt-2 text-xs leading-5 text-white">{value}</p></article>)}</div>
    <div className="mt-6 grid gap-4 xl:grid-cols-2">
     <section className="rounded-xl border border-[#343847] bg-[#151b27] p-3"><h4 className="font-black text-white">Daily activity · last 30 days</h4><p className="mt-1 text-[10px] text-[#9ba7bc]">Recorded opens, reading sessions, completions, reviews, comments and new saves.</p>{detailsLoading?<p className="p-5 text-xs text-[#9ba7bc]">Loading trends…</p>:<div className="mt-3 max-h-[300px] overflow-auto"><table className="min-w-[900px] w-full text-left text-[10px]"><thead className="sticky top-0 bg-[#252c3a] text-[#dce2f0]"><tr>{['Day','Opens','Sessions','Completed','Read time','Reviews','Comments','Avg rating','New followers','New favourites'].map(x=><th key={x} className="px-2 py-2">{x}</th>)}</tr></thead><tbody>{(trendData?.daily??[]).map(day=><tr key={day.day} className="border-t border-[#303747]"><td className="px-2 py-2">{day.day}</td><td className="px-2 py-2">{number(day.opens)}</td><td className="px-2 py-2">{number(day.sessions)}</td><td className="px-2 py-2">{number(day.completions)}</td><td className="px-2 py-2">{duration(day.readSeconds)}</td><td className="px-2 py-2">{number(day.reviews)}</td><td className="px-2 py-2">{number(day.comments)}</td><td className="px-2 py-2">{day.averageRating.toFixed(2)}</td><td className="px-2 py-2">{number(day.newFollowers)}</td><td className="px-2 py-2">{number(day.newFavorites)}</td></tr>)}</tbody></table>{!trendData?.daily.length&&<p className="p-4 text-center text-xs text-[#9ba7bc]">No activity has been recorded yet.</p>}</div>}</section>
     <div className="space-y-4">
      <section className="rounded-xl border border-[#343847] bg-[#151b27] p-3"><h4 className="font-black text-white">Monthly publishing · 12 months</h4><div className="mt-3 max-h-[170px] overflow-auto"><table className="w-full text-left text-[10px]"><thead className="bg-[#252c3a] text-[#dce2f0]"><tr><th className="px-2 py-2">Month</th><th className="px-2 py-2">Chapters</th><th className="px-2 py-2">Words published</th></tr></thead><tbody>{(trendData?.monthlyWords??[]).map(month=><tr key={month.month} className="border-t border-[#303747]"><td className="px-2 py-2">{month.month}</td><td className="px-2 py-2">{number(month.chapters)}</td><td className="px-2 py-2">{number(month.words)}</td></tr>)}</tbody></table>{!trendData?.monthlyWords.length&&<p className="p-3 text-xs text-[#9ba7bc]">No monthly publishing history yet.</p>}</div></section>
      <section className="rounded-xl border border-[#343847] bg-[#151b27] p-3"><h4 className="font-black text-white">Referral sources</h4><div className="mt-3 max-h-[170px] overflow-auto"><table className="w-full text-left text-[10px]"><thead className="bg-[#252c3a] text-[#dce2f0]"><tr><th className="px-2 py-2">Source</th><th className="px-2 py-2">Medium</th><th className="px-2 py-2">Campaign</th><th className="px-2 py-2">Opens</th></tr></thead><tbody>{(trendData?.referrers??[]).map((ref,i)=><tr key={ref.source+ref.medium+ref.campaign+i} className="border-t border-[#303747]"><td className="px-2 py-2">{ref.source}</td><td className="px-2 py-2">{ref.medium}</td><td className="px-2 py-2">{ref.campaign}</td><td className="px-2 py-2">{number(ref.opens)}</td></tr>)}</tbody></table>{!trendData?.referrers.length&&<p className="p-3 text-xs text-[#9ba7bc]">Referral data will appear as new attributed chapter opens are recorded.</p>}</div></section>
     </div>
    </div>
    <div className="mt-5 flex items-center justify-between gap-3"><h4 className="font-black text-white">Chapter-by-chapter performance</h4><span className="text-xs text-[#9ba7bc]">{chapterStats.length} published chapters</span></div>
    {detailsLoading?<p className="p-8 text-center text-sm text-[#aab2c5]">Loading chapter statistics…</p>:<div className="mt-3 overflow-x-auto rounded-xl border border-[#343847]"><table className="min-w-[1250px] w-full text-left text-xs"><thead className="bg-[#202431] text-[#dce2f0]"><tr>{['Chapter','Words','Stored opens','Event opens','Sessions','Unique readers','Avg read time','Completion','Avg progress','Reviews','Avg rating','Comments'].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{chapterStats.map(ch=><tr key={ch.id} className="border-t border-[#303747]"><td className="px-3 py-3"><span className="font-bold text-white">{ch.number}. {ch.title}</span></td><td className="px-3 py-3">{number(ch.wordCount)}</td><td className="px-3 py-3">{number(ch.storedOpens)}</td><td className="px-3 py-3">{number(ch.eventOpens)}</td><td className="px-3 py-3">{number(ch.sessions)}</td><td className="px-3 py-3">{number(ch.uniqueReaders)}</td><td className="px-3 py-3">{duration(ch.averageReadSeconds)}</td><td className="px-3 py-3">{ch.completionRate.toFixed(1)}%</td><td className="px-3 py-3">{ch.averageProgress.toFixed(1)}%</td><td className="px-3 py-3">{number(ch.reviewCount)}</td><td className="px-3 py-3">{ch.averageRating.toFixed(2)}</td><td className="px-3 py-3">{number(ch.commentCount)}</td></tr>)}</tbody></table>{!chapterStats.length&&<p className="p-6 text-center text-sm text-[#9ba7bc]">No published chapter statistics are available yet.</p>}</div>}
   </section>
  </div>}
 </section>;
}
