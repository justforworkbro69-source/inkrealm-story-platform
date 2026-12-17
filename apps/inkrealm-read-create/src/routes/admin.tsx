import {useEffect,useState} from 'react';
import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import {loginWithRedirect} from 'zitejs/auth';
import {getMyPlatformRole,getOwnerDashboardOverview,listActiveAccountRestriction} from '../lib/stories.functions';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import AccountRestrictionScreen from '../components/AccountRestrictionScreen';
import {AdminPanel,AuthorFeatureControls,BrandingPanel} from './index';
import SupportQueuePanel from '../components/SupportQueuePanel';
import PolicyManagementPanel from '../components/PolicyManagementPanel';
import OwnerTransferPanel from '../components/OwnerTransferPanel';
import AdminStoryCataloguePanel from '../components/AdminStoryCataloguePanel';
import ApprovedStoriesPanel from '../components/ApprovedStoriesPanel';
import OwnerAnalyticsDashboard from '../components/OwnerAnalyticsDashboard';
import GuildSupervisionPanel from '../components/GuildSupervisionPanel';
import GenreManagementPanel from '../components/GenreManagementPanel';

export const Route=createFileRoute('/admin')({component:InkRealmAdminRoute});
function InkRealmAdminRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]),[stats,setStats]=useState<Awaited<ReturnType<typeof getOwnerDashboardOverview>>|null>(null),[error,setError]=useState('');
 const [activeSection,setActiveSection]=useState('Overview'); const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
 const [restriction,setRestriction]=useState<Awaited<ReturnType<typeof listActiveAccountRestriction>>|null>(null);
 useEffect(()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setError(e instanceof Error?e.message:'Could not verify staff access'));listActiveAccountRestriction().then(setRestriction).catch(()=>setRestriction({restricted:false}));},[user?.id]);
 useEffect(()=>{if(roles.some(r=>['Owner','Co-owner','Admin'].includes(r)))getOwnerDashboardOverview().then(setStats).catch(e=>setError(e instanceof Error?e.message:'Dashboard metrics unavailable'));},[roles]);
 if(user&&restriction?.restricted)return <AccountRestrictionScreen restriction={restriction} onUpdate={()=>{listActiveAccountRestriction().then(setRestriction).catch(()=>{});}}/>;
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><h1 className="text-3xl font-black">INKREALM Administration</h1><p className="mt-3 text-slate-300">Sign in to access the protected administration portal.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 font-bold">Sign in securely</button></main>;
 const authorized=roles.some(r=>['Owner','Co-owner'].includes(r));
 return <main className="inkrealm-admin min-h-screen w-full bg-[#0b0c11] text-[#e8eaf2]">
 {!authorized?<section className="mx-auto max-w-3xl p-6 md:p-12"><div className="rounded-2xl border border-[#343847] bg-[#141720] p-6"><h2 className="text-xl font-black">Restricted administration</h2><p className="mt-2 text-sm leading-6 text-[#a4acc1]">The Owner Control Center is reserved for the protected Platform Owner. Staff members use their own separate portal.</p><div className="mt-4 flex flex-wrap gap-2">{roles.includes('Admin')&&<a href="/administrator" className="rounded-xl bg-[#315da8] px-4 py-3 text-sm font-bold text-white">Open Administrator Portal</a>}{roles.includes('Moderator')&&<a href="/moderator" className="rounded-xl bg-[#315da8] px-4 py-3 text-sm font-bold text-white">Open Moderator Workspace</a>}{roles.includes('Editor')&&<a href="/editor" className="rounded-xl bg-[#315da8] px-4 py-3 text-sm font-bold text-white">Open Editorial Workspace</a>}<a href="/" className="rounded-xl border border-[#343847] px-4 py-3 text-sm font-bold">Return to INKREALM</a></div>{error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}</div></section>:<div className="flex min-h-screen w-full flex-col md:flex-row">
 <aside className={`z-20 flex w-full shrink-0 flex-col border-b border-[#292d3a] bg-[#171717] text-[#e8eaf2] md:sticky md:top-0 md:h-screen ${sidebarCollapsed?"md:w-16":"md:w-[250px]"} md:border-b-0 md:border-r md:border-[#303030]` }>
  <button type="button" onClick={()=>setSidebarCollapsed(v=>!v)} aria-label={sidebarCollapsed?"Expand navigation":"Collapse navigation"} title={sidebarCollapsed?"Expand navigation":"Collapse navigation"} className="flex h-12 w-full items-center justify-center border-b border-[#303030] text-xl text-[#f3d58a]">☰</button><div className={`border-b border-[#303030] px-5 py-5 ${sidebarCollapsed?"hidden":""}`}><a href="/" className="text-lg font-black tracking-[.16em] text-[#f3d58a]">♛ INKREALM</a><p className="mt-1 text-xs text-[#a3a3a3]">Owner Control Center</p><p className="mt-3 text-[11px] text-[#8f8f8f]">{roles.join(' · ')||'Checking access…'}</p></div>
  <nav aria-label="Owner Control Center navigation" className={`flex min-h-0 flex-1 gap-1 overflow-x-auto px-3 py-3 md:flex-col md:overflow-y-auto ${sidebarCollapsed?"md:px-1":""}`}>
   {[
    {label:'Overview',group:'WORKSPACE'},
    {label:'Moderation queue'},
    {label:'Approved stories'},
    {label:'Story placement'},
    {label:'Story performance'},
    {label:'Analytics'},
    {label:'Users & hierarchy'},
    {label:'Announcements'},
    {label:'Guilds and Supervision'},
    {label:'Genre catalogue'},
    {label:'Enforcement'},
    {label:'Appeals'},
    {label:'Enforcement history'},
    {label:'Audit log'},
    {label:'Author feature controls',group:'CONFIGURATION'},
    {label:'Branding & visual identity'},
    {label:'Support inbox'},
    {label:'Policy management'},
    ...(roles.includes('Owner')?[{label:'Ownership transfer'}]:[]),
    {label:'Staff authority'}
   ].map(item=><button key={item.label} type="button" onClick={()=>setActiveSection(item.label)} aria-current={activeSection===item.label?'page':undefined} title={item.label} className={`w-full shrink-0 rounded-md ${sidebarCollapsed?"px-1 text-center":"px-3 text-left"} py-2.5 text-[13px] font-semibold transition-colors md:text-sm ${activeSection===item.label?'bg-[#303030] text-white shadow-inner':'text-[#c3c3c3] hover:bg-[#252525] hover:text-white'}`}>
    {!sidebarCollapsed&&item.group&&<span className="mb-1 block text-[10px] font-black tracking-[.18em] text-[#777]">{item.group}</span>}{sidebarCollapsed?item.label.slice(0,1):item.label}
   </button>)}
  </nav>
  <div className="hidden border-t border-[#303030] p-3 md:block"><a href="/" className="block rounded-md px-3 py-2 text-sm font-semibold text-[#b8b8b8] hover:bg-[#252525] hover:text-white">← Return to INKREALM</a>{roles.includes('Admin')&&<a href="/administrator" className="mt-1 block rounded-md px-3 py-2 text-sm text-[#b8b8b8] hover:bg-[#252525]">Administrator Portal</a>}</div>
 </aside>
 <div className="min-w-0 flex-1 p-3 md:p-5 lg:p-7">
  <section className="min-h-[calc(100vh-2rem)] w-full overflow-hidden rounded-xl border border-[#292d3a] bg-[#111318] shadow-[0_12px_40px_rgba(0,0,0,.28)]">
   <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#292d3a] px-5 py-5 md:px-7"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#8d9bb7]">INKREALM · CONTROL CENTER</p><h1 className="mt-1 text-2xl font-black text-white md:text-3xl">{activeSection}</h1></div><div className="flex items-center gap-2"><span className="rounded-md border border-[#343847] px-3 py-2 text-xs font-bold text-[#c1c8d8]">{roles.join(' · ')}</span><a href="/" className="rounded-md bg-[#315da8] px-3 py-2 text-xs font-bold text-white">View platform ↗</a></div></header>
   <div className="min-w-0 p-4 md:p-6">
    {activeSection==='Overview'&&<><section className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#292d3a] bg-[#292d3a] md:grid-cols-5">{[['Registered accounts',stats?.registeredAccounts],['Published stories',stats?.publishedStories],['Published chapters',stats?.publishedChapters],['Review queue',(stats?.pendingStories??0)+(stats?.pendingChapters??0)],['Tracked opens',stats?.totalTrackedOpens]].map(([label,value])=><article key={String(label)} className="bg-[#171a21] px-4 py-4"><p className="text-[11px] font-semibold text-[#9299ad]">{label}</p><p className="mt-2 text-2xl font-black tabular-nums text-white">{stats?Number(value??0).toLocaleString():'—'}</p></article>)}</section><AdminPanel user={user}/></>}
    {activeSection==='Moderation queue'&&<AdminPanel user={user} initialTab="Moderation"/>}
    {activeSection==='Approved stories'&&<div className="p-3 md:p-6"><ApprovedStoriesPanel/></div>}
    {activeSection==='Story placement'&&<AdminStoryCataloguePanel/>}
    {activeSection==='Story performance'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Story performance" hideNavigation/>}
    {activeSection==='Analytics'&&<OwnerAnalyticsDashboard/>}
    {activeSection==='Guilds and Supervision'&&<GuildSupervisionPanel/>}
    {activeSection==='Genre catalogue'&&<GenreManagementPanel/>}
    {activeSection==='Users & hierarchy'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Users & hierarchy" hideNavigation/>}
    {activeSection==='Announcements'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Announcements" hideNavigation/>}
    {activeSection==='Enforcement'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Enforcement" hideNavigation/>}
    {activeSection==='Appeals'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Appeals" hideNavigation/>}
    {activeSection==='Enforcement history'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Enforcement history" hideNavigation/>}
    {activeSection==='Audit log'&&<OwnerOperationsPanel key={activeSection} user={user} accessRole={roles.includes('Owner')?'Owner':'Co-owner'} initialTab="Audit log" hideNavigation/>}
    {activeSection==='Author feature controls'&&<AuthorFeatureControls user={user}/>}
    {activeSection==='Branding & visual identity'&&<BrandingPanel user={user}/>}
    {activeSection==='Support inbox'&&<SupportQueuePanel user={user}/>}
    {activeSection==='Policy management'&&<PolicyManagementPanel/>}
    {activeSection==='Ownership transfer'&&roles.includes('Owner')&&<OwnerTransferPanel/>}
    {activeSection==='Staff authority'&&<section className="max-w-4xl p-2"><h2 className="text-xl font-black">Staff authority and safety</h2><p className="mt-2 text-sm leading-6 text-[#9299ad]">Role hierarchy is validated by server endpoints. The Owner account is immutable through ordinary role actions. Administrators cannot assign or revoke Administrator roles; moderators are limited to seven-day enforcement; editors are editorial-only. Scheduled automatic expiry and global authorization checks remain subject to the platform release checks recorded in the milestone report.</p></section>}
   </div>
  </section>
 </div>
</div>}
 </main>;
}
