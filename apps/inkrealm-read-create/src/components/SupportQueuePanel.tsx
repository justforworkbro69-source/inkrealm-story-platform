import {useEffect,useState} from 'react';
import {listSupportQueue,closeSupportRequest} from '../lib/stories.functions';
type Ticket=Awaited<ReturnType<typeof listSupportQueue>>[number];
export default function SupportQueuePanel({user}:{user:any}){
 const [tickets,setTickets]=useState<Ticket[]>([]);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const refresh=async()=>{if(user)setTickets(await listSupportQueue());};
 useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:'Staff access required'));},[user]);
 const close=async(id:string)=>{setBusy(true);setError('');try{await closeSupportRequest({data:{ticketId:id,notes:'Reviewed and closed by authorized INKREALM staff.'}});await refresh();}catch(e){setError(e instanceof Error?e.message:'Could not close ticket');}finally{setBusy(false);}};
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Staff Inbox</p><h2 className="mt-1 text-2xl font-black">Support Requests</h2></div><button onClick={()=>void refresh()} className="rounded-lg border px-3 py-2 text-sm font-bold">Refresh</button></div>{error&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}{tickets.length?<div className="mt-4 space-y-3">{tickets.map(t=><article key={t.id} className="rounded-xl border p-4"><p className="whitespace-pre-wrap text-sm leading-6">{t.details}</p><p className="mt-2 text-xs text-[#81758a]">Ticket {t.id} · {t.createdAt?new Date(t.createdAt).toLocaleString():'Date unavailable'}</p><button disabled={busy} onClick={()=>void close(t.id)} className="mt-3 rounded-lg bg-[#256d46] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-50">Close Ticket</button></article>)}</div>:!error&&<p className="mt-4 rounded-xl bg-[#faf7f1] p-4 text-sm">No open support requests.</p>}</section>;
}
