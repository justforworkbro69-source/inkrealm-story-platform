import {useEffect,useMemo,useState} from 'react';
import {getOwnerPlatformAnalytics} from '../lib/stories.functions';

type Analytics=Awaited<ReturnType<typeof getOwnerPlatformAnalytics>>;
const palette=['#8b5cf6','#38bdf8','#34d399','#f59e0b','#fb7185'];
const formatDuration=(seconds:number)=>{const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60);return hours?hours+'h '+minutes+'m':minutes+'m';};

function SnakeChart({series}:{series:Analytics['series']}) {
 const width=920,height=300,pad=38;
 const max=Math.max(1,...series.flatMap(x=>[x.opens,x.sessions,x.completions]));
 const x=(i:number)=>pad+(series.length<=1?0:i*(width-pad*2)/(series.length-1));
 const y=(v:number)=>height-pad-(v/max)*(height-pad*2);
 const lines=[{key:'opens' as const,label:'Chapter opens',color:'#a78bfa'},{key:'sessions' as const,label:'Reading sessions',color:'#38bdf8'},{key:'completions' as const,label:'Completions recorded',color:'#34d399'}];
 return <div className="overflow-x-auto rounded-2xl border border-[#302752] bg-[#101027] p-3 md:p-5">
  <div className="mb-4 flex flex-wrap gap-4">{lines.map(l=><span key={l.key} className="inline-flex items-center gap-2 text-xs text-[#c9c4df]"><i className="h-2.5 w-2.5 rounded-full" style={{background:l.color}}/>{l.label}</span>)}</div>
  <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Platform engagement over time" className="min-w-[680px] w-full">
   {[0,1,2,3,4].map(n=><g key={n}><line x1={pad} x2={width-pad} y1={pad+n*(height-pad*2)/4} y2={pad+n*(height-pad*2)/4} stroke="#302b4c" strokeDasharray="4 7"/><text x="4" y={pad+n*(height-pad*2)/4+4} fill="#8885a3" fontSize="11">{Math.round(max*(4-n)/4)}</text></g>)}
   {lines.map(l=><g key={l.key}><polyline points={series.map((v,i)=>x(i)+','+y(v[l.key])).join(' ')} fill="none" stroke={l.color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>{series.map((v,i)=><circle key={v.day} cx={x(i)} cy={y(v[l.key])} r="5" fill={l.color} stroke="#101027" strokeWidth="2"><title>{v.day} · {l.label}: {v[l.key].toLocaleString()}</title></circle>)}</g>)}
   {series.filter((_,i)=>i===0||i===series.length-1||i%Math.max(1,Math.floor(series.length/6))===0).map(v=>{const i=series.indexOf(v);return <text key={v.day} x={x(i)} y={height-8} textAnchor="middle" fill="#9b96b5" fontSize="11">{new Date(v.day+'T00:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</text>;})}
  </svg>
  <p className="mt-2 text-xs text-[#85819e]">The rising multi-colour lines show daily recorded activity for the selected period.</p>
 </div>;
}

function UsageDonut({usage}:{usage:Analytics['usage']}) {
 const total=usage.reduce((sum,item)=>sum+item.value,0);
 const radius=66,circumference=2*Math.PI*radius;
 let offset=0;
 return <div className="grid items-center gap-5 rounded-2xl border border-[#302752] bg-[#101027] p-5 md:grid-cols-[210px_1fr]">
  <div className="relative mx-auto h-[190px] w-[190px]">
   <svg viewBox="0 0 190 190" className="h-full w-full -rotate-90" role="img" aria-label="Distribution of recorded platform activity">
    <circle cx="95" cy="95" r={radius} fill="none" stroke="#25213b" strokeWidth="25"/>
    {usage.map((item,i)=>{const length=total?item.value/total*circumference:0;const dash=`${length} ${circumference-length}`;const current=offset;offset+=length;return <circle key={item.label} cx="95" cy="95" r={radius} fill="none" stroke={item.color} strokeWidth="25" strokeDasharray={dash} strokeDashoffset={-current}><title>{item.label}: {item.value.toLocaleString()} ({total?((item.value/total)*100).toFixed(1):'0.0'}%)</title></circle>;})}
   </svg>
   <div className="absolute inset-0 flex flex-col items-center justify-center"><strong className="text-3xl font-black text-white">{total.toLocaleString()}</strong><span className="text-[10px] uppercase tracking-widest text-[#a5a0bf]">tracked actions</span></div>
  </div>
  <div className="space-y-3">{usage.map((item,i)=><div key={item.label} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm text-[#d1cce3]"><i className="h-3 w-3 rounded-sm" style={{background:palette[i]}}/>{item.label}</span><span className="text-right text-sm font-bold text-white">{item.value.toLocaleString()} <span className="text-xs text-[#9892b1]">{total?((item.value/total)*100).toFixed(1):'0.0'}%</span></span></div>)}</div>
 </div>;
}

export default function OwnerAnalyticsDashboard(){
 const [days,setDays]=useState<7|30|90>(30);
 const [data,setData]=useState<Analytics|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const refresh=async(period=days)=>{setLoading(true);setError('');try{setData(await getOwnerPlatformAnalytics({data:{days:period}}));}catch(e){setError(e instanceof Error?e.message:'Analytics could not be loaded.');}finally{setLoading(false);}};
 useEffect(()=>{void refresh(days);},[days]);
 const average=useMemo(()=>data&&data.series.length?Math.round(data.series.reduce((n,d)=>n+d.readingSeconds,0)/data.series.length):0,[data]);
 return <section className="space-y-5 text-[#ece9f8]">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.2em] text-[#d8bf76]">Owner / Co-owner · Live analytics</p><h2 className="mt-1 text-3xl font-black">Platform Analytics</h2><p className="mt-2 max-w-2xl text-sm text-[#aaa5c0]">Explore recorded activity over time and see how tracked reader interactions are distributed.</p></div><div className="flex gap-2">{([7,30,90] as const).map(n=><button key={n} onClick={()=>setDays(n)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${days===n?'border-[#9c7bff] bg-[#4c2d8e] text-white':'border-[#393052] bg-[#141329] text-[#c2bbd7]'}`}>{n} days</button>)}<button onClick={()=>void refresh()} className="rounded-xl border border-[#393052] px-3 py-2 text-sm">Refresh</button></div></div>
  {error&&<p role="alert" className="rounded-xl border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}
  {loading&&!data&&<div className="rounded-2xl border border-[#302752] bg-[#101027] p-8 text-sm text-[#aaa5c0]">Loading recorded platform analytics…</div>}
  {data&&<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Chapter opens',data.totalOpens.toLocaleString()],['Reading sessions',data.totalSessions.toLocaleString()],['Recorded completions',data.totalCompletions.toLocaleString()],['Reading time recorded',formatDuration(data.readingSeconds)]].map(([label,value])=><article key={label} className="rounded-2xl border border-[#302752] bg-[#12122b] p-4"><p className="text-xs text-[#a6a0be]">{label}</p><p className="mt-2 text-2xl font-black tabular-nums">{value}</p></article>)}</div>
   <div><div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-xl font-black">Platform activity over time</h3><p className="mt-1 text-xs text-[#9892b1]">Daily counts · {days}-day view</p></div><span className="text-xs text-[#9892b1]">Average reading time recorded per day: {formatDuration(average)}</span></div><SnakeChart series={data.series}/></div>
   <div><h3 className="mb-3 text-xl font-black">Most-used tracked activity</h3><UsageDonut usage={data.usage}/></div>
   <p className="rounded-xl border border-[#3b3455] bg-[#17142a] p-3 text-xs leading-5 text-[#aaa5c0]">{data.trackingNote} Section percentages are based on recorded interactions, not estimated visits. A zero means no matching activity was recorded in this period.</p>
  </>}
 </section>;
}
