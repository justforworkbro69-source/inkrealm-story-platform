import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { getCommunityAdminDetail, adminModerateCommunityPost, adminSetCommunityLeader, adminUpdateCommunity } from '../../lib/community-admin.functions';
import { adminAssignGuildModerator, adminSetGuildFeatured, adminSetGuildStatus, manageGuildMember, updateGuildSettings } from '../../lib/guild.functions';
import { StaffImageEditor } from '../GuildSupervisionPanel';
import { BannerImage } from '../inkwells/ui';
import CommunityEditForm from './CommunityEditForm';
import { Btn, card, Empty, LoadError, SkeletonRows, StatusPill, toastError, when } from './shared';

export default function CommunityDetail({ guildId, onBack }: { guildId: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [memberPage, setMemberPage] = useState(0);
  const q = useQuery({ queryKey: ['guilds', 'admin', 'detail', guildId, memberPage], queryFn: () => getCommunityAdminDetail({ data: { guildId, memberPage } }) });
  const act = useMutation({
    mutationFn: async ({ run }: { run: () => Promise<unknown>; message: string }) => run(),
    onSuccess: (_r, v) => { toast.success(v.message); return qc.invalidateQueries({ queryKey: ['guilds'] }); },
    onError: toastError,
  });
  const run = (message: string, fn: () => Promise<unknown>) => act.mutate({ run: fn, message });
  if (q.isPending) return <SkeletonRows rows={8} />;
  if (q.isError) return <div className="space-y-3"><Btn onClick={onBack}>← Back</Btn><LoadError error={q.error} onRetry={() => q.refetch()} /></div>;
  const { guild, access, members, moderators, posts, reports, memberTotals } = q.data;
  const busy = act.isPending;
  const setStatus = (status: 'Active' | 'Suspended' | 'Archived') => run(`Inkwell is now ${status}.`, () => adminSetGuildStatus({ data: { guildId, status } }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-bold text-[#b9a4ff]"><ArrowLeft size={14} /> All communities</button>
        <a href={`/?inkwell=${guild.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-[#b9a4ff]">Open in Inkwells <ExternalLink size={12} /></a>
      </div>
      <section className={`${card} overflow-hidden p-0`}>
        <div className="h-32 w-full"><BannerImage src={guild.banner} focalX={guild.bannerFocalX} focalY={guild.bannerFocalY} category={guild.category} name={guild.name} className="h-full w-full" /></div>
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div className="min-w-0">
            <h2 className="text-lg font-black text-white">{guild.name}</h2>
            <p className="text-xs text-[#a9a2c2]">{guild.category} · {guild.official ? 'Official' : 'Member'}{guild.featured ? ' · Featured' : ''} · founded by {guild.creatorName} · {when(guild.createdAt)}</p>
            <p className="mt-1 text-xs text-[#a9a2c2]">{memberTotals.active} active members · {guild.postCount} posts · reports: {reports.map(r => `${r.count} ${r.status}`).join(', ') || 'none'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={guild.status} />
            {access.moderateAll && guild.status === 'Active' && <Btn tone="danger" disabled={busy} onClick={() => setStatus('Suspended')}>Suspend</Btn>}
            {access.moderateAll && guild.status === 'Suspended' && <Btn disabled={busy} onClick={() => setStatus('Active')}>Restore</Btn>}
            {access.manageAll && guild.status !== 'Archived' && <Btn tone="danger" disabled={busy} onClick={() => setStatus('Archived')}>Archive</Btn>}
            {access.manageAll && guild.status === 'Archived' && <Btn disabled={busy} onClick={() => setStatus('Active')}>Restore from archive</Btn>}
            {access.manageAll && <Btn disabled={busy} onClick={() => run(guild.featured ? 'Removed from featured.' : 'Featured on discovery.', () => adminSetGuildFeatured({ data: { guildId, featured: !guild.featured } }))}>{guild.featured ? 'Un-feature' : 'Feature'}</Btn>}
          </div>
        </div>
      </section>

      {access.manageAll && <CommunityEditForm guild={guild} canSetOfficial={access.leadership} busy={busy} onSave={(data, message) => run(message, () => adminUpdateCommunity({ data: { guildId, ...data } }))} />}
      {access.manageAll && (
        <section className={card}>
          <h3 className="mb-3 text-sm font-black">Banner & emblem</h3>
          <StaffImageEditor key={`${guild.banner}|${guild.emblem}`} guild={guild} busy={busy} canManageBanner={access.canManageInkwellBanner} onBannerSaved={() => { void qc.invalidateQueries({ queryKey: ['guilds'] }); }} onSave={(patch, message) => run(message, () => updateGuildSettings({ data: { guildId, ...patch } as any }))} />
        </section>
      )}

      <section className={card}>
        <h3 className="text-sm font-black">Moderators</h3>
        {moderators.length === 0 ? <p className="mt-2 text-xs text-[#a9a2c2]">No moderators assigned.</p> : (
          <ul className="mt-2 flex flex-wrap gap-2">{moderators.map(m => (
            <li key={m.userId} className="flex items-center gap-2 rounded-lg border border-[#2a2240] px-2 py-1 text-xs">{m.name}
              {access.canAssignModerators && <button type="button" disabled={busy} className="text-rose-300" onClick={() => run('Moderator removed.', () => adminAssignGuildModerator({ data: { guildId, userId: m.userId, action: 'Remove' } }))}>Remove</button>}
            </li>))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="text-sm font-black">Members ({memberTotals.all})</h3>
        {members.length === 0 ? <div className="mt-2"><Empty>No members yet.</Empty></div> : (
          <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs">
            <thead className="text-[#8f8aa6]"><tr><th className="py-2">Member</th><th>Role</th><th>Status</th><th>Joined</th><th className="text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-[#1f1a2e]">{members.map(m => {
              const founder = m.userId === guild.creatorUserId;
              return (
                <tr key={m.id}>
                  <td className="py-2 text-white">{m.name}{founder && <span className="ml-1 text-[#f3d58a]">· founder</span>}</td><td>{m.role}</td><td><StatusPill status={m.status} /></td><td>{when(m.joinedAt)}</td>
                  <td className="py-1 text-right"><div className="flex flex-wrap justify-end gap-1">
                    {access.manageAll && m.status === 'Active' && m.role !== 'Leader' && <Btn disabled={busy} onClick={() => run('Leadership granted.', () => adminSetCommunityLeader({ data: { guildId, userId: m.userId, action: 'Grant' } }))}>Make leader</Btn>}
                    {access.manageAll && m.role === 'Leader' && !founder && <Btn disabled={busy} onClick={() => run('Leadership revoked.', () => adminSetCommunityLeader({ data: { guildId, userId: m.userId, action: 'Revoke' } }))}>Revoke leader</Btn>}
                    {access.canAssignModerators && m.status === 'Active' && !moderators.some(x => x.userId === m.userId) && <Btn disabled={busy} onClick={() => run('Moderator assigned.', () => adminAssignGuildModerator({ data: { guildId, userId: m.userId, action: 'Assign' } }))}>Make moderator</Btn>}
                    {access.manageAll && !founder && m.status === 'Active' && <Btn tone="danger" disabled={busy} onClick={() => run('Member suspended.', () => manageGuildMember({ data: { guildId, membershipId: m.id, action: 'Suspend' } }))}>Suspend</Btn>}
                    {access.manageAll && !founder && m.status !== 'Active' && <Btn disabled={busy} onClick={() => run('Member restored.', () => manageGuildMember({ data: { guildId, membershipId: m.id, action: 'Restore' } }))}>Restore</Btn>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        <div className="mt-2 flex gap-2"><Btn disabled={memberPage === 0} onClick={() => setMemberPage(p => p - 1)}>Previous</Btn><Btn disabled={!q.data.hasMoreMembers} onClick={() => setMemberPage(p => p + 1)}>Next</Btn></div>
      </section>

      <section className={card}>
        <h3 className="text-sm font-black">Recent discussions & announcements</h3>
        {posts.length === 0 ? <div className="mt-2"><Empty>No posts yet.</Empty></div> : (
          <ul className="mt-2 divide-y divide-[#1f1a2e]">{posts.map(p => (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-xs">
              <div className="min-w-0 flex-1"><b className="text-white">{p.pinned ? '📌 ' : ''}{p.title}</b> <span className="text-[#8f8aa6]">· {p.category} · {p.author} · {when(p.createdAt)}</span><p className="mt-0.5 line-clamp-2 text-[#b4aec8]">{p.excerpt}</p></div>
              <div className="flex flex-wrap items-center gap-1"><StatusPill status={p.status} />
                {access.canManagePosts && <>
                  <Btn disabled={busy} onClick={() => run(p.pinned ? 'Post unpinned.' : 'Post pinned.', () => adminModerateCommunityPost({ data: { postId: p.id, action: p.pinned ? 'Unpin' : 'Pin' } }))}>{p.pinned ? 'Unpin' : 'Pin'}</Btn>
                  {p.status === 'Hidden' ? <Btn disabled={busy} onClick={() => run('Post restored.', () => adminModerateCommunityPost({ data: { postId: p.id, action: 'Restore' } }))}>Restore</Btn>
                    : <Btn tone="danger" disabled={busy} onClick={() => run('Post hidden.', () => adminModerateCommunityPost({ data: { postId: p.id, action: 'Hide' } }))}>Hide</Btn>}
                </>}
              </div>
            </li>))}
          </ul>
        )}
      </section>
    </div>
  );
}
