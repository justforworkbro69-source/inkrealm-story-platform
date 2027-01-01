import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, MoreHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { cn } from '@project/components/lib/utils';
import { listInkwellMembers, manageGuildMember } from '../../lib/guild.functions';
import { MemberIdChip } from '../MemberProfilePanel';
import { Avatar, SkeletonBlock, errorText, iw } from './ui';

type Page = Awaited<ReturnType<typeof listInkwellMembers>>;
type Action = 'Suspend' | 'Restore' | 'Remove' | 'MakeModerator' | 'RemoveModerator' | 'MakeLeader';

export function MembersTab({ guildId, viewerId, onOpenProfile, onChanged }: { guildId: string; viewerId: string; onOpenProfile?: (uid: string) => void; onChanged: () => void }) {
  const [members, setMembers] = useState<Page['members']>([]);
  const [meta, setMeta] = useState({ canManage: false, canTransfer: false, hasMore: false, nextOffset: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  const load = async (from: number) => {
    setLoading(true); setError('');
    try {
      const page = await listInkwellMembers({ data: { guildId, offset: from } });
      setMembers(prev => (from === 0 ? page.members : [...prev, ...page.members]));
      setMeta({ canManage: page.canManage, canTransfer: page.canTransfer, hasMore: page.hasMore, nextOffset: page.nextOffset });
    } catch (e) { setError(errorText(e, 'Members could not be loaded.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(0); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [guildId, version]);

  const act = async (membershipId: string, action: Action) => {
    try { await manageGuildMember({ data: { guildId, membershipId, action } }); toast.success('Membership updated.'); setVersion(v => v + 1); onChanged(); }
    catch (e) { toast.error(errorText(e)); }
  };

  if (loading && !members.length) return <div className="grid gap-3 sm:grid-cols-2"><SkeletonBlock className="h-16" /><SkeletonBlock className="h-16" /><SkeletonBlock className="h-16" /></div>;
  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {members.map(m => (
          <div key={m.membershipId} className={cn('flex items-center gap-3 p-3', iw.panel)}>
            <Avatar src={m.image} name={m.name} size={38} />
            <button onClick={() => onOpenProfile?.(m.userId)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-medium text-[#ece7ff] hover:underline">{m.name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className={m.role === 'Member' ? iw.faint : iw.gold}>{m.role}</span>
                {m.status !== 'Active' && <span className="text-amber-300">· {m.status}</span>}
                {m.memberId && <MemberIdChip memberId={m.memberId} size="sm" />}
              </span>
            </button>
            {meta.canManage && m.role !== 'Founder' && m.userId !== viewerId && (
              <DropdownMenu>
                <DropdownMenuTrigger aria-label={`Manage ${m.name}`} className="rounded-lg p-1.5 text-[#a59cc8] hover:bg-[#1b1540]"><MoreHorizontal size={18} /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="border-[#2a2150] bg-[#141030] text-[#ece7ff]">
                  {m.status === 'Active' && m.role !== 'Moderator' && <DropdownMenuItem onClick={() => void act(m.membershipId, 'MakeModerator')}>Make moderator</DropdownMenuItem>}
                  {m.role === 'Moderator' && <DropdownMenuItem onClick={() => void act(m.membershipId, 'RemoveModerator')}>Remove moderator role</DropdownMenuItem>}
                  {meta.canTransfer && m.status === 'Active' && m.role !== 'Leader' && <DropdownMenuItem onClick={() => void act(m.membershipId, 'MakeLeader')}>Make leader</DropdownMenuItem>}
                  {m.status === 'Active' ? <DropdownMenuItem onClick={() => void act(m.membershipId, 'Suspend')}>Suspend</DropdownMenuItem> : <DropdownMenuItem onClick={() => void act(m.membershipId, 'Restore')}>Restore</DropdownMenuItem>}
                  <DropdownMenuItem onClick={() => void act(m.membershipId, 'Remove')} className="text-rose-300">Remove from Inkwell</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))}
      </div>
      {!members.length && <p className={cn('text-sm', iw.muted)}>No members yet.</p>}
      {meta.hasMore && <button onClick={() => void load(meta.nextOffset)} disabled={loading} className={cn(iw.btn, iw.ghost, 'w-full')}>{loading && <Loader2 size={14} className="animate-spin" />} Load more members</button>}
    </div>
  );
}
