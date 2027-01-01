import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getCommunityAdminAccess } from '../../lib/community-admin.functions';
import GuildSupervisionPanel from '../GuildSupervisionPanel';
import CommunityDashboard from './CommunityDashboard';
import CommunityDirectory from './CommunityDirectory';
import CommunityDetail from './CommunityDetail';
import CommunityReports from './CommunityReports';
import { CommunityAuditLog, CommunityInkDrops } from './CommunityLedgers';
import { LoadError, SkeletonRows } from './shared';

type Tab = 'Dashboard' | 'Communities' | 'Reports' | 'Guild Hall' | 'Audit log' | 'InkDrops';

/**
 * Community administration for the Admin Control Center and staff dashboards.
 * Tabs appear only when the signed-in staff member holds the permission; the
 * server enforces the same checks on every request.
 */
export default function CommunityAdminCenter() {
  const access = useQuery({ queryKey: ['guilds', 'admin', 'access'], queryFn: () => getCommunityAdminAccess() });
  const [tab, setTab] = useState<Tab>('Dashboard');
  const [openGuild, setOpenGuild] = useState<string | null>(null);
  if (access.isPending) return <SkeletonRows rows={4} />;
  if (access.isError) return <LoadError error={access.error} onRetry={() => access.refetch()} />;
  const a = access.data;
  if (!a.canView) return <p className="rounded-lg border border-[#2a2240] p-4 text-sm text-[#b4aec8]">Community administration is reserved for staff with community permissions.</p>;
  const tabs: Tab[] = ['Dashboard', 'Communities', ...(a.canReviewReports ? ['Reports' as const] : []), ...(a.manageAll ? ['Guild Hall' as const] : []), ...(a.canViewAudit ? ['Audit log' as const] : []), ...(a.canViewInkDrops ? ['InkDrops' as const] : [])];
  const open = (id: string) => { setOpenGuild(id); setTab('Communities'); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist">
        {tabs.map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); if (t !== 'Communities') setOpenGuild(null); }} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${tab === t ? 'border-[#cfcbe0] bg-[#2a2440] text-white' : 'border-[#2a2240] text-[#bdb7d2]'}`}>{t}</button>
        ))}
      </div>
      {tab === 'Dashboard' && <CommunityDashboard onOpen={open} />}
      {tab === 'Communities' && (openGuild ? <CommunityDetail guildId={openGuild} onBack={() => setOpenGuild(null)} /> : <CommunityDirectory onOpen={setOpenGuild} />)}
      {tab === 'Reports' && <CommunityReports canEscalate={a.canEscalate} />}
      {tab === 'Guild Hall' && <GuildSupervisionPanel />}
      {tab === 'Audit log' && <CommunityAuditLog />}
      {tab === 'InkDrops' && <CommunityInkDrops />}
    </div>
  );
}
