import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import {useEffect,useState} from 'react';
import StaffWorkspace from '../components/StaffWorkspace';
import CommunityAdminCenter from '../components/community-admin/CommunityAdminCenter';
import {getMyPlatformRole} from '../lib/stories.functions';

export const Route=createFileRoute('/supermoderator')({ssr:'data-only',component:SupermoderatorRoute});

function SupermoderatorRoute(){
 const user=useRouteContext({from:'__root__'}).user;
 const [roles,setRoles]=useState<string[]>([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{if(!user){setReady(true);return;}getMyPlatformRole().then(r=>{if(!r.some(x=>['Owner','Co-owner','Secondary Admin','Admin','Chief Editor','Editor','Supermoderator','Moderator'].includes(x))){window.location.replace('/staff-access');return;}setRoles(r);}).catch(e=>setError(e instanceof Error?e.message:'Could not verify staff access')).finally(()=>setReady(true));},[user?.id]);
 if(!user)return <main className="min-h-screen bg-[#07060c] p-8 text-white">Sign in to access the Supermoderator Dashboard.</main>;
 if(!ready)return <main className="min-h-screen bg-[#07060c] p-8 text-white">Verifying staff role…</main>;
 const allowed=roles.some(r=>['Owner','Co-owner','Supermoderator','Moderator'].includes(r));
 if(!allowed)return <main className="min-h-screen bg-[#07060c] p-8 text-white"><h1 className="text-2xl font-black">Supermoderator access required</h1><p className="mt-2 max-w-xl text-sm text-[#b4aec8]">This dashboard is reserved for the Supermoderator (and leadership supervision). {error}</p><a className="mt-4 inline-block underline" href="/">Return to INKREALM</a></main>;
 return <StaffWorkspace dashboard="supermoderator" user={user}><section className="mt-6 border-t border-[#221a36] pt-5"><h2 className="mb-3 text-lg font-black">Community management</h2><CommunityAdminCenter/></section></StaffWorkspace>;
}
