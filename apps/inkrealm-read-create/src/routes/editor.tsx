import {createFileRoute,useRouteContext} from '@tanstack/react-router';
import {useEffect,useState} from 'react';
import StaffWorkspace from '../components/StaffWorkspace';
import {getMyPlatformRole} from '../lib/stories.functions';
export const Route=createFileRoute('/editor')({component:EditorRoute});
function EditorRoute(){const user=useRouteContext({from:'__root__'}).user;const [roles,setRoles]=useState<string[]>([]);const [ready,setReady]=useState(false);useEffect(()=>{if(!user){setReady(true);return;}getMyPlatformRole().then(setRoles).catch(()=>setRoles([])).finally(()=>setReady(true));},[user?.id]);if(!user)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Sign in to access the Editorial Workspace.</main>;if(!ready)return <main className="min-h-screen bg-[#0b0c11] p-8 text-white">Verifying staff role…</main>;const allowed=roles.some(r=>['Owner','Co-owner','Chief Editor','Editor'].includes(r));return allowed?<StaffWorkspace dashboard="editor" user={user}/>:<main className="min-h-screen bg-[#0b0c11] p-8 text-white"><h1 className="text-2xl font-black">Editor access required</h1><a className="mt-4 inline-block underline" href="/">Return to INKREALM</a></main>;}
