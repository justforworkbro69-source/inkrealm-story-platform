import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { listCommunitiesAdmin } from '../../lib/community-admin.functions';
import { BannerImage } from '../inkwells/ui';
import { card, input, Empty, LoadError, Pager, SkeletonRows, StatusPill, when } from './shared';

type Filters = { search: string; status: 'All' | 'Active' | 'Suspended' | 'Archived'; category: string; kind: 'All' | 'Official' | 'Member' | 'Featured'; sort: 'newest' | 'members' | 'activity' | 'name' };

export default function CommunityDirectory({ onOpen }: { onOpen: (guildId: string) => void }) {
  const [f, setF] = useState<Filters>({ search: '', status: 'All', category: 'All', kind: 'All', sort: 'newest' });
  const [page, setPage] = useState(0);
  const [search] = useDebounce(f.search, 350);
  const params = { ...f, search, page };
  const q = useQuery({ queryKey: ['guilds', 'admin', 'list', params], queryFn: () => listCommunitiesAdmin({ data: params }), placeholderData: keepPreviousData });
  const patch = (p: Partial<Filters>) => { setF(prev => ({ ...prev, ...p })); setPage(0); };
  return (
    <section className={card}>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search communities" value={f.search} onChange={e => patch({ search: e.target.value })} placeholder="Search name or description…" className={`${input} min-w-[200px] flex-1`} />
        <select aria-label="Status" value={f.status} onChange={e => patch({ status: e.target.value as Filters['status'] })} className={input}>{['All', 'Active', 'Suspended', 'Archived'].map(s => <option key={s}>{s}</option>)}</select>
        <select aria-label="Category" value={f.category} onChange={e => patch({ category: e.target.value })} className={input}><option>All</option>{GUILD_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="Type" value={f.kind} onChange={e => patch({ kind: e.target.value as Filters['kind'] })} className={input}>{['All', 'Official', 'Member', 'Featured'].map(s => <option key={s}>{s}</option>)}</select>
        <select aria-label="Sort" value={f.sort} onChange={e => patch({ sort: e.target.value as Filters['sort'] })} className={input}>
          <option value="newest">Newest</option><option value="members">Most members</option><option value="activity">Recent activity</option><option value="name">Name</option>
        </select>
      </div>
      <div className="mt-3">
        {q.isPending ? <SkeletonRows /> : q.isError ? <LoadError error={q.error} onRetry={() => q.refetch()} /> : q.data.communities.length === 0 ? <Empty>No communities match these filters.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="text-[#8f8aa6]"><tr><th className="py-2">Community</th><th>Category</th><th>Founder</th><th>Members</th><th>Posts</th><th>Status</th><th>Last activity</th></tr></thead>
              <tbody className="divide-y divide-[#1f1a2e]">
                {q.data.communities.map(g => (
                  <tr key={g.id} className="cursor-pointer hover:bg-[#151a25]" onClick={() => onOpen(g.id)}>
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-9 w-16 shrink-0 overflow-hidden rounded"><BannerImage src={g.banner} focalX={g.bannerFocalX} focalY={g.bannerFocalY} category={g.category} name={g.name} className="h-full w-full" /></div>
                        <div className="min-w-0"><b className="block truncate text-white">{g.name}</b><span className="text-[#8f8aa6]">{g.official ? 'Official' : 'Member'}{g.featured ? ' · Featured' : ''}</span></div>
                      </div>
                    </td>
                    <td>{g.category}</td><td>{g.creatorName}</td><td>{g.memberCount}</td><td>{g.postCount}</td><td><StatusPill status={g.status} /></td><td>{when(g.lastActivityAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {q.data && <Pager page={page} total={q.data.total} pageSize={q.data.pageSize} onPage={setPage} />}
      </div>
    </section>
  );
}
