import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { listCommunityAudit, listCommunityInkDrops } from '../../lib/community-admin.functions';
import { card, input, Empty, LoadError, Pager, SkeletonRows, when } from './shared';

export function CommunityAuditLog() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [term] = useDebounce(search, 350);
  const q = useQuery({ queryKey: ['moderationAndAudit', 'community', term, page], queryFn: () => listCommunityAudit({ data: { search: term, page } }), placeholderData: keepPreviousData });
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input aria-label="Search audit log" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Search actions or details…" className={`${input} min-w-[220px] flex-1`} />
        <span className="text-[11px] text-[#8f8aa6]">Read-only · entries cannot be edited or deleted</span>
      </div>
      <div className="mt-3">
        {q.isPending ? <SkeletonRows /> : q.isError ? <LoadError error={q.error} onRetry={() => q.refetch()} /> : q.data.entries.length === 0 ? <Empty>No community audit entries match.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs">
            <thead className="text-[#8f8aa6]"><tr><th className="py-2">When</th><th>Actor</th><th>Action</th><th>Community</th><th>Details</th></tr></thead>
            <tbody className="divide-y divide-[#1f1a2e]">{q.data.entries.map(e => (
              <tr key={e.id}><td className="whitespace-nowrap py-2">{when(e.at)}</td><td>{e.actorName}</td><td className="text-white">{e.action}</td><td>{e.guildName}</td><td className="max-w-[320px] truncate text-[#b4aec8]" title={e.details}>{e.details || '—'}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        {q.data && <Pager page={page} total={q.data.total} pageSize={q.data.pageSize} onPage={setPage} />}
      </div>
    </section>
  );
}

export function CommunityInkDrops() {
  const [type, setType] = useState<'All' | 'Debit' | 'Credit' | 'Refund'>('All');
  const [page, setPage] = useState(0);
  const q = useQuery({ queryKey: ['inkDropsTransactions', 'community', type, page], queryFn: () => listCommunityInkDrops({ data: { type, page } }), placeholderData: keepPreviousData });
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Transaction type" value={type} onChange={e => { setType(e.target.value as typeof type); setPage(0); }} className={input}>{['All', 'Debit', 'Credit', 'Refund'].map(t => <option key={t}>{t}</option>)}</select>
        {q.data && <span className="text-xs text-[#a9a2c2]">{q.data.summary.count} transactions · {q.data.summary.debited} InkDrops debited · {q.data.summary.refunded} refunded · {q.data.summary.uniqueKeys} unique request keys</span>}
      </div>
      <div className="mt-3">
        {q.isPending ? <SkeletonRows /> : q.isError ? <LoadError error={q.error} onRetry={() => q.refetch()} /> : q.data.transactions.length === 0 ? <Empty>No community InkDrops transactions yet. Each Inkwell founding records one 10-InkDrop debit here.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs">
            <thead className="text-[#8f8aa6]"><tr><th className="py-2">When</th><th>Member</th><th>Type</th><th>Amount</th><th>Balance after</th><th>Reason</th></tr></thead>
            <tbody className="divide-y divide-[#1f1a2e]">{q.data.transactions.map(t => (
              <tr key={t.id}><td className="whitespace-nowrap py-2">{when(t.at)}</td><td>{t.member}</td><td>{t.type}</td><td className="text-white">{t.amount}</td><td>{t.balanceAfter}</td><td className="text-[#b4aec8]">{t.reason}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        {q.data && <Pager page={page} total={q.data.total} pageSize={q.data.pageSize} onPage={setPage} />}
      </div>
    </section>
  );
}
