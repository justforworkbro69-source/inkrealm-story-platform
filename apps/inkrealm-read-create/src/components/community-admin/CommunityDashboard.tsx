import { useQuery } from '@tanstack/react-query';
import { StatCard } from '@project/components/charts/ChartKit';
import { getCommunityAdminOverview } from '../../lib/community-admin.functions';
import { card, LoadError, SkeletonRows, when, Empty } from './shared';

export default function CommunityDashboard({ onOpen }: { onOpen: (guildId: string) => void }) {
  const q = useQuery({ queryKey: ['guilds', 'admin', 'overview'], queryFn: () => getCommunityAdminOverview() });
  if (q.isPending) return <SkeletonRows rows={6} />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  const { stats, growth, recentActivity, scoped } = q.data;
  const cards: [string, number, string][] = [
    ['Total communities', stats.total, 'All Inkwells'], ['Active', stats.active, 'Open to readers'], ['Official', stats.official, 'INKREALM official'],
    ['Suspended', stats.suspended, 'Temporarily closed'], ['Archived', stats.archived, 'Read-only'], ['New (30 days)', stats.newLast30Days, 'Founded recently'],
    ['Active memberships', stats.activeMemberships, `${stats.allMemberships} incl. suspended/removed`], ['Pending reports', stats.pendingReports, 'Awaiting a decision'],
    ['Resolved reports', stats.resolvedReports, 'Resolved or dismissed'], ['Moderation (30 days)', stats.moderationActions30, 'Report decisions'],
  ];
  const max = Math.max(1, ...growth.map(g => g.count));
  return (
    <div className="space-y-4">
      {scoped && <p className="rounded-lg border border-sky-400/30 bg-sky-400/5 p-3 text-xs text-sky-200">Statistics are limited to the Inkwells assigned to you.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map(([label, value, hint]) => <StatCard key={label} label={label} value={value} hint={hint} />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-sm font-black">Community growth (new per week, 12 weeks)</h3>
          {growth.length === 0 ? <div className="mt-3"><Empty>No new communities in the last 12 weeks.</Empty></div> : (
            <div className="mt-4 flex h-36 items-end gap-1.5">
              {growth.map(g => (
                <div key={g.week} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${g.week}: ${g.count}`}>
                  <span className="text-[10px] text-[#a9a2c2]">{g.count}</span>
                  <div className="w-full rounded-t bg-[#7c4dff]" style={{ height: `${(g.count / max) * 100}%`, minHeight: 4 }} />
                  <span className="truncate text-[9px] text-[#6f6a84]">{g.week.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className={card}>
          <h3 className="text-sm font-black">Recent management activity</h3>
          {recentActivity.length === 0 ? <div className="mt-3"><Empty>No community management actions recorded yet.</Empty></div> : (
            <ul className="mt-3 divide-y divide-[#1f1a2e]">
              {recentActivity.map(a => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0"><b className="text-white">{a.action}</b> <button type="button" className="text-[#b9a4ff] underline" onClick={() => onOpen(a.guildId)}>{a.guildName}</button><p className="text-[#8f8aa6]">by {a.actorName}</p></div>
                  <span className="text-[#8f8aa6]">{when(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
