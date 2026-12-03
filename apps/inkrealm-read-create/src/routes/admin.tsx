import {useEffect,useState} from 'react';
import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import {loginWithRedirect} from 'zitejs/auth';
import {getMyPlatformRole,getOwnerDashboardOverview,listActiveAccountRestriction} from '../lib/stories.functions';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import AccountRestrictionScreen from '../components/AccountRestrictionScreen';
import {AdminPanel,AuthorFeatureControls,BrandingPanel} from './index';
import SupportQueuePanel from '../components/SupportQueuePanel';

export const Route=createFileRoute('/admin')({component:InkRealmAdminRoute});
function InkRealmAdminRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]),[stats,setStats]=useState<Awaited<ReturnType<typeof getOwnerDashboardOverview>>|null>(null),[error,setError]=useState('');
 const [restriction,setRestriction]=useState<Awaited<ReturnType<typeof listActiveAccountRestriction>>|null>(null);
 useEffect(()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setError(e instanceof Error?e.message:'Could not verify staff access'));listActiveAccountRestriction().then(setRestriction).catch(()=>setRestriction({restricted:false}));},[user?.id]);
 useEffect(()=>{if(roles.some(r=>['Owner','Admin'].includes(r)))getOwnerDashboardOverview().then(setStats).catch(e=>setError(e instanceof Error?e.message:'Dashboard metrics unavailable'));},[roles]);
 if(user&&restriction?.restricted)return <AccountRestrictionScreen restriction={restriction} onUpdate={()=>{listActiveAccountRestriction().then(setRestriction).catch(()=>{});}}/>;
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><h1 className="text-3xl font-black">INKREALM Administration</h1><p className="mt-3 text-slate-300">Sign in to access the protected administration portal.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 font-bold">Sign in securely</button></main>;
 const authorized=roles.some(r=>['Owner','Admin','Moderator'].includes(r));
 return <main className="min-h-screen w-full bg-[radial-gradient(ellipse_at_top_right,_rgba(95,54,190,.22),_transparent_42%),linear-gradient(145deg,#080914,#111027_48%,#1b1032)] text-[#e8eaf2]">
 <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 border-b border-[#3a2a68] bg-[#0b0a1b]/95 px-4 py-4 shadow-[0_8px_32px_rgba(0,0,0,.25)] backdrop-blur md:px-8"><div><a href="/" className="inline-flex items-center gap-2 text-sm font-black tracking-[.2em] text-[#e9cd7d]"><span className="text-xl">♛</span> INKREALM</a><h1 className="mt-1 text-2xl font-black md:text-3xl">Owner Control Center</h1><p className="mt-1 text-xs text-[#9299ad]">Independent full-width administration portal · authenticated role access</p></div><div className="flex flex-wrap gap-2"><span className="rounded-xl border border-[#343847] px-3 py-2 text-sm font-bold">{roles.join(' · ')||'Checking access…'}</span><a href="/" className="rounded-xl bg-[#315da8] px-4 py-2.5 text-sm font-extrabold text-white">Return to INKREALM</a></div></header>
 {!authorized?<section className="mx-auto max-w-3xl p-6 md:p-12"><div className="rounded-2xl border border-[#343847] bg-[#141720] p-6"><h2 className="text-xl font-black">Restricted administration</h2><p className="mt-2 text-sm leading-6 text-[#a4acc1]">This separate administration URL is protected. Only assigned Owner, Admin or Moderator accounts may enter. Editors retain editorial access in the main platform.</p>{error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}</div></section>:<div className="w-full p-3 md:p-6 xl:p-8">
 {roles.some(r=>['Owner','Admin'].includes(r))&&<section id="owner-metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[['Registered accounts',stats?.registeredAccounts],['Published stories',stats?.publishedStories],['Published chapters',stats?.publishedChapters],['Review queue',(stats?.pendingStories??0)+(stats?.pendingChapters??0)],['Tracked opens',stats?.totalTrackedOpens]].map(([label,value])=><article key={String(label)} className="rounded-2xl border border-[#44356f] bg-gradient-to-br from-[#211745] to-[#101329] p-4 shadow-[0_12px_28px_rgba(0,0,0,.2)]"><p className="text-xs font-bold text-[#9299ad]">{label}</p><p className="mt-2 text-3xl font-black tabular-nums">{stats?Number(value??0).toLocaleString():'—'}</p></article>)}</section>}
 <AdminPanel user={user}/>
 <OwnerOperationsPanel user={user}/>
 <AuthorFeatureControls user={user}/><BrandingPanel user={user}/><SupportQueuePanel user={user}/>
 <section className="mt-5 rounded-2xl border border-[#44356f] bg-gradient-to-br from-[#1b1633] to-[#0e1120] p-5 shadow-[0_12px_28px_rgba(0,0,0,.2)]"><h2 className="text-lg font-black">Staff authority and safety</h2><p className="mt-2 max-w-4xl text-sm leading-6 text-[#9299ad]">Role hierarchy is validated by server endpoints. The Owner account is immutable through ordinary role actions. Administrators cannot assign or revoke Administrator roles; moderators are limited to seven-day enforcement; editors are editorial-only. Scheduled automatic expiry and global authorization checks remain subject to the platform release checks recorded in the milestone report.</p></section>
 </div>}
 </main>;
}
