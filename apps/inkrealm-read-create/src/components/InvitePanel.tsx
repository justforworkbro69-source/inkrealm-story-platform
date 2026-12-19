import { useEffect, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { createPlatformInvite, listMyPlatformInvites, revokePlatformInvite, deletePlatformInvite, acceptPlatformInvite, resendPlatformInvite, getMyPlatformRole } from '../lib/stories.functions';
import { getMyMemberProfile } from '../lib/platform.functions';
import { CopyableId, copyText } from './CopyableId';

type Invite = Awaited<ReturnType<typeof listMyPlatformInvites>>[number];

export default function InvitePanel({user}:{user:any}) {
  const [inviteeId,setInviteeId]=useState('');
  const [role,setRole]=useState<'Reader'|'Author'|'Moderator'|'Editor'|'Admin'>('Reader');
  const [purpose,setPurpose]=useState<'Join INKREALM'|'Collaborate on a story'|'Try INKREALM'>('Join INKREALM');
  const [rows,setRows]=useState<Invite[]>([]);
  const [platformRoles,setPlatformRoles]=useState<string[]>([]);
  const [myMemberId,setMyMemberId]=useState<string|null>(null);
  const [myAccountId,setMyAccountId]=useState<string>('');
  const [token,setToken]=useState('');
  const [link,setLink]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [warnings,setWarnings]=useState<string[]>([]);
  const [accepted,setAccepted]=useState(false);
  const refresh=async()=>{if(user){const [invites,roles]=await Promise.all([listMyPlatformInvites(),getMyPlatformRole()]);setRows(invites);setPlatformRoles(roles);const mine=await getMyMemberProfile().catch(()=>null);if(mine){setMyMemberId((mine as any).memberId??null);setMyAccountId((mine as any).userId??'');}}};
  useEffect(()=>{void refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load invites'));},[user]);
  useEffect(()=>{
    if(typeof window==='undefined')return;
    const url=new URL(window.location.href);
    const fragment=new URLSearchParams(url.hash.slice(1));
    const t=url.searchParams.get('invite')??fragment.get('invite')??'';
    if(!t)return;
    setToken(t);
    // Scrub the single-use token from the address bar once the invited account
    // is signed in (no auth round-trip is pending, so the token no longer needs
    // to survive navigation — and it stops leaking into history, screenshots
    // and referrers). While signed OUT the token must stay in the URL:
    // loginWithRedirect() returns to this deep link after the managed sign-in
    // screen, and INKREALM never persists tokens in web storage.
    // New links carry #invite= fragments (never sent to servers); legacy
    // query tokens are cleared here too.
    if(user){url.searchParams.delete('invite');url.hash='invites';window.history.replaceState({},'',url.pathname+url.search+url.hash);}
  },[user]);
  const create=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setMessage('');setWarnings([]);setLink('');
    try{
      const result=await createPlatformInvite({data:{inviteeId,role,purpose}});
      setLink(result.inviteUrl);setWarnings(result.warnings??[]);
      setMessage(result.emailSent?'Invitation created and sent. The secure link is also available to copy.':'Invitation created, but email delivery needs attention. Copy the secure link below.');
      setInviteeId('');await refresh();
    }catch(err){setMessage(err instanceof Error?err.message:'Could not create invitation.');}
    finally{setBusy(false);}
  };
  const accept=async()=>{
    if(!user){loginWithRedirect();return;}
    setBusy(true);setMessage('');
    try{const result=await acceptPlatformInvite({data:{token}});setAccepted(true);setMessage('Invitation accepted. Your INKREALM role is now '+result.role+'.');window.history.replaceState({},'',window.location.pathname+window.location.hash);setToken('');}
    catch(err){setMessage(err instanceof Error?err.message:'Invitation could not be accepted.');}
    finally{setBusy(false);}
  };
  const revoke=async(id:string)=>{setBusy(true);try{await revokePlatformInvite({data:{inviteId:id}});await refresh();setMessage('Invitation revoked.');}catch(err){setMessage(err instanceof Error?err.message:'Could not revoke invite.');}finally{setBusy(false);}};
  const resend=async(id:string)=>{setBusy(true);try{const result=await resendPlatformInvite({data:{inviteId:id}});setLink(result.inviteUrl);setWarnings(result.warnings??[]);setMessage(result.emailSent?'Invitation resent. A new seven-day link has been emailed.':'A new link was created, but email delivery needs attention. Copy the secure link above.');await refresh();}catch(err){setMessage(err instanceof Error?err.message:'Could not resend invite.');}finally{setBusy(false);}};
  const remove=async(id:string)=>{if(!window.confirm('Permanently delete this invitation record? Accepted invitations are retained for security records.'))return;setBusy(true);try{await deletePlatformInvite({data:{inviteId:id}});await refresh();setMessage('Invitation deleted.');}catch(err){setMessage(err instanceof Error?err.message:'Could not delete invite.');}finally{setBusy(false);}};
  const copyLink=async()=>{if(!link)return;const r=await copyText(link);setMessage(r==='copied'?'Invitation link copied.':'Copy was blocked — the link is selected now, press Ctrl+C (or Cmd+C).');};
  if(!user)return <section className="rounded-2xl border border-[#39324f] bg-[#10111a] p-7 text-[#e8eaf2]"><h1 className="text-3xl font-black">Invite People</h1><p className="mt-3 text-[#aaa3bd]">Sign in to send and manage INKREALM invitations.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#7256c8] px-5 py-3 font-bold text-white">Sign in / Join</button></section>;
  return <section className="rounded-2xl border border-[#39324f] bg-[#10111a] p-5 text-[#e8eaf2] shadow-[0_18px_55px_rgba(0,0,0,.28)] md:p-8">
    <p className="text-xs font-black uppercase tracking-widest text-[#bca8e8]">Community · Access</p>
    <h1 className="mt-1 text-3xl font-black">{token?'Accept your INKREALM invitation':'Invite readers and authors'}</h1>

    {!token&&<div className="mt-5 rounded-2xl border border-[#39324f] bg-[#19172a] p-4 md:p-5">
      <h2 className="text-sm font-black uppercase tracking-wider text-[#bca8e8]">How invitations work</h2>
      <ol className="mt-3 grid gap-3 md:grid-cols-3">
        <li className="rounded-xl border border-[#39324f] bg-[#12101f] p-3"><span className="text-xs font-black text-[#bca8e8]">Step 1</span><p className="mt-1 text-sm leading-6 text-[#cfc8e2]">Every member has a big, copyable <strong className="text-[#f0eef8]">Profile ID</strong> on their profile page. Ask them to copy it and send it to you — never an email address.</p></li>
        <li className="rounded-xl border border-[#39324f] bg-[#12101f] p-3"><span className="text-xs font-black text-[#bca8e8]">Step 2</span><p className="mt-1 text-sm leading-6 text-[#cfc8e2]">Paste that ID below, choose the role, and send. INKREALM resolves the account and emails the secure single-use link.</p></li>
        <li className="rounded-xl border border-[#39324f] bg-[#12101f] p-3"><span className="text-xs font-black text-[#bca8e8]">Step 3</span><p className="mt-1 text-sm leading-6 text-[#cfc8e2]">They sign in to their account and accept the invitation. Done — their role activates immediately.</p></li>
      </ol>
      <div className="mt-4">
        <CopyableId label="Your Profile ID — share it to receive invitations" value={myMemberId || myAccountId} hint={myMemberId?'Your INK- handle — never a password.':'Your permanent account ID. Your INK- handle is assigned after the next database sync.'}/>
      </div>
    </div>}

    {token?<div className="mt-5 rounded-2xl border border-[#39324f] bg-[#19172a] p-5"><p className="text-sm leading-6">This is a private, single-use invitation for your account. Sign in to the account this invitation was sent to (the one matching your Profile ID), then accept to add your role to INKREALM.</p><button disabled={busy} onClick={accept} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Checking…':'Accept Invitation'}</button></div>:<form onSubmit={create} className="mt-5 grid gap-3 rounded-2xl border border-[#39324f] bg-[#19172a] p-4 md:grid-cols-[minmax(0,1fr)_170px_auto] md:items-end">
      <div><label className="mb-1 block text-sm font-extrabold">Member Profile ID</label><input required minLength={4} maxLength={254} value={inviteeId} onChange={e=>setInviteeId(e.target.value)} placeholder="INK-XXXXXXXXXX or account ID" className="w-full rounded-xl border border-[#49415f] bg-[#0d0e16] p-3 font-mono text-[#f0eef8] placeholder:font-sans placeholder:text-[#858197]"/><p className="mt-1 text-xs text-[#81758a]">The big ID from their profile page — invites by email are not supported.</p></div>
      <div><label className="mb-1 block text-sm font-extrabold">Invite as</label><select value={role} onChange={e=>setRole(e.target.value as typeof role)} className="w-full rounded-xl border border-[#49415f] bg-[#0d0e16] p-3 text-[#f0eef8]"><option value="Reader">Reader</option><option value="Author">Author</option>{(platformRoles.includes('Owner')||platformRoles.includes('Co-owner')||platformRoles.includes('Admin'))&&<><option value="Editor">Editor (staff)</option><option value="Moderator">Moderator (staff)</option></>}{(platformRoles.includes('Owner')||platformRoles.includes('Co-owner'))&&<option value="Admin">Administrator (Owner / Co-owner invitation only)</option>}</select></div>
      <div><label className="mb-1 block text-sm font-extrabold">Invitation type</label><select value={purpose} onChange={e=>setPurpose(e.target.value as typeof purpose)} className="w-full rounded-xl border border-[#49415f] bg-[#0d0e16] p-3 text-[#f0eef8]"><option>Join INKREALM</option><option>Collaborate on a story</option><option>Try INKREALM</option></select></div>
      <button disabled={busy||!inviteeId.trim()} className="rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Creating…':'Send Invite'}</button>
    </form>}
    {message&&<div role="status" className="mt-4 rounded-xl border border-[#514078] bg-[#211b35] p-4 text-sm font-bold text-[#d8c9ff]">{message}</div>}
    {link&&<div className="mt-3 rounded-xl border border-[#49415f] bg-[#171525] p-4"><p className="text-sm font-extrabold">Secure invitation link · expires in 7 days</p><p className="mt-2 break-all text-xs text-[#9d92c4]">{link}</p><button onClick={()=>void copyLink()} className="mt-3 rounded-lg border px-4 py-2 text-sm font-bold">Copy Invite Link</button></div>}
    {warnings.length>0&&<div className="mt-3 rounded-xl border border-amber-900 bg-[#2b2114] p-4 text-sm text-amber-200"><p className="font-extrabold">Email provider reported a delivery issue</p><ul className="mt-1 list-disc pl-5">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul><p className="mt-2">The secure invite link remains usable. Copy it above while the sender is verified or connected.</p></div>}
    {accepted&&<div className="mt-4 rounded-xl border border-emerald-900 bg-[#10251f] p-4 font-bold text-emerald-300">You’re now part of the INKREALM community.</div>}
    {!token&&<div className="mt-7"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">Invitations you created</h2><button onClick={()=>void refresh()} className="rounded-lg border px-3 py-2 text-sm font-bold">Refresh</button></div>
      {rows.length?<div className="mt-3 space-y-2">{rows.map(row=><article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#39324f] bg-[#171525] p-4"><div><div className="font-extrabold">{row.email}</div><div className="mt-1 text-xs text-[#9d92c4]">{row.role} · {row.status} · {row.sent?'Email sent':'Link-only / email not confirmed'}</div><div className="mt-1 text-xs text-[#9d92c4]">Expires {row.expiresAt?new Date(row.expiresAt).toLocaleDateString():'—'}</div></div><div className="flex gap-2">{(row.status==='Pending'||row.status==='Expired')&&<button disabled={busy} onClick={()=>void resend(row.id)} className="rounded-lg border border-[#6d5ab2] px-3 py-2 text-sm font-bold text-[#6d5ab2]">Resend</button>}{(row.status==='Pending'||row.status==='Expired')&&<button disabled={busy} onClick={()=>void revoke(row.id)} className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-bold text-amber-700">Revoke</button>}{row.status!=='Accepted'&&<button disabled={busy} onClick={()=>void remove(row.id)} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-bold text-red-700">Delete</button>}</div></article>)}</div>:<div className="mt-3 rounded-xl border border-dashed border-[#49415f] bg-[#171525] p-7 text-center"><p className="font-black">No invitations yet</p><p className="mt-1 text-sm text-[#9d92c4]">Create one above with a member’s Profile ID. Your active invites and their status will appear here.</p></div>}
    </div>}
  </section>;
}
