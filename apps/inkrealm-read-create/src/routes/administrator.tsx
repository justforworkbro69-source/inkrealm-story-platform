import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import StaffPortal from '../components/StaffPortal';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import AdminStoryCataloguePanel from '../components/AdminStoryCataloguePanel';
import {useEffect,useState} from 'react';
import {claimPlatformCoOwner,getMyPlatformRole} from '../lib/stories.functions';
export const Route=createFileRoute('/administrator')({component:AdministratorRoute});
function AdministratorRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]);
 const [ready,setReady]=useState(false);
 const [claiming,setClaiming]=useState(false);
 const [message,setMessage]=useState('');
 const [adminArea,setAdminArea]=useState<'operations'|'story-placement'>('operations');
 const refresh=()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setMessage(e instanceof Error?e.message:'Could not verify staff access')).finally(()=>setReady(true));};
 useEffect(()=>{refresh();},[user?.id]);
 useEffect(()=>{if(ready&&roles.some(r=>['Owner','Co-owner'].includes(r)))window.location.replace('/admin');},[ready,roles]);
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Sign in to access the Administrator Portal.</main>;
 if(!ready)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Verifying staff role…</main>;
 if(roles.some(r=>['Owner','Co-owner'].includes(r)))return <main className="min-h-screen bg-[linear-gradient(145deg,#080914,#111027_48%,#1b1032)] p-8 text-white"><div className="mx-auto max-w-3xl rounded-2xl border border-[#40345f] bg-[#141329] p-7"><p className="text-xs font-black uppercase tracking-widest text-amber-300">Protected platform authority</p><h1 className="mt-2 text-3xl font-black">{roles.includes('Owner')?'Platform Owner':'INKREALM Co-owner'} Control Center</h1><p className="mt-3 leading-7 text-slate-300">{roles.includes('Owner')?'You retain the authority to transfer platform ownership.':'You have the same operational dashboard and permissions as the Owner, except ownership transfer and changing or removing the Owner.'}</p><a href="/admin" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white">Open shared Owner Control Center</a></div></main>;
 if(roles.includes('Admin'))return <><StaffPortal role="Admin"/><main className="min-h-screen bg-[#0b0c11] px-4 py-6 text-white md:px-8"><div className="mx-auto max-w-[1800px]"><nav aria-label="Administrator workspace" className="mb-5 flex flex-wrap gap-2 border-b border-[#292d3a] pb-3"><button type="button" onClick={()=>setAdminArea('operations')} aria-current={adminArea==='operations'?'page':undefined} className={\`rounded-lg border px-4 py-2 text-sm font-bold \${adminArea==='operations'?'border-[#d8bf76] bg-[#2a2440] text-white':'border-[#343847] text-[#b9c2d4] hover:bg-[#1d2230]'}\`}>Staff dashboard</button><button type="button" onClick={()=>setAdminArea('story-placement')} aria-current={adminArea==='story-placement'?'page':undefined} className={\`rounded-lg border px-4 py-2 text-sm font-bold \${adminArea==='story-placement'?'border-red-500 bg-red-950 text-red-100':'border-[#343847] text-[#b9c2d4] hover:bg-[#1d2230]'}\`}>Story placement</button></nav>{adminArea==='story-placement'?<AdminStoryCataloguePanel/>:<OwnerOperationsPanel user={user} accessRole="Admin"/>}</div></main></>;
 return <main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Administrator access required</h1><p className="mt-2 max-w-2xl text-slate-300">Verify the configured Co-owner email against the dedicated server-side Co-owner secret.</p><button disabled={claiming} onClick={async()=>{setClaiming(true);setMessage('Checking the configured Co-owner email secret…');try{await claimPlatformCoOwner();setMessage('Distinct Co-owner access granted. Refreshing your permissions…');refresh();}catch(e){setMessage(e instanceof Error?e.message:'Co-owner access could not be verified.');}finally{setClaiming(false);}}} className="mt-4 rounded-lg bg-indigo-600 px-4 py-3 font-bold disabled:opacity-50">{claiming?'Verifying…':'Verify Co-Owner Access'}</button>{message&&<p role="status" className="mt-3 text-sm text-slate-300">{message}</p>}<a className="mt-4 block underline" href="/">Return to INKREALM</a></main>;
}
