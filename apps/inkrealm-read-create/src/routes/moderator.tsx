import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import StaffPortal from '../components/StaffPortal';
import {useEffect,useState} from 'react';
import {getMyPlatformRole} from '../lib/stories.functions';
export const Route=createFileRoute('/moderator')({component:ModeratorRoute});
function ModeratorRoute(){const user=useRouteContext({from:'__root__'}).user;const [allowed,setAllowed]=useState(false);const [ready,setReady]=useState(false);useEffect(()=>{if(!user)return;getMyPlatformRole().then(r=>setAllowed(r.includes('Moderator'))).catch(()=>setAllowed(false)).finally(()=>setReady(true));},[user?.id]);if(!user)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Sign in to access the Moderator Workspace.</main>;if(!ready)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Verifying staff role…</main>;return allowed?<StaffPortal role="Moderator"/>:<main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Moderator access required</h1><a className="mt-4 inline-block underline" href="/">Return to INKREALM</a></main>;}
