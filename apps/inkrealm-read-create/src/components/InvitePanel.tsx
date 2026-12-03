import { useEffect, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { createPlatformInvite, listMyPlatformInvites, revokePlatformInvite, acceptPlatformInvite } from '../lib/stories.functions';

type Invite = Awaited<ReturnType<typeof listMyPlatformInvites>>[number];

export default function InvitePanel({user}:{user:any}) {
  const [email,setEmail]=useState('');
  const [role,setRole]=useState<'Reader'|'Author'|'Moderator'|'Editor'|'Admin'>('Reader');
  const [purpose,setPurpose]=useState<'Join INKREALM'|'Collaborate on a story'|'Try INKREALM'>('Join INKREALM');
  const [rows,setRows]=useState<Invite[]>([]);
  const [token,setToken]=useState('');
  const [link,setLink]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [warnings,setWarnings]=useState<string[]>([]);
  const [accepted,setAccepted]=useState(false);
  const refresh=async()=>{if(user)setRows(await listMyPlatformInvites());};
  useEffect(()=>{void refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load invites'));},[user]);
  useEffect(()=>{if(typeof window!=='undefined')setToken(new URLSearchParams(window.location.search).get('invite')??'');},[]);
  const create=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setMessage('');setWarnings([]);setLink('');
    try{
      const result=await createPlatformInvite({data:{email,role,purpose}});
      setLink(result.inviteUrl);setWarnings(result.warnings??[]);
      setMessage(result.emailSent?'Invitation created and sent. The link is also available to copy.':'Invitation created, but email delivery needs attention. Copy the secure link below.');
      setEmail('');await refresh();
    }catch(err){setMessage(err instanceof Error?err.message:'Could not create invitation.');}
    finally{setBusy(false);}
  };
  const accept=async()=>{
    if(!user){loginWithRedirect();return;}
    setBusy(true);setMessage('');
    try{const result=await acceptPlatformInvite({data:{token}});setAccepted(true);setMessage('Invitation accepted. Your INKREALM role is now '+result.role+'.');window.history.replaceState({},'',window.location.pathname);setToken('');}
    catch(err){setMessage(err instanceof Error?err.message:'Invitation could not be accepted.');}
    finally{setBusy(false);}
  };
  const revoke=async(id:string)=>{setBusy(true);try{await revokePlatformInvite({data:{inviteId:id}});await refresh();setMessage('Invitation revoked.');}catch(err){setMessage(err instanceof Error?err.message:'Could not revoke invite.');}finally{setBusy(false);}};
  if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-3xl font-black">Invite People</h1><p className="mt-3 text-[#6d6278]">Sign in to send and manage INKREALM invitations.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in / Join</button></section>;
  return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8">
    <p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Community · Access</p>
    <h1 className="mt-1 text-3xl font-black">{token?'Accept your INKREALM invitation':'Invite readers and authors'}</h1>
    {token?<div className="mt-5 rounded-2xl bg-[#faf7f1] p-5"><p className="text-sm leading-6">This is a private, single-use invitation. Sign in with the same email address that received the invite, then accept to add your account to INKREALM.</p><button disabled={busy} onClick={accept} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Checking…':'Accept Invitation'}</button></div>:<form onSubmit={create} className="mt-5 grid gap-3 rounded-2xl bg-[#faf7f1] p-4 md:grid-cols-[minmax(0,1fr)_170px_auto] md:items-end">
      <div><label className="mb-1 block text-sm font-extrabold">Recipient email</label><input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="reader@example.com" className="w-full rounded-xl border bg-white p-3"/></div>
      <div><label className="mb-1 block text-sm font-extrabold">Invite as</label><select value={role} onChange={e=>setRole(e.target.value as typeof role)} className="w-full rounded-xl border bg-white p-3"><option value="Reader">Reader</option><option value="Author">Author</option><option value="Editor">Editor (staff)</option><option value="Moderator">Moderator (staff)</option><option value="Admin">Administrator (Owner invitation only)</option></select></div>
      <div><label className="mb-1 block text-sm font-extrabold">Invitation type</label><select value={purpose} onChange={e=>setPurpose(e.target.value as typeof purpose)} className="w-full rounded-xl border bg-white p-3"><option>Join INKREALM</option><option>Collaborate on a story</option><option>Try INKREALM</option></select></div>
      <button disabled={busy||!email.trim()} className="rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Creating…':'Send Invite'}</button>
    </form>}
    {message&&<div role="status" className="mt-4 rounded-xl bg-[#f0e9fb] p-4 text-sm font-bold text-[#4c30b6]">{message}</div>}
    {link&&<div className="mt-3 rounded-xl border border-[#d9ccef] p-4"><p className="text-sm font-extrabold">Secure invitation link · expires in 7 days</p><p className="mt-2 break-all text-xs text-[#6d6278]">{link}</p><button onClick={()=>navigator.clipboard.writeText(link).then(()=>setMessage('Invitation link copied.'))} className="mt-3 rounded-lg border px-4 py-2 text-sm font-bold">Copy Invite Link</button></div>}
    {warnings.length>0&&<div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><p className="font-extrabold">Email provider reported a delivery issue</p><ul className="mt-1 list-disc pl-5">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul><p className="mt-2">The secure invite link remains usable. Copy it above while the sender is verified or connected.</p></div>}
    {accepted&&<div className="mt-4 rounded-xl bg-emerald-50 p-4 font-bold text-emerald-800">You’re now part of the INKREALM community.</div>}
    {!token&&<div className="mt-7"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">Invitations you created</h2><button onClick={()=>void refresh()} className="rounded-lg border px-3 py-2 text-sm font-bold">Refresh</button></div>
      {rows.length?<div className="mt-3 space-y-2">{rows.map(row=><article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e4dacb] p-4"><div><div className="font-extrabold">{row.email}</div><div className="mt-1 text-xs text-[#81758a]">{row.role} · {row.status} · {row.sent?'Email sent':'Link-only / email not confirmed'}</div><div className="mt-1 text-xs text-[#81758a]">Expires {row.expiresAt?new Date(row.expiresAt).toLocaleDateString():'—'}</div></div>{row.status==='Pending'&&<button disabled={busy} onClick={()=>void revoke(row.id)} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-bold text-red-700">Revoke</button>}</article>)}</div>:<div className="mt-3 rounded-xl border border-dashed p-7 text-center"><p className="font-black">No invitations yet</p><p className="mt-1 text-sm text-[#81758a]">Create one above. Your active invites and their status will appear here.</p></div>}
    </div>}
  </section>;
}
