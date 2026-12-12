import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import StaffPortal from '../components/StaffPortal';
import OwnerOperationsPanel from '../components/OwnerOperationsPanel';
import {useEffect,useState} from 'react';
import {claimPlatformOwner,getMyPlatformRole} from '../lib/stories.functions';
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
 if(roles.includes('Owner'))return <main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Co-Owner access verified</h1><p className="mt-2 text-slate-300">Your account has full Platform Owner authority.</p><a className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-3 font-bold" href="/admin">Open Owner Control Centre</a><div className="mt-4"><OwnerOperationsPanel user={user}/></div></main>;
 if(roles.includes('Admin'))return <><StaffPortal role="Admin"/><main className="min-h-screen bg-[#0b0c11] px-4 py-6 text-white md:px-8"><OwnerOperationsPanel user={user}/></main></>;
 return <main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Administrator access required</h1><p className="mt-2 max-w-2xl text-slate-300">If this account belongs to an approved INKREALM co-owner, verify it against the server-side owner email allowlist.</p><button disabled={claiming} onClick={async()=>{setClaiming(true);setMessage('Checking the configured owner allowlist…');try{await claimPlatformOwner();setMessage('Co-Owner access granted. Refreshing your permissions…');refresh();}catch(e){setMessage(e instanceof Error?e.message:'Owner access could not be verified.');}finally{setClaiming(false);}}} className="mt-4 rounded-lg bg-indigo-600 px-4 py-3 font-bold disabled:opacity-50">{claiming?'Verifying…':'Verify Co-Owner Access'}</button>{message&&<p role="status" className="mt-3 text-sm text-slate-300">{message}</p>}<a className="mt-4 block underline" href="/">Return to INKREALM</a></main>;
}
