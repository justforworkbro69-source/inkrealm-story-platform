import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { decideCommunityReport, getCommunityReportDetail, listCommunityReports } from '../../lib/community-admin.functions';
import { Btn, card, input, Empty, LoadError, Pager, SkeletonRows, StatusPill, toastError, when } from './shared';

type Status = 'Open' | 'New' | 'Under Investigation' | 'Escalated' | 'Resolved' | 'Dismissed' | 'All';

export default function CommunityReports({ canEscalate }: { canEscalate: boolean }) {
  const [status, setStatus] = useState<Status>('Open');
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['platformReports', 'community', status, page], queryFn: () => listCommunityReports({ data: { status, page } }), placeholderData: keepPreviousData });
  if (openId) return <ReportDetail reportId={openId} canEscalate={canEscalate} onBack={() => setOpenId(null)} />;
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Report status" value={status} onChange={e => { setStatus(e.target.value as Status); setPage(0); }} className={input}>
          {(['Open', 'New', 'Under Investigation', 'Escalated', 'Resolved', 'Dismissed', 'All'] as const).map(s => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="mt-3">
        {q.isPending ? <SkeletonRows /> : q.isError ? <LoadError error={q.error} onRetry={() => q.refetch()} /> : q.data.reports.length === 0 ? <Empty>No community reports with this status.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
            <thead className="text-[#8f8aa6]"><tr><th className="py-2">Reference</th><th>Community</th><th>Target</th><th>Reason</th><th>Reporter</th><th>Status</th><th>Reviewer</th><th>Filed</th></tr></thead>
            <tbody className="divide-y divide-[#1f1a2e]">{q.data.reports.map(r => (
              <tr key={r.id} className="cursor-pointer hover:bg-[#151a25]" onClick={() => setOpenId(r.id)}>
                <td className="py-2 font-mono text-white">{r.reference}</td><td>{r.guildName}</td><td>{r.targetType}</td><td>{r.category}</td><td>{r.reporterName ?? '—'}</td><td><StatusPill status={r.status} /></td><td>{r.reviewerName ?? 'Unassigned'}</td><td>{when(r.createdAt)}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        {q.data && <Pager page={page} total={q.data.total} pageSize={q.data.pageSize} onPage={setPage} />}
      </div>
    </section>
  );
}

function ReportDetail({ reportId, canEscalate, onBack }: { reportId: string; canEscalate: boolean; onBack: () => void }) {
  const qc = useQueryClient();
  const [decision, setDecision] = useState('');
  const [removeContent, setRemoveContent] = useState(false);
  const q = useQuery({ queryKey: ['platformReports', 'community', 'detail', reportId], queryFn: () => getCommunityReportDetail({ data: { reportId } }) });
  const decide = useMutation({
    mutationFn: (action: 'Investigate' | 'Resolve' | 'Dismiss' | 'Escalate') => decideCommunityReport({ data: { reportId, action, decision, removeContent } }),
    onSuccess: r => { toast.success(`Report marked ${r.status}${r.contentAction ? ` (${r.contentAction})` : ''}.`); setDecision(''); return Promise.all([qc.invalidateQueries({ queryKey: ['platformReports'] }), qc.invalidateQueries({ queryKey: ['guilds'] })]); },
    onError: toastError,
  });
  if (q.isPending) return <SkeletonRows rows={6} />;
  if (q.isError) return <div className="space-y-3"><Btn onClick={onBack}>← Back</Btn><LoadError error={q.error} onRetry={() => q.refetch()} /></div>;
  const { report, content, history } = q.data;
  const closed = ['Resolved', 'Dismissed'].includes(report.status);
  return (
    <div className="space-y-4">
      <Btn onClick={onBack}>← All reports</Btn>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-mono text-sm font-black text-white">{report.reference}</h3><StatusPill status={report.status} /></div>
        <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
          <div><dt className="text-[#8f8aa6]">Reason</dt><dd>{report.category}</dd></div>
          <div><dt className="text-[#8f8aa6]">Target</dt><dd>{report.targetType}</dd></div>
          <div><dt className="text-[#8f8aa6]">Reported by</dt><dd>{report.reporterName ?? '—'}</dd></div>
          <div><dt className="text-[#8f8aa6]">Reported member</dt><dd>{report.reportedName ?? '—'}</dd></div>
          <div><dt className="text-[#8f8aa6]">Assigned reviewer</dt><dd>{report.reviewerName ?? 'Unassigned'}</dd></div>
          <div><dt className="text-[#8f8aa6]">Outcome</dt><dd>{report.decision || '—'}</dd></div>
        </dl>
        <p className="mt-3 rounded-lg bg-[#0b0d13] p-3 text-xs text-[#d6d1e6]">{report.description}</p>
        <a href={`/?inkwell=${report.guildId}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-[#b9a4ff] underline">Open the community</a>
      </section>
      <section className={card}>
        <h3 className="text-sm font-black">Reported content</h3>
        {content.exists ? <div className="mt-2 text-xs"><b className="text-white">{content.title}</b> <StatusPill status={content.status} /><p className="mt-1 whitespace-pre-wrap text-[#b4aec8]">{content.body}</p></div> : <p className="mt-2 text-xs text-[#a9a2c2]">The reported content no longer exists.</p>}
      </section>
      {!closed && (
        <section className={`${card} space-y-2`}>
          <h3 className="text-sm font-black">Decision</h3>
          <textarea value={decision} onChange={e => setDecision(e.target.value)} rows={3} maxLength={2000} placeholder="Decision note (required to resolve or dismiss)" className={`${input} w-full`} />
          {content.exists && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={removeContent} onChange={e => setRemoveContent(e.target.checked)} /> {report.targetType === 'Guild' ? 'Suspend the Inkwell when resolving' : 'Hide the reported content when resolving'}</label>}
          <div className="flex flex-wrap gap-2">
            <Btn disabled={decide.isPending} onClick={() => decide.mutate('Investigate')}>Start investigation</Btn>
            <Btn tone="primary" disabled={decide.isPending || !decision.trim()} onClick={() => decide.mutate('Resolve')}>Resolve</Btn>
            <Btn disabled={decide.isPending || !decision.trim()} onClick={() => decide.mutate('Dismiss')}>Dismiss</Btn>
            {canEscalate && report.status !== 'Escalated' && <Btn tone="danger" disabled={decide.isPending} onClick={() => decide.mutate('Escalate')}>Escalate</Btn>}
          </div>
        </section>
      )}
      <section className={card}>
        <h3 className="text-sm font-black">Review history</h3>
        {history.length === 0 ? <p className="mt-2 text-xs text-[#a9a2c2]">No actions recorded yet.</p> : (
          <ul className="mt-2 divide-y divide-[#1f1a2e]">{history.map(h => <li key={h.id} className="py-2 text-xs"><b className="text-white">{h.action}</b> · {h.actorName} · <span className="text-[#8f8aa6]">{when(h.at)}</span>{h.notes && <p className="text-[#b4aec8]">{h.notes}</p>}</li>)}</ul>
        )}
      </section>
    </div>
  );
}
