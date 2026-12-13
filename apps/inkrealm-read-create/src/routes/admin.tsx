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

type DashboardPage='Overview'|'Analytics'|'Story performance'|'Users & hierarchy'|'Invitations'|'Announcements'|'Moderation queue'|'Enforcement'|'Appeals'|'Enforcement history'|'Audit log'|'Author feature controls'|'Branding & visual identity'|'Support inbox'|'Policy management'|'Ownership transfer'|'Staff authority & audit';
type PageDefinition={label:DashboardPage;description:string;group:string};
const pages:PageDefinition[]=[
 {label:'Overview',description:'Your original Owner Control Center landing page and platform snapshot.',group:'Workspace'},
 {label:'Analytics',description:'Activity trends, reading engagement and section-usage percentages.',group:'Insights'},
 {label:'Story performance',description:'Published stories, ratings, chapters, recorded opens and performance comparisons.',group:'Insights'},
 {label:'Users & hierarchy',description:'Accounts, staff roles and protected permissions.',group:'People'},
 {label:'Invitations',description:'Create, resend, revoke and review platform invitations.',group:'People'},
 {label:'Announcements',description:'Publish and manage platform-wide announcements.',group:'People'},
 {label:'Moderation queue',description:'Review story metadata and the first chapter together.',group:'Trust & safety'},
 {label:'Enforcement',description:'Issue account warnings and restrictions.',group:'Trust & safety'},
 {label:'Appeals',description:'Review account restriction appeals.',group:'Trust & safety'},
 {label:'Enforcement history',description:'Review past enforcement decisions.',group:'Trust & safety'},
 {label:'Audit log',description:'Inspect privileged actions and security records.',group:'Security'},
 {label:'Author feature controls',description:'Manage author-facing platform features.',group:'Platform'},
 {label:'Branding & visual identity',description:'Manage INKREALM public visual identity.',group:'Platform'},
 {label:'Support inbox',description:'Handle reader and author support requests.',group:'Platform'},
 {label:'Policy management',description:'Manage published platform policies.',group:'Security'},
 {label:'Ownership transfer',description:'Transfer protected Platform Owner authority.',group:'Owner only'},
 {label:'Staff authority & audit',description:'Review role hierarchy and security boundaries.',group:'Security'}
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
 const [roleReady,setRoleReady]=useState(false);
 useEffect(()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setError(e instanceof Error?e.message:'Could not verify staff access')).finally(()=>setRoleReady(true));listActiveAccountRestriction().then(setRestriction).catch(()=>setRestriction({restricted:false}));},[user?.id]);
 useEffect(()=>{if(roles.some(r=>['Owner','Co-owner'].includes(r)))getOwnerDashboardOverview().then(setStats).catch(e=>setError(e instanceof Error?e.message:'Dashboard metrics unavailable'));},[roles]);
 useEffect(()=>{const back=()=>{const view=new URLSearchParams(window.location.search).get('view');setPage(pages.some(p=>p.label===view)?view as DashboardPage:'Overview');};window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);},[]);
 const navigate=(next:DashboardPage)=>{setPage(next);const url=next==='Overview'?'/admin':'/admin?view='+encodeURIComponent(next);window.history.pushState({view:next},'',url);window.scrollTo({top:0,behavior:'auto'});};
 if(user&&restriction?.restricted)return <AccountRestrictionScreen restriction={restriction} onUpdate={()=>{listActiveAccountRestriction().then(setRestriction).catch(()=>{});}}/>;
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><h1 className="text-3xl font-black">INKREALM Administration</h1><p className="mt-3 text-slate-300">Sign in to access the protected administration portal.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 font-bold">Sign in securely</button></main>;
 if(!roleReady)return <main className="min-h-screen bg-[#080914] p-8 text-white">Verifying protected dashboard access…</main>;
 const authorized=roles.some(r=>['Owner','Co-owner'].includes(r));
 if(!authorized)return <main className="min-h-screen bg-[#0b0c11] p-6 text-white"><section className="mx-auto mt-16 max-w-2xl rounded-2xl border border-[#343847] bg-[#141720] p-7"><h2 className="text-xl font-black">Restricted administration</h2><p className="mt-2 text-sm leading-6 text-[#a4acc1]">The shared Owner Control Center is available only to the protected Owner and Co-owner accounts. Other staff members use their own secure workspaces.</p><a href="/administrator" className="mt-5 inline-flex rounded-xl bg-[#315da8] px-4 py-3 text-sm font-bold text-white">Open staff portal</a>{error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}</section></main>;
 const isOwner=roles.includes('Owner');
 const visiblePages=pages.filter(p=>p.label!=='Ownership transfer'||isOwner);
 const groups=[...new Set(visiblePages.map(p=>p.group))];
 const active=pages.find(p=>p.label===page)??pages[0];
 const metrics=stats?[['Registered accounts',stats.registeredAccounts],['Published stories',stats.publishedStories],['Published chapters',stats.publishedChapters],['Review queue',(stats.pendingStories??0)+(stats.pendingChapters??0)],['Tracked opens',stats.totalTrackedOpens]] as [string,number][]:[];
 const renderPage=()=>{
  if(page==='Overview')return <div className="space-y-5">
   {roles.some(r=>['Owner','Co-owner'].includes(r))&&<section className="flex gap-0 overflow-x-auto border-y border-[#44356f] bg-[#101329]">{metrics.map(([label,value])=><article key={label} className="min-w-[165px] flex-1 border-r border-[#44356f] px-4 py-5 last:border-r-0"><p className="text-xs font-bold text-[#9299ad]">{label}</p><p className="mt-2 text-3xl font-black tabular-nums">{stats?Number(value??0).toLocaleString():'—'}</p></article>)}</section>}
   <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{(['Analytics','Story performance','Users & hierarchy','Moderation queue','Invitations','Announcements'] as DashboardPage[]).map((target,i)=><button key={target} onClick={()=>navigate(target)} className="group rounded-xl border border-[#3a2a68] bg-[#111027] p-4 text-left transition hover:border-[#d8bf76] hover:bg-[#211747]"><span className="text-[10px] font-black uppercase tracking-[.18em] text-[#d8bf76]">{['Insights','Insights','People','Trust & safety','People','People'][i]}</span><span className="mt-2 block text-base font-extrabold text-[#eee9fa]">{target}</span><span className="mt-1 block text-xs text-[#9c95b4]">Open dedicated page <span className="text-[#d8bf76]">→</span></span></button>)}</div>
   <div className="owner-overview-panel"><AdminPanel user={user}/></div>
  </div>;
  if(page==='Analytics')return <OwnerAnalyticsDashboard/>;
  if(page==='Invitations')return <InvitePanel user={user}/>;
  if(page==='Moderation queue')return <AdminPanel user={user}/>;
  if(page==='Author feature controls')return <AuthorFeatureControls user={user}/>;
  if(page==='Branding & visual identity')return <BrandingPanel user={user}/>;
  if(page==='Support inbox')return <SupportQueuePanel user={user}/>;
  if(page==='Policy management')return <PolicyManagementPanel/>;
  if(page==='Ownership transfer')return isOwner?<OwnerTransferPanel/>:null;
  if(page==='Staff authority & audit')return <section className="rounded-xl border border-[#3a2a68] bg-[#111027] p-5"><h3 className="text-xl font-black">Staff authority and safety</h3><p className="mt-3 max-w-4xl text-sm leading-7 text-[#aaa5c0]">Owner and Co-owner share the same operational dashboard, staff management, analytics, moderation, policy, branding and platform controls. Ownership transfer and actions that change or remove the Owner remain Owner-only. Role hierarchy is validated by server endpoints; Administrator appointments cannot be granted by ordinary Administrators.</p><button onClick={()=>navigate('Audit log')} className="mt-4 rounded-lg border border-[#d8bf76] px-4 py-2 text-sm font-bold text-[#e9cd7d]">Open security audit log →</button></section>;
  const tab=operationsTab[page];return tab?<OwnerOperationsPanel key={page} user={user} accessRole={isOwner?'Owner':'Co-owner'} initialTab={tab} hideNavigation/>:null;
 };
 return <main className="inkrealm-admin min-h-screen w-full bg-[radial-gradient(ellipse_at_top_right,_rgba(95,54,190,.22),_transparent_42%),linear-gradient(145deg,#080914,#111027_48%,#1b1032)] text-[#e8eaf2]">
  <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-4 border-b border-[#3a2a68] bg-[#0b0a1b]/95 px-4 py-4 shadow-[0_8px_32px_rgba(0,0,0,.25)] backdrop-blur md:px-8"><div><a href="/" className="inline-flex items-center gap-2 text-sm font-black tracking-[.2em] text-[#e9cd7d]"><span className="text-xl">♛</span> INKREALM</a><h1 className="mt-1 text-2xl font-black md:text-3xl">Owner Control Center</h1><p className="mt-1 text-xs text-[#9299ad]">Authenticated platform administration · dedicated work areas</p></div><div className="flex flex-wrap gap-2"><span className="rounded-xl border border-[#343847] px-3 py-2 text-sm font-bold">{roles.join(' · ')}</span><span className="rounded-xl border border-[#44356f] bg-[#111027] px-3 py-2 text-xs font-bold text-[#d8bf76]">{isOwner?'Platform Owner':'Protected Co-owner'}</span><a href="/" className="rounded-xl bg-[#315da8] px-4 py-2.5 text-sm font-extrabold text-white">Return to INKREALM</a></div></header>
  <div className="w-full p-3 md:p-6 xl:p-8"><div className="grid min-w-0 gap-5 xl:grid-cols-[230px_minmax(0,1fr)]">
   <nav aria-label="Owner Control Center navigation" className="flex gap-1 overflow-x-auto border-b border-[#3a2a68] pb-2 xl:sticky xl:top-[112px] xl:h-[calc(100vh-140px)] xl:flex-col xl:overflow-y-auto xl:border-b-0 xl:border-r xl:pb-0 xl:pr-4"><p className="hidden px-3 py-2 text-[10px] font-black uppercase tracking-[.2em] text-[#d8bf76] xl:block">Control navigation</p>{groups.map(group=><div key={group} className="shrink-0 xl:w-full"><p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[#77738f]">{group}</p>{visiblePages.filter(p=>p.group===group).map(item=><button key={item.label} type="button" onClick={()=>navigate(item.label)} aria-current={page===item.label?'page':undefined} className={`mb-1 flex w-full items-center justify-between border px-3 py-3 text-left text-xs font-extrabold transition ${page===item.label?'border-[#d8bf76] bg-[#211747] text-white':'border-transparent bg-[#111027] text-[#c8c0df] hover:border-[#3a2a68] hover:bg-[#211747]'} xl:border-x-0 xl:border-t-0`}><span>{item.label}</span><span className="ml-2 text-[#d8bf76]">›</span></button>)}</div>)}</nav>
   <section className="min-w-0"><div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#33294f] pb-5"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#d8bf76]">{active.group}</p><h2 className="mt-1 text-2xl font-black md:text-3xl">{page}</h2><p className="mt-2 text-sm text-[#9892ad]">{active.description}</p></div>{page!=='Overview'&&<button onClick={()=>navigate('Overview')} className="rounded-lg border border-[#3a2a68] bg-[#111027] px-3 py-2 text-xs font-bold text-[#d8bf76] hover:bg-[#211747]">← Dashboard overview</button>}</div>{error&&<p role="alert" className="mb-4 rounded-xl border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}{renderPage()}</section>
  </div></div>
 </main>;
}
