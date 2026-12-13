import {useEffect,useMemo,useState} from 'react';
import {getOwnerPlatformAnalytics} from '../lib/stories.functions';

type Analytics=Awaited<ReturnType<typeof getOwnerPlatformAnalytics>>;
const palette=['#8b5cf6','#38bdf8','#34d399','#f59e0b','#fb7185'];
const formatDuration=(seconds:number)=>{const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60);return hours?hours+'h '+minutes+'m':minutes+'m';};

function smoothPath(points:{x:number;y:number}[]){
 if(points.length<2)return points.length?'M '+points[0].x+' '+points[0].y:'';
 return points.reduce((path,p,i)=>{if(i===0)return 'M '+p.x+' '+p.y;const prev=points[i-1],mid=(prev.x+p.x)/2;return path+' C '+mid+' '+prev.y+', '+mid+' '+p.y+', '+p.x+' '+p.y;},'');
}
function SnakeChart({series}:{series:Analytics['series']}) {
 const width=920,height=300,pad=42;
 const max=Math.max(1,...series.flatMap(v=>[v.opens,v.sessions,v.completions]));
 const x=(i:number)=>pad+(series.length<=1?0:i*(width-pad*2)/(series.length-1));
 const y=(v:number)=>height-pad-(v/max)*(height-pad*2);
 const lines=[{key:'opens' as const,label:'Chapter opens',color:'#a78bfa'},{key:'sessions' as const,label:'Reading sessions',color:'#38bdf8'},{key:'completions' as const,label:'Completions recorded',color:'#34d399'}];
 return <div className="overflow-x-auto rounded-2xl border border-[#302752] bg-[#101027] p-3 md:p-5">
  <div className="mb-4 flex flex-wrap gap-4">{lines.map(line=><span key={line.key} className="inline-flex items-center gap-2 text-xs text-[#c9c4df]"><i className="h-2.5 w-2.5 rounded-full" style={{background:line.color}}/>{line.label}</span>)}</div>
  <svg viewBox={'0 0 '+width+' '+height} role="img" aria-label="Multi-line platform activity graph over time" className="min-w-[680px] w-full">
   {[0,1,2,3,4].map(n=><g key={n}><line x1={pad} x2={width-pad} y1={pad+n*(height-pad*2)/4} y2={pad+n*(height-pad*2)/4} stroke="#302b4c" strokeDasharray="4 7"/><text x="4" y={pad+n*(height-pad*2)/4+4} fill="#8885a3" fontSize="11">{Math.round(max*(4-n)/4)}</text></g>)}
   {lines.map(line=>{const points=series.map((v,i)=>({x:x(i),y:y(v[line.key]),value:v[line.key],day:v.day}));return <g key={line.key}><path d={smoothPath(points)} fill="none" stroke={line.color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>{points.map(point=><circle key={point.day} cx={point.x} cy={point.y} r="4.5" fill={line.color} stroke="#101027" strokeWidth="2"><title>{line.label} · {point.day}: {point.value.toLocaleString()}</title></circle>)}</g>;})}
   {series.filter((_,i)=>i===0||i===series.length-1||i%Math.max(1,Math.floor(series.length/6))===0).map(v=>{const i=series.indexOf(v);return <text key={v.day} x={x(i)} y={height-8} textAnchor="middle" fill="#9b96b5" fontSize="11">{new Date(v.day+'T00:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</text>;})}
  </svg>
  <p className="mt-2 text-xs text-[#85819e]">Curved, multi-colour activity lines show daily recorded counts. Hover a point to inspect its date and value.</p>
 </div>;
}

function pieSlice(start:number,end:number,radius:number){
 const cx=95,cy=95;
 if(end-start>=Math.PI*2-0.0001)return 'M '+cx+' '+(cy-radius)+' A '+radius+' '+radius+' 0 1 1 '+cx+' '+(cy+radius)+' A '+radius+' '+radius+' 0 1 1 '+cx+' '+(cy-radius)+' Z';
 const point=(angle:number)=>({x:cx+radius*Math.cos(angle),y:cy+radius*Math.sin(angle)});
 const a=point(start),b=point(end),large=end-start>Math.PI?1:0;
 return 'M '+cx+' '+cy+' L '+a.x+' '+a.y+' A '+radius+' '+radius+' 0 '+large+' 1 '+b.x+' '+b.y+' Z';
}
function UsagePie({usage}:{usage:Analytics['usage']}) {
 const total=usage.reduce((sum,item)=>sum+item.value,0);
 let angle=-Math.PI/2;
 const slices=usage.map((item,i)=>{const sweep=total?item.value/total*Math.PI*2:0;const slice={...item,color:item.color||palette[i%palette.length],start:angle,end:angle+sweep,percent:total?item.value/total*100:0};angle+=sweep;return slice;});
 return <div className="grid items-center gap-5 rounded-2xl border border-[#302752] bg-[#101027] p-5 md:grid-cols-[220px_1fr]">
  <div className="mx-auto h-[210px] w-[210px]">
   <svg viewBox="0 0 190 190" className="h-full w-full" role="img" aria-label="Pie chart showing percentages of most-used tracked platform sections">
    {total>0?slices.map(slice=><path key={slice.label} d={pieSlice(slice.start,slice.end,82)} fill={slice.color} stroke="#101027" strokeWidth="2"><title>{slice.label}: {slice.value.toLocaleString()} actions ({slice.percent.toFixed(1)}%)</title></path>):<circle cx="95" cy="95" r="82" fill="#302b4c"/>}
   </svg>
  </div>
  <div className="space-y-3">{slices.map(slice=><div key={slice.label} className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2 text-sm text-[#d1cce3]"><i className="h-3 w-3 shrink-0 rounded-sm" style={{background:slice.color}}/>{slice.label}</span><span className="shrink-0 text-right text-sm font-bold text-white">{slice.percent.toFixed(1)}% <span className="text-xs text-[#9892b1]">({slice.value.toLocaleString()})</span></span></div>)}{total===0&&<p className="text-xs text-[#9892b1]">No tracked section activity was recorded in this period.</p>}</div>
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
  <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.2em] text-[#d8bf76]">Owner / Co-owner · Live analytics</p><h2 className="mt-1 text-3xl font-black">Platform Analytics</h2><p className="mt-2 max-w-2xl text-sm text-[#aaa5c0]">Explore recorded activity over time and see how tracked reader interactions are distributed across platform sections.</p></div><div className="flex gap-2">{([7,30,90] as const).map(n=><button key={n} onClick={()=>setDays(n)} aria-pressed={days===n} className={'rounded-xl border px-4 py-2 text-sm font-bold '+(days===n?'border-[#9c7bff] bg-[#4c2d8e] text-white':'border-[#393052] bg-[#141329] text-[#c2bbd7]')}>{n} days</button>)}<button onClick={()=>void refresh()} className="rounded-xl border border-[#393052] px-3 py-2 text-sm">Refresh</button></div></div>
  {error&&<p role="alert" className="rounded-xl border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}
  {loading&&!data&&<div className="rounded-2xl border border-[#302752] bg-[#101027] p-8 text-sm text-[#aaa5c0]">Loading recorded platform analytics…</div>}
  {loading&&data&&<p role="status" className="text-xs text-[#aaa5c0]">Updating analytics…</p>}
  {data&&<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Chapter opens',data.totalOpens.toLocaleString()],['Reading sessions',data.totalSessions.toLocaleString()],['Recorded completions',data.totalCompletions.toLocaleString()],['Reading time recorded',formatDuration(data.readingSeconds)]].map(([label,value])=><article key={label} className="rounded-2xl border border-[#302752] bg-[#12122b] p-4"><p className="text-xs text-[#a6a0be]">{label}</p><p className="mt-2 text-2xl font-black tabular-nums">{value}</p></article>)}</div>
   <div><div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-xl font-black">Platform activity over time</h3><p className="mt-1 text-xs text-[#9892b1]">Daily counts · {days}-day view</p></div><span className="text-xs text-[#9892b1]">Average reading time recorded per day: {formatDuration(average)}</span></div><SnakeChart series={data.series}/></div>
   <div><h3 className="mb-3 text-xl font-black">Most-used platform sections</h3><UsagePie usage={data.usage}/></div>
   <p className="rounded-xl border border-[#3b3455] bg-[#17142a] p-3 text-xs leading-5 text-[#aaa5c0]">{data.trackingNote} Section percentages are based on recorded interactions, not estimated visits. A zero means no matching activity was recorded in this period.</p>
  </>}
 </section>;
}
