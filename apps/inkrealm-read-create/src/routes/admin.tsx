import {useEffect,useState} from 'react';
import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import {loginWithRedirect} from 'zitejs/auth';
import {getMyPlatformRole,getOwnerDashboardOverview,listActiveAccountRestriction} from '../lib/stories.functions';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import OwnerAnalyticsDashboard from '../components/OwnerAnalyticsDashboard';
import InvitePanel from '../components/InvitePanel';
import AccountRestrictionScreen from '../components/AccountRestrictionScreen';
import {AdminPanel,AuthorFeatureControls,BrandingPanel} from './index';
import SupportQueuePanel from '../components/SupportQueuePanel';
import PolicyManagementPanel from '../components/PolicyManagementPanel';
import OwnerTransferPanel from '../components/OwnerTransferPanel';

type DashboardPage='Overview'|'Analytics'|'Story performance'|'Users & hierarchy'|'Invitations'|'Announcements'|'Enforcement'|'Appeals'|'Enforcement history'|'Audit log'|'Moderation queue'|'Author feature controls'|'Branding & visual identity'|'Support inbox'|'Policy management'|'Ownership transfer';
const pages:{label:DashboardPage;description:string;group:string}[]=[
 {label:'Overview',description:'Platform totals and administration shortcuts.',group:'Workspace'},
 {label:'Analytics',description:'Recorded platform usage, activity trends and engagement distribution.',group:'Insights'},
 {label:'Story performance',description:'Published stories, ratings, chapters and recorded opens.',group:'Insights'},
 {label:'Users & hierarchy',description:'Accounts, staff roles and permissions.',group:'People'},
 {label:'Invitations',description:'Create, resend, revoke and review platform invitations.',group:'People'},
 {label:'Announcements',description:'Publish and manage platform-wide announcements.',group:'People'},
 {label:'Moderation queue',description:'Review story submissions and first chapters.',group:'Trust & safety'},
 {label:'Enforcement',description:'Issue account warnings and restrictions.',group:'Trust & safety'},
 {label:'Appeals',description:'Review account restriction appeals.',group:'Trust & safety'},
 {label:'Enforcement history',description:'Review past enforcement decisions.',group:'Trust & safety'},
 {label:'Audit log',description:'Inspect privileged actions and security records.',group:'Security'},
 {label:'Author feature controls',description:'Manage author-facing platform features.',group:'Platform'},
 {label:'Branding & visual identity',description:'Manage INKREALM public visual identity.',group:'Platform'},
 {label:'Support inbox',description:'Handle reader and author support requests.',group:'Platform'},
 {label:'Policy management',description:'Manage published platform policies.',group:'Security'},
 {label:'Ownership transfer',description:'Transfer protected Platform Owner authority.',group:'Owner only'}
];
const operationsTab:Partial<Record<DashboardPage,'Story performance'|'Users & hierarchy'|'Announcements'|'Enforcement'|'Appeals'|'Enforcement history'|'Audit log'>>={
 'Story performance':'Story performance','Users & hierarchy':'Users & hierarchy','Announcements':'Announcements','Enforcement':'Enforcement','Appeals':'Appeals','Enforcement history':'Enforcement history','Audit log':'Audit log'
};
export const Route=createFileRoute('/admin')({component:InkRealmAdminRoute});
function InkRealmAdminRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]);
 const [stats,setStats]=useState<Awaited<ReturnType<typeof getOwnerDashboardOverview>>|null>(null);
 const [error,setError]=useState('');
 const [restriction,setRestriction]=useState<Awaited<ReturnType<typeof listActiveAccountRestriction>>|null>(null);
 const [page,setPage]=useState<DashboardPage>(()=>{if(typeof window==='undefined')return 'Overview';const view=new URLSearchParams(window.location.search).get('view');return pages.some(p=>p.label===view)?view as DashboardPage:'Overview';});
 useEffect(()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setError(e instanceof Error?e.message:'Could not verify staff access'));listActiveAccountRestriction().then(setRestriction).catch(()=>setRestriction({restricted:false}));},[user?.id]);
 useEffect(()=>{if(roles.some(r=>['Owner','Co-owner','Admin'].includes(r)))getOwnerDashboardOverview().then(setStats).catch(e=>setError(e instanceof Error?e.message:'Dashboard metrics unavailable'));},[roles]);
 useEffect(()=>{const back=()=>{const view=new URLSearchParams(window.location.search).get('view');setPage(pages.some(p=>p.label===view)?view as DashboardPage:'Overview');};window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);},[]);
 const navigate=(next:DashboardPage)=>{setPage(next);window.history.pushState({},'',next==='Overview'?'/admin':'/admin?view='+encodeURIComponent(next));window.scrollTo({top:0,behavior:'instant' as ScrollBehavior});};
 if(user&&restriction?.restricted)return <AccountRestrictionScreen restriction={restriction} onUpdate={()=>{listActiveAccountRestriction().then(setRestriction).catch(()=>{});}}/>;
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><h1 className="text-3xl font-black">INKREALM Administration</h1><p className="mt-3 text-slate-300">Sign in to access the protected administration portal.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 font-bold">Sign in securely</button></main>;
 const authorized=roles.some(r=>['Owner','Co-owner'].includes(r));
 if(!authorized)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><section className="mx-auto mt-16 max-w-2xl rounded-2xl border border-[#343847] bg-[#141720] p-7"><h2 className="text-xl font-black">Restricted administration</h2><p className="mt-2 text-sm leading-6 text-[#a4acc1]">The shared Owner Control Center is available only to the protected Owner and Co-owner accounts. Other staff members use their own secure workspaces.</p><a href="/administrator" className="mt-5 inline-flex rounded-xl bg-[#315da8] px-4 py-3 text-sm font-bold text-white">Open staff portal</a></section></main>;
 const isOwner=roles.includes('Owner');
 const visiblePages=pages.filter(p=>p.label!=='Ownership transfer'||isOwner);
 const groups=[...new Set(visiblePages.map(p=>p.group))];
 const active=pages.find(p=>p.label===page)??pages[0];
 const metrics=stats?[['Registered accounts',stats.registeredAccounts],['Active accounts',stats.activeAccounts],['Published stories',stats.publishedStories],['Published chapters',stats.publishedChapters],['Tracked opens',stats.totalTrackedOpens]] as [string,number][]:[];
 const renderPage=()=>{
  if(page==='Overview')return <div className="space-y-6">{stats&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{metrics.map(([label,value],i)=><article key={label} className={`rounded-2xl border p-4 ${['border-[#543d9c] bg-[#25164d]','border-[#285b91] bg-[#142b4b]','border-[#246a58] bg-[#123b32]','border-[#8b5b2b] bg-[#49301b]','border-[#8e3e5a] bg-[#471d35]'][i]}`}><p className="text-xs text-white/70">{label}</p><p className="mt-2 text-2xl font-black tabular-nums">{Number(value??0).toLocaleString()}</p></article>)}</div>}<div className="grid gap-4 md:grid-cols-2"><button onClick={()=>navigate('Analytics')} className="rounded-2xl border border-[#40345f] bg-[#141329] p-5 text-left hover:border-[#9b80ef]"><span className="text-xs font-black uppercase tracking-widest text-[#c4a8ff]">Insights</span><h3 className="mt-2 text-xl font-black">Platform analytics</h3><p className="mt-2 text-sm text-[#aaa5c0]">Open the activity graph, time ranges and coloured usage breakdown.</p></button><button onClick={()=>navigate('Users & hierarchy')} className="rounded-2xl border border-[#40345f] bg-[#141329] p-5 text-left hover:border-[#9b80ef]"><span className="text-xs font-black uppercase tracking-widest text-[#80c9ff]">People</span><h3 className="mt-2 text-xl font-black">Staff & invitations</h3><p className="mt-2 text-sm text-[#aaa5c0]">Manage staff roles and platform invitations.</p></button></div><div className="rounded-2xl border border-[#302752] bg-[#101027] p-5"><h3 className="text-lg font-black">Quick actions</h3><div className="mt-3 flex flex-wrap gap-2">{(['Moderation queue','Announcements','Story performance','Support inbox'] as DashboardPage[]).map(p=><button key={p} onClick={()=>navigate(p)} className="rounded-xl border border-[#3c315d] bg-[#1b1733] px-4 py-3 text-sm font-bold text-[#e3dcf6] hover:bg-[#2b2250]">{p}</button>)}</div></div></div>;
  if(page==='Analytics')return <OwnerAnalyticsDashboard/>;
  if(page==='Invitations')return <InvitePanel user={user}/>;
  if(page==='Moderation queue')return <AdminPanel user={user}/>;
  if(page==='Author feature controls')return <AuthorFeatureControls user={user}/>;
  if(page==='Branding & visual identity')return <BrandingPanel user={user}/>;
  if(page==='Support inbox')return <SupportQueuePanel user={user}/>;
  if(page==='Policy management')return <PolicyManagementPanel/>;
  if(page==='Ownership transfer')return isOwner?<OwnerTransferPanel/>:null;
  const tab=operationsTab[page];return tab?<OwnerOperationsPanel key={page} user={user} accessRole={isOwner?'Owner':'Co-owner'} initialTab={tab} hideNavigation/>:null;
 };
 return <main className="inkrealm-admin h-screen w-full overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_rgba(95,54,190,.22),_transparent_42%),linear-gradient(145deg,#080914,#111027_48%,#1b1032)] text-[#e8eaf2]">
  <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-4 border-b border-[#3a2a68] bg-[#0b0a1b]/95 px-4 py-3 shadow-[0_8px_32px_rgba(0,0,0,.25)] backdrop-blur md:px-7"><div><a href="/" className="inline-flex items-center gap-2 text-sm font-black tracking-[.2em] text-[#e9cd7d]">♛ INKREALM</a><h1 className="mt-1 text-xl font-black md:text-2xl">Owner Control Center</h1></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-xl border border-[#343847] px-3 py-2 text-xs font-bold">{roles.join(' · ')||'Checking access…'}</span>{roles.includes('Co-owner')&&<a href="/administrator" className="rounded-xl border border-[#d8bf76] px-3 py-2 text-xs font-extrabold text-[#e9cd7d]">Co-owner portal</a>}<a href="/" className="rounded-xl bg-[#315da8] px-3 py-2 text-xs font-extrabold text-white">Return to INKREALM</a></div></header>
  <div className="grid h-[calc(100vh-76px)] min-h-0 grid-cols-1 overflow-hidden lg:grid-cols-[245px_minmax(0,1fr)]">
   <aside className="max-h-[34vh] overflow-y-auto border-b border-[#34275d] bg-[#0d0c20]/95 p-3 lg:sticky lg:top-0 lg:h-full lg:max-h-none lg:border-b-0 lg:border-r"><p className="px-3 py-3 text-[10px] font-black uppercase tracking-[.22em] text-[#d8bf76]">Dashboard navigation</p>{groups.map(group=><div key={group} className="mb-4"><p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[#77738f]">{group}</p>{visiblePages.filter(p=>p.group===group).map(p=><button key={p.label} onClick={()=>navigate(p.label)} aria-current={page===p.label?'page':undefined} className={`mb-1 flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-xs font-extrabold transition ${page===p.label?'bg-[#49318b] text-white shadow-lg shadow-purple-950/40':'text-[#bcb6d0] hover:bg-[#211b3b] hover:text-white'}`}><span>{p.label}</span><span className="text-[#d8bf76]">›</span></button>)}</div>)}</aside>
   <section className="min-h-0 min-w-0 overflow-y-auto p-4 md:p-7 lg:h-full lg:p-9"><div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[#33294f] pb-5"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#d8bf76]">{active.group}</p><h2 className="mt-1 text-2xl font-black md:text-3xl">{page}</h2><p className="mt-2 text-sm text-[#9892ad]">{active.description}</p></div><span className="rounded-lg border border-[#393052] bg-[#121027] px-3 py-2 text-[11px] font-bold text-[#c8c1da]">{isOwner?'Platform Owner':'Protected Co-owner'}</span></div>{error&&<p role="alert" className="mb-4 rounded-xl border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}{renderPage()}</section>
  </div>
 </main>;
}
