import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import StaffPortal from '../components/StaffPortal';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import {useEffect,useState} from 'react';
import {claimPlatformCoOwner,getMyPlatformRole} from '../lib/stories.functions';
export const Route=createFileRoute('/administrator')({component:AdministratorRoute});
function AdministratorRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]);
 const [ready,setReady]=useState(false);
 const [claiming,setClaiming]=useState(false);
 const [message,setMessage]=useState('');
 const refresh=()=>{if(!user)return;getMyPlatformRole().then(setRoles).catch(e=>setMessage(e instanceof Error?e.message:'Could not verify staff access')).finally(()=>setReady(true));};
 useEffect(()=>{refresh();},[user?.id]);
 if(!user)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Sign in to access the Administrator Portal.</main>;
 if(!ready)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Verifying staff role…</main>;
 if(roles.includes('Owner'))return <main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Platform Owner access verified</h1><p className="mt-2 text-slate-300">Your account has full Platform Owner authority.</p><a className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-3 font-bold" href="/admin">Open Owner Control Centre</a><div className="mt-4"><OwnerOperationsPanel user={user}/></div></main>;
 if(roles.includes('Co-owner'))return <main className="min-h-screen bg-[#0b0c11] p-4 text-white md:p-8"><header className="mx-auto max-w-7xl"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Protected platform authority</p><h1 className="mt-2 text-3xl font-black">INKREALM Co-owner Control Centre</h1><p className="mt-2 text-slate-300">You have the same administration dashboard and operational permissions as the Platform Owner. Ownership transfer and changing or removing the Platform Owner are unavailable to this role.</p><a href="/admin" className="mt-4 inline-flex rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white">Open shared Owner Control Center</a></header><div className="mx-auto max-w-7xl"><OwnerOperationsPanel user={user} accessRole="Co-owner"/></div></main>;
 if(roles.includes('Admin'))return <><StaffPortal role="Admin"/><main className="min-h-screen bg-[#0b0c11] px-4 py-6 text-white md:px-8"><OwnerOperationsPanel user={user} accessRole="Admin"/></main></>;
 return <main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Administrator access required</h1><p className="mt-2 max-w-2xl text-slate-300">Verify the configured Co-owner email against the dedicated server-side Co-owner secret.</p><button disabled={claiming} onClick={async()=>{setClaiming(true);setMessage('Checking the configured Co-owner email secret…');try{await claimPlatformCoOwner();setMessage('Distinct Co-owner access granted. Refreshing your permissions…');refresh();}catch(e){setMessage(e instanceof Error?e.message:'Co-owner access could not be verified.');}finally{setClaiming(false);}}} className="mt-4 rounded-lg bg-indigo-600 px-4 py-3 font-bold disabled:opacity-50">{claiming?'Verifying…':'Verify Co-Owner Access'}</button>{message&&<p role="status" className="mt-3 text-sm text-slate-300">{message}</p>}<a className="mt-4 block underline" href="/">Return to INKREALM</a></main>;
}
