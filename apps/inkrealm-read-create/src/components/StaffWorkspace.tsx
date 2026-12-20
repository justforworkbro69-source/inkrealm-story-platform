import { useEffect, useMemo, useState } from 'react';
import { getStaffDashboard, listStaffTasks, createStaffTask, updateStaffTask, listStaffDirectory, getMyStaffContext } from '../lib/staff.functions';
import { STAFF_TASK_STATUSES, permissionLabel } from '@project/components/platform/permissions';
import { StatCard, BarCompareChart, DonutChart, ProgressMeter, INKREALM_CHART_PALETTE } from '@project/components/charts/ChartKit';
import StaffManagementPanel from './StaffManagementPanel';

export type StaffDashboardKey = 'secondary-admin' | 'chief-editor' | 'editor' | 'supermoderator' | 'moderator';

type Dashboard = Awaited<ReturnType<typeof getStaffDashboard>>;
type TaskList = Awaited<ReturnType<typeof listStaffTasks>>;
type StaffDirectory = Awaited<ReturnType<typeof listStaffDirectory>>;

const TONE: Record<StaffDashboardKey, { accent: string; ring: string; label: string; blurb: string }> = {
  'secondary-admin': { accent: '#f59e0b', ring: 'border-amber-400/40', label: 'Secondary Admin Dashboard', blurb: 'Operations overview, assigned duties, user management, company-wide announcements, guild oversight and platform health alerts.' },
  'chief-editor': { accent: '#ec4899', ring: 'border-pink-400/40', label: 'Chief Editor Dashboard', blurb: 'Editorial overview, pending submissions, editor workload, turnaround, revisions, escalations and editorial work assignment.' },
  editor: { accent: '#a78bfa', ring: 'border-violet-400/40', label: 'Editor Workspace', blurb: 'Your assignments, submissions awaiting review, deadlines, completed reviews and revision history — with a structured feedback review workspace.' },
  supermoderator: { accent: '#38bdf8', ring: 'border-sky-400/40', label: 'Supermoderator Dashboard', blurb: 'Moderation overview, pending reports, escalations, assigned moderators, workload, resolved cases and guild moderation activity.' },
  moderator: { accent: '#34d399', ring: 'border-emerald-400/40', label: 'Moderator Workspace', blurb: 'Assigned reports, reported posts and comments, assigned guilds, your history, pending work and escalation.' },
};

function useStaffDashboard(key: StaffDashboardKey) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = () => {
    setLoading(true);
    setError('');
    getStaffDashboard({ data: { dashboard: key } })
      .then(setData)
      .catch(e => setError(e instanceof Error ? e.message : 'This dashboard requires an authorized staff role.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [key]);
  return { data, loading, error, reload: load };
}

/* ------------------------------------------------------------------ */
/* Shared shell around a delegated dashboard                          */
/* ------------------------------------------------------------------ */

export default function StaffWorkspace({ dashboard, user, children }: { dashboard: StaffDashboardKey; user: any; children?: React.ReactNode }) {
  const tone = TONE[dashboard];
  const { data, loading, error, reload } = useStaffDashboard(dashboard);
  const [context, setContext] = useState<Awaited<ReturnType<typeof getMyStaffContext>> | null>(null);
  const [active, setActive] = useState<'overview' | 'work' | 'tasks' | 'notifications'>('overview');

  useEffect(() => { if (user) getMyStaffContext().then(setContext).catch(() => setContext(null)); }, [user?.id]);

  if (!user) {
    return <section className="min-h-screen bg-[#0b0c11] p-8 text-white"><div className="mx-auto max-w-xl rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6"><h1 className="text-2xl font-black">{tone.label}</h1><p className="mt-2 text-sm text-[#a4acc1]">Sign in with your appointed staff account to open this workspace.</p></div></section>;
  }

  return (
    <section className={`inkrealm-ds min-h-screen bg-gradient-to-br from-[#0b0c11] via-[#101021] to-[#141026] text-[#ece9f8]`}>
      <header className={`border-b ${tone.ring} px-4 py-5 md:px-8`}>
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-black uppercase tracking-[.22em]" style={{ color: tone.accent }}>INKREALM · Staff Workspace</p>
            <h1 className="mt-1 text-2xl font-black md:text-3xl">{tone.label}</h1>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#aaa5c0]">{tone.blurb}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {context && <span className="rounded-lg border border-[#343847] px-3 py-1.5 font-bold">{context.roles.join(' · ')}</span>}
            <a href="/" className="rounded-lg border border-[#343847] px-3 py-1.5 font-bold text-[#c1c8d8]">INKREALM ↗</a>
            <button type="button" onClick={reload} className="rounded-lg bg-[#315da8] px-3 py-1.5 font-bold text-white">Refresh</button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1500px] px-4 py-5 md:px-8">
        {context && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-[#aaa5c0]">
            <span>Signed in as <b className="text-[#ece9f8]">{user.email ?? user.name ?? 'staff account'}</b></span>
            {context.roles.map(role => <span key={role} className="rounded-full border border-current/25 px-2 py-0.5 font-bold">{role}</span>)}
            {context.department && <span>Work area: {context.department}</span>}
            {context.permissions.length > 0 && <span title={context.permissions.map(permissionLabel).join(', ')}>{context.permissions.length} permissions granted</span>}
          </div>
        )}
        {error && <p role="alert" className="rounded-xl border border-rose-700 bg-rose-950/40 p-3 text-sm text-rose-200">{error}</p>}
        {loading && !data && <p role="status" className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm text-[#aaa5c0]">Loading your staff dashboard…</p>}
        {data && (
          <>
            <nav aria-label="Workspace sections" className="mb-4 flex flex-wrap gap-2 border-b border-[#2c2f3d] pb-3">
              {([['overview', 'Overview'], ['work', dashboard === 'moderator' || dashboard === 'supermoderator' ? 'Moderation work' : dashboard === 'editor' || dashboard === 'chief-editor' ? 'Editorial work' : 'Operations'], ['tasks', 'My tasks'], ['notifications', `Notifications (${data.notifications.filter(item => !item.read).length})`]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setActive(key)} aria-current={active === key ? 'page' : undefined} className={`rounded-lg border px-3 py-2 text-xs font-extrabold ${active === key ? 'border-[#d8bf76] bg-[#231d3d] text-white' : 'border-[#2c2f3d] text-[#b9c2d4]'}`}>{label}</button>
              ))}
            </nav>

            {active === 'overview' && <OverviewPanel dashboard={dashboard} data={data} />}
            {active === 'work' && (
              dashboard === 'secondary-admin' ? <><SecondaryAdminWork data={data} reload={reload} />{(context?.permissions ?? []).includes('platform.manage_staff') && <div className="mt-6 border-t border-[#2c2f3d] pt-5"><StaffManagementPanel /></div>}</>
              : dashboard === 'chief-editor' ? <ChiefEditorWork data={data} reload={reload} />
              : dashboard === 'editor' ? <EditorWork data={data} />
              : dashboard === 'supermoderator' ? <SupermoderatorWork data={data} reload={reload} />
              : <ModeratorWork data={data} />
            )}
            {active === 'tasks' && <TaskBoard data={data} reload={reload} user={user} />}
            {active === 'notifications' && <NotificationsPanel data={data} />}
            {children}
          </>
        )}
      </div>
    </section>
  );
}

function OverviewPanel({ dashboard, data }: { dashboard: StaffDashboardKey; data: Dashboard }) {
  const overview = data.overview;
  const editorial = data.editorial;
  const moderation = data.moderation;
  const tone = TONE[dashboard];

  return (
    <div className="space-y-5">
      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Published stories" value={overview.publishedStories} tone="positive" />
          <StatCard label="Published chapters" value={overview.publishedChapters} />
          <StatCard label="Submissions awaiting review" value={overview.pendingSubmissions} tone={overview.pendingSubmissions ? 'warning' : 'positive'} />
          <StatCard label="Open user reports" value={overview.openReports} tone={overview.openReports ? 'warning' : 'positive'} />
          <StatCard label="Registered accounts" value={overview.totalAccounts} />
          <StatCard label="Scheduled chapters" value={overview.scheduledChapters} hint="Existing publishing automation" />
          <StatCard label="Active restrictions" value={overview.activeRestrictions} />
          <StatCard label="Pending appeals" value={overview.pendingAppeals} tone={overview.pendingAppeals ? 'warning' : 'default'} />
        </div>
      )}

      {editorial && dashboard !== 'editor' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
            <h3 className="text-sm font-black">Editorial queue</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Pending</span><b className="text-xl">{editorial.pendingCount}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Approved</span><b className="text-xl text-emerald-400">{editorial.decisionCounts.approved}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Rejected</span><b className="text-xl text-rose-400">{editorial.decisionCounts.rejected}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Turnaround</span><b className="text-xl text-amber-400">{editorial.averageTurnaroundHours === null ? '—' : `${editorial.averageTurnaroundHours}h`}</b></div>
            </div>
            <p className="mt-2 text-[13px] leading-4 opacity-65">{editorial.explanation}</p>
          </section>
          <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
            <h3 className="text-sm font-black">Workload distribution</h3>
            <div className="mt-3 space-y-2.5">
              {editorial.editorialWorkload.filter(item => item.openAssignments > 0 || item.reviewed > 0).map(item => (
                <ProgressMeter key={item.userId} label={`${item.name} · ${item.role}`} value={item.openAssignments + item.reviewed} max={Math.max(1, ...editorial.editorialWorkload.map(row => row.openAssignments + row.reviewed))} valueLabel={`${item.openAssignments} open · ${item.reviewed} reviewed`} tone={INKREALM_CHART_PALETTE[0]} />
              ))}
              {!editorial.editorialWorkload.some(item => item.openAssignments > 0 || item.reviewed > 0) && <p className="text-xs opacity-65">No editorial assignments or decisions recorded yet.</p>}
            </div>
          </section>
        </div>
      )}

      {moderation && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
            <h3 className="text-sm font-black">Moderation queue</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Open reports</span><b className="text-xl">{moderation.openReports.length}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Resolved</span><b className="text-xl text-emerald-400">{moderation.resolvedCount}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Escalated</span><b className="text-xl text-rose-400">{moderation.escalations}</b></div>
              <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[12px] uppercase opacity-65">Warnings</span><b className="text-xl text-amber-400">{moderation.enforcement.warnings}</b></div>
            </div>
            {moderation.repeatReporters.length > 0 && (
              <div className="mt-3">
                <p className="text-[13px] font-bold uppercase tracking-wider opacity-65">Accounts reported more than once</p>
                <ul className="mt-1 space-y-1 text-[13px]">
                  {moderation.repeatReporters.slice(0, 5).map(item => <li key={item.key}>{item.key.slice(0, 12)}… — {item.count} reports</li>)}
                </ul>
              </div>
            )}
          </section>
          <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
            <h3 className="text-sm font-black">Assigned guild activity</h3>
            {moderation.guildActivity.length ? (
              <ul className="mt-3 space-y-2 text-xs">
                {moderation.guildActivity.map(guild => (
                  <li key={guild.guildId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-current/15 p-2.5">
                    <b>{guild.name}</b>
                    <span className="opacity-75">{guild.posts} posts · {guild.replies} replies · {guild.hiddenPosts} hidden</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-xs opacity-65">No guilds are assigned to your account yet. Guild assignments are set by the Owner/Co-owner in Staff Management.</p>}
          </section>
        </div>
      )}

      {!data.overview && !data.editorial && !data.moderation && (
        <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm text-[#aaa5c0]">Your account currently has no dashboard permissions assigned. Contact the platform leadership.</p>
      )}
      <p className="text-[13px] opacity-60">Role emphasis: <span style={{ color: tone.accent }}>{tone.label}</span> · generated {new Date(data.generatedAt).toLocaleString()}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editorial work views                                               */
/* ------------------------------------------------------------------ */

function SubmissionCard({ item, data, canFinalize, onDone }: { item: NonNullable<Dashboard['editorial']>['pendingStories'][number]; data: Dashboard; canFinalize: boolean; onDone: () => void }) {
  return (
    <article className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-black">{item.title}</h4>
          <p className="mt-0.5 text-[13px] opacity-70">by {item.author} · {item.genres.join(', ') || 'No genres'} · submitted {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : '—'} ({item.ageHours}h ago)</p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[12px]">
          {item.firstChapterTitle && <span className="rounded-full border border-current/25 px-2 py-0.5">Ch 1: {item.firstChapterTitle}</span>}
          {item.assignedTo && <span className="rounded-full bg-[#2a2148] px-2 py-0.5 font-bold">{item.assignedTo === data.actor.userId ? 'Assigned to you' : `Assigned: ${item.assignedTo.slice(0, 8)}…`}</span>}
          {item.recommendation && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-300">{item.recommendation}</span>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`/story/${item.storyId}`} className="rounded-lg border border-[#343847] px-3 py-1.5 text-xs font-bold">Open story page ↗</a>
        {data.editorial?.canRecommend && <RecommendButton caseId={item.caseId} onDone={onDone} />}
        {data.editorial?.canRequestRevisions && <RevisionButton caseId={item.caseId} onDone={onDone} />}
        {canFinalize && (
          <>
            <button type="button" onClick={() => void finalizeReview(item.caseId, 'Approve', onDone)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black text-white">Approve via existing workflow</button>
            <button type="button" onClick={() => void finalizeReview(item.caseId, 'Reject', onDone)} className="rounded-lg border border-rose-500 px-3 py-1.5 text-xs font-black text-rose-300">Reject via existing workflow</button>
          </>
        )}
        {!canFinalize && !data.editorial?.canRecommend && !data.editorial?.canRequestRevisions && <span className="text-[13px] opacity-60">Read-only access to this submission.</span>}
      </div>
      {!canFinalize && <p className="mt-2 text-[13px] opacity-60">Final approval/rejection uses the existing moderation workflow and requires the finalize-approval permission (held by Owner, Co-owner and Chief Editor authority levels).</p>}
    </article>
  );
}

async function finalizeReview(caseId: string, decision: 'Approve' | 'Reject', onDone: () => void) {
  const notes = window.prompt(`${decision} this submission. Decision notes (required):`);
  if (!notes || notes.trim().length < 3) return;
  try {
    const { reviewSubmission } = await import('../lib/stories.functions');
    await reviewSubmission({ data: { caseId, decision, notes: notes.trim() } });
    onDone();
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'The existing workflow rejected this decision.');
  }
}

function RecommendButton({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} onClick={async () => {
      const notes = window.prompt('Recommend this submission for approval. Notes for the approving editor:');
      if (!notes || notes.trim().length < 5) return;
      setBusy(true);
      try {
        const { editorialRecommendApproval } = await import('../lib/staff.functions');
        await editorialRecommendApproval({ data: { caseId, notes: notes.trim() } });
        onDone();
      } catch (e) { window.alert(e instanceof Error ? e.message : 'Recommendation failed.'); } finally { setBusy(false); }
    }} className="rounded-lg bg-[#315da8] px-3 py-1.5 text-xs font-black text-white disabled:opacity-50">{busy ? 'Recording…' : 'Recommend approval'}</button>
  );
}

function RevisionButton({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [checks, setChecks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const options = ['Pacing', 'Character depth', 'World-building clarity', 'Dialogue', 'Grammar & typos', 'Content warnings', 'Synopsis accuracy', 'Chapter hook'];
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-black text-white">Request revisions</button>;
  return (
    <div className="mt-2 w-full rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
      <p className="text-[13px] font-black uppercase tracking-wider text-amber-300">Structured editorial feedback (does not approve or reject)</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(option => (
          <label key={option} className="flex items-center gap-1 rounded-full border border-current/20 px-2 py-0.5 text-[12px]">
            <input type="checkbox" checked={checks.includes(option)} onChange={() => setChecks(prev => (prev.includes(option) ? prev.filter(v => v !== option) : [...prev, option]))} />{option}
          </label>
        ))}
      </div>
      <textarea value={feedback} onChange={e => setFeedback(e.target.value)} rows={3} minLength={10} placeholder="Specific feedback for the author (min 10 characters)…" className="mt-2 w-full rounded-lg border border-current/20 bg-transparent p-2 text-xs" />
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy || feedback.trim().length < 10} onClick={async () => {
          setBusy(true);
          try {
            const { editorialRequestRevision } = await import('../lib/staff.functions');
            await editorialRequestRevision({ data: { caseId, feedback: feedback.trim(), checklist: checks } });
            setOpen(false); setFeedback(''); setChecks([]); onDone();
          } catch (e) { window.alert(e instanceof Error ? e.message : 'Revision request failed.'); } finally { setBusy(false); }
        }} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50">{busy ? 'Sending…' : 'Send revision request'}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-current/25 px-3 py-1.5 text-xs font-bold">Cancel</button>
      </div>
    </div>
  );
}

function EditorWork({ data }: { data: Dashboard }) {
  const [reloadKey, setReloadKey] = useState(0);
  const editorial = data.editorial;
  if (!editorial) return <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm opacity-70">Your account does not include editorial review permissions.</p>;
  const reload = () => setReloadKey(key => key + 1);
  void reloadKey;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My assignments" value={editorial.myAssignments.length} tone="info" hint="Submissions assigned to you" />
        <StatCard label="Awaiting review (all)" value={editorial.pendingCount} tone={editorial.pendingCount ? 'warning' : 'positive'} />
        <StatCard label="Completed reviews" value={editorial.decisionCounts.approved + editorial.decisionCounts.rejected} tone="positive" />
        <StatCard label="Revisions requested" value={editorial.decisionCounts.revisionsRequested} />
      </div>
      <section>
        <h3 className="mb-2 text-sm font-black">My assigned submissions</h3>
        {editorial.myAssignments.length ? <div className="space-y-3">{editorial.myAssignments.map(item => <SubmissionCard key={item.caseId} item={item} data={data} canFinalize={false} onDone={reload} />)}</div>
          : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">No submissions are assigned to you yet. A Chief Editor or the Owner/Co-owner assigns editorial work.</p>}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-black">All submissions awaiting review</h3>
        {editorial.pendingStories.length ? <div className="space-y-3">{editorial.pendingStories.map(item => <SubmissionCard key={item.caseId} item={item} data={data} canFinalize={editorial.canFinalize} onDone={reload} />)}</div>
          : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">The editorial queue is empty.</p>}
      </section>
      <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
        <h3 className="text-sm font-black">Editorial guidelines</h3>
        <ul className="mt-2 space-y-1 text-[13px] leading-4 opacity-75">
          <li>• Editors review assigned stories and chapters and give structured feedback. Requesting revisions leaves the submission open for resubmission.</li>
          <li>• "Recommend approval" records your recommendation for a finalizing editor — it never publishes anything.</li>
          <li>• Approval and rejection always go through the existing moderation workflow; publication and scheduled chapter publishing are untouched.</li>
          <li>• Do not contact authors outside the platform, and never disclose unpublished submissions.</li>
        </ul>
      </section>
    </div>
  );
}

function ChiefEditorWork({ data, reload }: { data: Dashboard; reload: () => void }) {
  const editorial = data.editorial;
  if (!editorial) return <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm opacity-70">Your account does not include editorial review permissions.</p>;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Pending submissions" value={editorial.pendingCount} tone={editorial.pendingCount ? 'warning' : 'positive'} />
        <StatCard label="Approved" value={editorial.decisionCounts.approved} tone="positive" />
        <StatCard label="Rejected" value={editorial.decisionCounts.rejected} />
        <StatCard label="Avg review turnaround" value={editorial.averageTurnaroundHours === null ? '—' : `${editorial.averageTurnaroundHours}h`} tone="info" />
      </div>
      <BarCompareChart
        title="Editor workload"
        subtitle="Open assignments and completed reviews per editor"
        unit="submissions"
        rangeLabel="Live"
        data={editorial.editorialWorkload.map(item => ({ name: item.name, open: item.openAssignments, reviewed: item.reviewed, revisions: item.revisions }))}
        xKey="name"
        series={[
          { key: 'open', label: 'Open assignments', color: '#a78bfa' },
          { key: 'reviewed', label: 'Reviewed', color: '#34d399' },
          { key: 'revisions', label: 'Revisions requested', color: '#f59e0b' },
        ]}
        note="Workload counts are derived from live submission cases and their assigned reviewer records."
      />
      <ChiefEditorAssignments data={data} reload={reload} />
      <section>
        <h3 className="mb-2 text-sm font-black">Editorial queue — all pending submissions</h3>
        {editorial.pendingStories.length ? <div className="space-y-3">{editorial.pendingStories.map(item => <SubmissionCard key={item.caseId} item={item} data={data} canFinalize={editorial.canFinalize} onDone={reload} />)}</div> : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">The editorial queue is empty.</p>}
      </section>
    </div>
  );
}

function ChiefEditorAssignments({ data, reload }: { data: Dashboard; reload: () => void }) {
  const [target, setTarget] = useState('');
  const editorial = data.editorial;
  if (!editorial) return null;
  const editors = editorial.editorialWorkload.filter(item => item.role === 'Editor' || item.role === 'Chief Editor');
  if (!editorial.canAssignEditors) return null;
  return (
    <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
      <h3 className="text-sm font-black">Assign editorial work</h3>
      <p className="mt-1 text-[13px] opacity-65">Choose an editor, then assign from any pending submission card below. Assignments are recorded in the audit trail.</p>
      <label className="mt-3 block text-xs font-bold">Assign to editor
        <select value={target} onChange={e => setTarget(e.target.value)} className="mt-1 w-full max-w-sm rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm">
          <option value="">Select an editor…</option>
          {editors.map(item => <option key={item.userId} value={item.userId}>{item.name} · {item.role} ({item.openAssignments} open)</option>)}
        </select>
      </label>
      {target && editorial.pendingStories.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {editorial.pendingStories.slice(0, 10).map(item => (
            <button key={item.caseId} type="button" onClick={async () => {
              try {
                const { assignModerationCase } = await import('../lib/stories.functions');
                await assignModerationCase({ data: { caseId: item.caseId, reviewerUserId: target, note: 'Assigned from the Chief Editor dashboard.' } });
                reload();
              } catch (e) { window.alert(e instanceof Error ? e.message : 'Assignment failed.'); }
            }} className="rounded-lg border border-[#4c3a85] px-3 py-1.5 text-[13px] font-bold">Assign “{item.title.slice(0, 28)}”</button>
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Moderation work views                                              */
/* ------------------------------------------------------------------ */

function ReportCard({ report, data, reload }: { report: NonNullable<Dashboard['moderation']>['openReports'][number]; data: Dashboard; reload: () => void }) {
  const moderation = data.moderation;
  // Hooks must run unconditionally — the early return comes after them.
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!moderation) return null;
  const act = async (status: string) => {
    setBusy(true);
    try {
      const { updatePlatformReport } = await import('../lib/help.functions');
      await updatePlatformReport({ data: { reportId: report.id, status: status as any, decision: note.trim().length >= 3 ? note.trim() : undefined } });
      reload();
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Report update failed.'); } finally { setBusy(false); }
  };
  return (
    <article className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-black">{report.reference} · {report.category}</h4>
          <p className="mt-0.5 text-[13px] opacity-70">{report.targetType} · reported by {report.reporter} · account {report.reported} · status {report.status}</p>
        </div>
        <div className="flex gap-1.5 text-[12px]">
          {report.assignedTo === data.actor.userId && <span className="rounded-full bg-[#2a2148] px-2 py-0.5 font-bold">Assigned to you</span>}
          {['Guild', 'Guild Post', 'Guild Reply'].includes(report.targetType) && <span className="rounded-full border border-current/25 px-2 py-0.5">Guild content</span>}
        </div>
      </div>
      {report.description && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 opacity-85">{report.description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {moderation.canReviewPosts && <button type="button" disabled={busy} onClick={() => void act('Under Investigation')} className="rounded-lg border border-[#343847] px-3 py-1.5 text-xs font-bold">Start investigation</button>}
        {moderation.canEscalate && <button type="button" disabled={busy} onClick={() => void act('Escalated')} className="rounded-lg border border-amber-500/60 px-3 py-1.5 text-xs font-bold text-amber-300">Escalate</button>}
        <button type="button" disabled={busy} onClick={() => void act('Resolved')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black text-white">Mark resolved</button>
        <button type="button" disabled={busy} onClick={() => void act('Dismissed')} className="rounded-lg border border-[#343847] px-3 py-1.5 text-xs font-bold">Dismiss</button>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Decision note (optional)" className="min-w-[180px] flex-1 rounded-lg border border-[#343847] bg-transparent px-2.5 py-1.5 text-xs" />
      </div>
    </article>
  );
}

function ModeratorWork({ data }: { data: Dashboard }) {
  const moderation = data.moderation;
  const [refresh, setRefresh] = useState(0);
  void refresh;
  // Hooks must run unconditionally — the early return comes after them.
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const report of moderation?.openReports ?? []) map.set(report.category || 'Other', (map.get(report.category || 'Other') ?? 0) + 1);
    return [...map.entries()].map(([name, value]) => ({ name, value }));
  }, [moderation]);
  if (!moderation) return <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm opacity-70">Your account does not include moderation permissions.</p>;
  const mine = moderation.openReports.filter(report => report.assignedTo === data.actor.userId);
  const others = moderation.openReports.filter(report => report.assignedTo !== data.actor.userId);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My assigned reports" value={mine.length} tone="info" />
        <StatCard label="Open reports" value={moderation.openReports.length} tone={moderation.openReports.length ? 'warning' : 'positive'} />
        <StatCard label="Resolved (recorded)" value={moderation.resolvedCount} tone="positive" />
        <StatCard label="Escalations" value={moderation.escalations} tone={moderation.escalations ? 'warning' : 'default'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <DonutChart title="Open reports by category" unit="reports" data={byCategory.length ? byCategory.slice(0, 8) : [{ name: 'No open reports', value: 0 }]} />
        <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
          <h3 className="text-sm font-black">Your assigned guilds</h3>
          {moderation.guildActivity.length ? <ul className="mt-2 space-y-2 text-xs">{moderation.guildActivity.map(guild => <li key={guild.guildId} className="flex justify-between gap-2 rounded-xl border border-current/15 p-2.5"><b>{guild.name}</b><span className="opacity-75">{guild.posts} posts · {guild.guildReports} reports</span></li>)}</ul> : <p className="mt-2 text-xs opacity-65">No guilds are assigned to your moderator account yet.</p>}
          <p className="mt-3 text-[13px] leading-4 opacity-65">As a Moderator you can warn accounts and suspend for up to 7 days within assigned communities. Escalate anything outside these limits.</p>
        </section>
      </div>
      <section>
        <h3 className="mb-2 text-sm font-black">Assigned to you</h3>
        {mine.length ? <div className="space-y-3">{mine.map(report => <ReportCard key={`${report.id}-${refresh}`} report={report} data={data} reload={() => setRefresh(v => v + 1)} />)}</div> : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">No reports are assigned to you right now.</p>}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-black">New & unassigned reports</h3>
        {others.length ? <div className="space-y-3">{others.map(report => <ReportCard key={`${report.id}-${refresh}`} report={report} data={data} reload={() => setRefresh(v => v + 1)} />)}</div> : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">No unassigned open reports.</p>}
      </section>
    </div>
  );
}

function SupermoderatorWork({ data, reload }: { data: Dashboard; reload: () => void }) {
  const moderation = data.moderation;
  const [target, setTarget] = useState('');
  if (!moderation) return <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm opacity-70">Your account does not include moderation permissions.</p>;
  const moderators = moderation.moderationWorkload.filter(item => item.role === 'Moderator' || item.role === 'Supermoderator');
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open reports" value={moderation.openReports.length} tone={moderation.openReports.length ? 'warning' : 'positive'} />
        <StatCard label="Escalated" value={moderation.escalations} tone={moderation.escalations ? 'danger' : 'positive'} />
        <StatCard label="Resolved" value={moderation.resolvedCount} tone="positive" />
        <StatCard label="Warnings issued" value={moderation.enforcement.warnings} />
      </div>
      <BarCompareChart
        title="Moderator workload"
        subtitle="Open assignments, resolved cases and escalations per moderator"
        unit="cases"
        rangeLabel="Live"
        data={moderation.moderationWorkload.map(item => ({ name: item.name, open: item.openAssignments, resolved: item.resolved, escalations: item.escalations }))}
        xKey="name"
        series={[
          { key: 'open', label: 'Open assignments', color: '#38bdf8' },
          { key: 'resolved', label: 'Resolved', color: '#34d399' },
          { key: 'escalations', label: 'Escalations', color: '#fb7185' },
        ]}
        note="Repeat reports are measured per reported account id; a repeat is two or more reports naming the same account. Average response time is only calculated where both the report creation time and a resolved record’s creation time exist."
      />
      {moderation.canAssignTasks && (
        <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
          <h3 className="text-sm font-black">Moderator supervision — assign a report</h3>
          <p className="mt-1 text-[13px] opacity-65">Choose a moderator, then assign any open report below. Escalated reports are those marked for higher authority.</p>
          <label className="mt-3 block text-xs font-bold">Assign to moderator
            <select value={target} onChange={e => setTarget(e.target.value)} className="mt-1 w-full max-w-sm rounded-xl border border-[#3c3260] bg-[#0f0d20] p-2.5 text-sm">
              <option value="">Select a moderator…</option>
              {moderators.map(item => <option key={item.userId} value={item.userId}>{item.name} · {item.role} ({item.openAssignments} open)</option>)}
            </select>
          </label>
          {target && moderation.openReports.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {moderation.openReports.slice(0, 12).map(report => (
                <button key={report.id} type="button" onClick={async () => {
                  try {
                    const { assignReport } = await import('../lib/staff.functions');
                    await assignReport({ data: { reportId: report.id, reviewerUserId: target } });
                    reload();
                  } catch (e) { window.alert(e instanceof Error ? e.message : 'Assignment failed.'); }
                }} className="rounded-lg border border-[#4c3a85] px-3 py-1.5 text-[13px] font-bold">Assign {report.reference}</button>
              ))}
            </div>
          )}
        </section>
      )}
      <section>
        <h3 className="mb-2 text-sm font-black">Open reports</h3>
        {moderation.openReports.length ? <div className="space-y-3">{moderation.openReports.map(report => <ReportCard key={report.id} report={report} data={data} reload={reload} />)}</div> : <p className="rounded-2xl border border-dashed border-[#343847] p-6 text-xs opacity-70">No open reports.</p>}
      </section>
      <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
        <h3 className="text-sm font-black">Community health</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Active restrictions" value={moderation.enforcement.active} />
          <StatCard label="Suspensions recorded" value={moderation.enforcement.suspensions} />
          <StatCard label="Guilds assigned to you" value={moderation.guildActivity.length} />
          <StatCard label="Guild reports (open)" value={moderation.openReports.filter(report => ['Guild', 'Guild Post', 'Guild Reply'].includes(report.targetType)).length} />
        </div>
      </section>
    </div>
  );
}

function SecondaryAdminWork({ data, reload }: { data: Dashboard; reload: () => void }) {
  const overview = data.overview;
  const moderation = data.moderation;
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const assignments = useMemo(() => {
    const rows: { label: string; count: number; tone: 'warning' | 'info' | 'danger' | 'positive' }[] = [];
    if (!overview) return rows;
    rows.push({ label: 'Submissions awaiting decision', count: overview.pendingSubmissions, tone: overview.pendingSubmissions ? 'warning' : 'positive' });
    rows.push({ label: 'Open user reports', count: overview.openReports, tone: overview.openReports ? 'warning' : 'positive' });
    rows.push({ label: 'Active restrictions', count: overview.activeRestrictions, tone: 'info' });
    rows.push({ label: 'Pending appeals', count: overview.pendingAppeals, tone: overview.pendingAppeals ? 'danger' : 'positive' });
    return rows;
  }, [overview]);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {assignments.map(item => <StatCard key={item.label} label={item.label} value={item.count} tone={item.tone} />)}
      </div>
      {overview && (
        <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
          <h3 className="text-sm font-black">Operations overview</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Published stories" value={overview.publishedStories} />
            <StatCard label="Published chapters" value={overview.publishedChapters} />
            <StatCard label="Scheduled chapters" value={overview.scheduledChapters} />
            <StatCard label="Published announcements" value={overview.publishedAnnouncements} />
          </div>
        </section>
      )}
      <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
        <h3 className="text-sm font-black">Company-wide announcements</h3>
        <p className="mt-1 text-[13px] opacity-65">Publish an announcement to all members. Scheduling is available in the Announcements section of the Operations panel.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={syncing} onClick={async () => {
            const title = window.prompt('Announcement title:');
            if (!title || title.trim().length < 3) return;
            const body = window.prompt('Announcement body:');
            if (!body || body.trim().length < 10) return;
            setSyncing(true); setSyncNote('');
            try {
              const { createPlatformAnnouncement } = await import('../lib/stories.functions');
              const result = await createPlatformAnnouncement({ data: { title: title.trim(), body: body.trim(), audience: 'Everyone', publishNow: true } });
              setSyncNote(`Announcement published. In-app notifications created: ${result.notified}.`);
              reload();
            } catch (e) { setSyncNote(e instanceof Error ? e.message : 'Announcement could not be published.'); } finally { setSyncing(false); }
          }} className="rounded-xl bg-[#315da8] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{syncing ? 'Publishing…' : '+ Publish announcement'}</button>
          <a href="#/admin" className="rounded-xl border border-[#343847] px-4 py-2 text-xs font-bold text-[#c1c8d8]">Announcements manager ↗</a>
        </div>
        {syncNote && <p role="status" className="mt-2 text-xs opacity-80">{syncNote}</p>}
      </section>
      {moderation && (
        <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
          <h3 className="text-sm font-black">Guild oversight</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <StatCard label="Open guild reports" value={moderation.openReports.filter(report => ['Guild', 'Guild Post', 'Guild Reply'].includes(report.targetType)).length} />
            <StatCard label="Escalated reports" value={moderation.escalations} tone={moderation.escalations ? 'warning' : 'positive'} />
            <StatCard label="Resolved reports" value={moderation.resolvedCount} tone="positive" />
          </div>
        </section>
      )}
      {data.staff && (
        <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
          <h3 className="text-sm font-black">Team workload snapshot</h3>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div><p className="text-[13px] font-bold uppercase tracking-wider opacity-65">Editorial</p>{data.staff.editorialTeam.length ? data.staff.editorialTeam.map(item => <p key={item.userId} className="mt-1 text-xs">{item.name} · {item.role} — {item.openAssignments} open, {item.reviewed} reviewed</p>) : <p className="mt-1 text-xs opacity-65">No editors appointed.</p>}</div>
            <div><p className="text-[13px] font-bold uppercase tracking-wider opacity-65">Moderation</p>{data.staff.moderationTeam.length ? data.staff.moderationTeam.map(item => <p key={item.userId} className="mt-1 text-xs">{item.name} · {item.role} — {item.openAssignments} open, {item.resolved} resolved</p>) : <p className="mt-1 text-xs opacity-65">No moderators appointed.</p>}</div>
          </div>
        </section>
      )}
      <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
        <h3 className="text-sm font-black">User management & profile access</h3>
        <p className="mt-1 text-[13px] opacity-65">Users & hierarchy, enforcement, appeals and audit records are available in the operations areas below your overview.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="#/admin" className="rounded-xl border border-[#343847] px-4 py-2 text-xs font-bold text-[#c1c8d8]">Users & hierarchy ↗</a>
          <a href="#/admin" className="rounded-xl border border-[#343847] px-4 py-2 text-xs font-bold text-[#c1c8d8]">Enforcement ↗</a>
          <a href="#/admin" className="rounded-xl border border-[#343847] px-4 py-2 text-xs font-bold text-[#c1c8d8]">Audit log ↗</a>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Staff task board                                                   */
/* ------------------------------------------------------------------ */

function TaskBoard({ data, reload, user }: { data: Dashboard; reload: () => void; user: any }) {
  const [tasks, setTasks] = useState<TaskList | null>(null);
  const [directory, setDirectory] = useState<StaffDirectory>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ title: '', taskType: 'Editorial' as 'Editorial' | 'Moderation' | 'Administrative', assignedToUserId: '', priority: 'Normal' as 'Low' | 'Normal' | 'High' | 'Urgent', deadline: '', details: '' });

  const loadTasks = async (nextScope = scope) => {
    setLoading(true);
    setError('');
    try {
      const [list, staff] = await Promise.all([listStaffTasks({ data: { scope: nextScope } }), listStaffDirectory().catch(() => [] as StaffDirectory)]);
      setTasks(list);
      setDirectory(staff);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tasks could not be loaded.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void loadTasks(scope); }, [scope]);

  const canAssign = Boolean(tasks?.synced && tasks.canAssign);
  const board = tasks?.synced ? STAFF_TASK_STATUSES.filter(status => ['Assigned', 'In Progress', 'Awaiting Review', 'Escalated'].includes(status)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black">Staff task system</h3>
          <p className="mt-1 text-[13px] opacity-70">Editorial and moderation tasks are tracked separately from author tasks. Priorities, deadlines, escalation and overdue state are visible only to authorized staff.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['mine', 'all'] as const).map(option => <button key={option} type="button" onClick={() => setScope(option)} aria-pressed={scope === option} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${scope === option ? 'border-[#d8bf76] bg-[#231d3d]' : 'border-[#343847]'}`}>{option === 'mine' ? 'Assigned to me' : 'Team tasks'}</button>)}
          {canAssign && <button type="button" onClick={() => setShowNew(v => !v)} className="rounded-lg bg-[#315da8] px-3 py-1.5 text-xs font-bold text-white">{showNew ? 'Close' : '+ Assign task'}</button>}
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-rose-700 bg-rose-950/40 p-3 text-xs text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-700 bg-emerald-950/30 p-3 text-xs text-emerald-200">{notice}</p>}

      {tasks && !tasks.synced && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-5">
          <h4 className="font-black text-amber-300">Staff tasks need the schema sync</h4>
          <p className="mt-1 text-xs leading-5 opacity-85">The Staff Tasks table is forward-declared in <code>zite.schema.json</code> (with task type, priority, deadline, progress, internal notes and related records). Until the live database is synced, no task can be stored — the board reports this honestly instead of keeping temporary data elsewhere. {tasks.message}</p>
          <p className="mt-2 text-[13px] opacity-70">Task counters from the dashboard: {data.tasks.total} total · {data.tasks.mine} mine · {data.tasks.overdue} overdue.</p>
        </div>
      )}

      {showNew && canAssign && (
        <form onSubmit={async event => {
          event.preventDefault();
          setNotice(''); setError('');
          try {
            await createStaffTask({ data: { title: form.title, taskType: form.taskType, assignedToUserId: form.assignedToUserId, priority: form.priority, deadline: form.deadline ? new Date(form.deadline).toISOString() : '', details: form.details } });
            setNotice('Task assigned and notification sent.');
            setForm({ title: '', taskType: form.taskType, assignedToUserId: '', priority: 'Normal', deadline: '', details: '' });
            setShowNew(false);
            await loadTasks(scope); reload();
          } catch (e) { setError(e instanceof Error ? e.message : 'Task could not be assigned.'); }
        }} className="grid gap-2 rounded-2xl border border-[#4c3a85] bg-[#15122e] p-4 md:grid-cols-2">
          <label className="text-xs font-bold">Task title<input required minLength={3} value={form.title} onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm" /></label>
          <label className="text-xs font-bold">Task type
            <select value={form.taskType} onChange={e => setForm(prev => ({ ...prev, taskType: e.target.value as typeof form.taskType }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm">
              {['Editorial', 'Moderation', 'Administrative'].map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Assign to
            <select required value={form.assignedToUserId} onChange={e => setForm(prev => ({ ...prev, assignedToUserId: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm">
              <option value="">Select staff member…</option>
              {directory.map(member => <option key={member.userId} value={member.userId}>{member.name} · {member.primaryRole}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Priority
            <select value={form.priority} onChange={e => setForm(prev => ({ ...prev, priority: e.target.value as typeof form.priority }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm">
              {['Low', 'Normal', 'High', 'Urgent'].map(priority => <option key={priority}>{priority}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Deadline (optional)<input type="datetime-local" value={form.deadline} onChange={e => setForm(prev => ({ ...prev, deadline: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm" /></label>
          <label className="text-xs font-bold md:col-span-2">Details<textarea rows={2} value={form.details} onChange={e => setForm(prev => ({ ...prev, details: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#3c3260] bg-[#0f0d20] p-2 text-sm" /></label>
          <button type="submit" className="rounded-lg bg-[#315da8] px-4 py-2 text-xs font-bold text-white md:col-span-2">Assign task</button>
        </form>
      )}

      {loading && !tasks && <p className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-6 text-sm opacity-70">Loading staff tasks…</p>}

      {tasks?.synced && (
        <>
          <div className="grid gap-3 lg:grid-cols-4">
            {board.map(status => (
              <section key={status} className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-3">
                <h4 className="flex items-center justify-between text-xs font-black uppercase tracking-wider opacity-80">{status}<span className="rounded-full border border-current/25 px-2 py-0.5">{tasks.tasks.filter(task => task.status === status).length}</span></h4>
                <div className="mt-2 space-y-2">
                  {tasks.tasks.filter(task => task.status === status).map(task => (
                    <article key={task.id} className={`rounded-xl border p-2.5 text-xs ${task.overdue ? 'border-rose-500/60 bg-rose-500/5' : 'border-current/15'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <b>{task.title}</b>
                        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-black uppercase ${task.priority === 'Urgent' ? 'bg-rose-500/25 text-rose-300' : task.priority === 'High' ? 'bg-amber-500/25 text-amber-300' : 'border border-current/25'}`}>{task.priority}</span>
                      </div>
                      <p className="mt-1 text-[12px] opacity-65">{task.taskType} · {task.assignedToName}{task.deadline ? ` · due ${new Date(task.deadline).toLocaleString()}` : ''}{task.overdue ? ' · OVERDUE' : ''}</p>
                      {task.details && <p className="mt-1 line-clamp-2 text-[13px] opacity-80">{task.details}</p>}
                      <div className="mt-2 flex items-center gap-2 text-[12px]">
                        <ProgressMeter label="Progress" value={task.progressPercent} max={100} valueLabel={`${task.progressPercent}%`} tone="#8b5cf6" />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {(['In Progress', 'Awaiting Review', 'Completed', 'Escalated'] as const).map(next => (
                          <button key={next} type="button" onClick={async () => {
                            try { await updateStaffTask({ data: { taskId: task.id, status: next } }); await loadTasks(scope); reload(); }
                            catch (e) { setError(e instanceof Error ? e.message : 'Task update failed.'); }
                          }} className="rounded border border-current/25 px-1.5 py-0.5 font-bold">{next === 'Awaiting Review' ? 'Awaiting review' : next}</button>
                        ))}
                      </div>
                    </article>
                  ))}
                  {!tasks.tasks.some(task => task.status === status) && <p className="text-[12px] opacity-50">No tasks.</p>}
                </div>
              </section>
            ))}
          </div>
          {tasks.tasks.some(task => task.status === 'Completed' || task.status === 'Cancelled') && (
            <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-3">
              <h4 className="text-xs font-black uppercase tracking-wider opacity-75">Completed & cancelled</h4>
              <ul className="mt-2 space-y-1 text-[13px]">
                {tasks.tasks.filter(task => task.status === 'Completed' || task.status === 'Cancelled').map(task => <li key={task.id}>{task.status} · {task.title} · {task.assignedToName}</li>)}
              </ul>
            </section>
          )}
          <p className="text-[13px] opacity-60">Allowed transitions: New → Assigned → In Progress → Awaiting Review → Completed (or Escalated at any open stage). Every change is audited and escalated/review tasks notify leadership.</p>
        </>
      )}
    </div>
  );
}

function NotificationsPanel({ data }: { data: Dashboard }) {
  return (
    <section className="rounded-2xl border border-[#2c2f3d] bg-[#111320] p-4">
      <h3 className="text-sm font-black">Staff notifications</h3>
      <p className="mt-1 text-[13px] opacity-65">Role-relevant notices: new editorial assignments, escalated reports, reassigned cases, approaching deadlines, appointments, permission changes and admin announcements.</p>
      <ul className="mt-3 space-y-2 text-xs">
        {data.notifications.map(item => (
          <li key={item.id} className={`rounded-xl border p-2.5 ${item.read ? 'border-current/15 opacity-75' : 'border-[#d8bf76]/50 bg-[#231d3d]'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><b>{item.title}</b><span className="text-[12px] opacity-60">{item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}</span></div>
            <p className="mt-1 text-[13px] leading-4 opacity-85">{item.message}</p>
          </li>
        ))}
        {!data.notifications.length && <li className="rounded-xl border border-dashed border-current/20 p-5 text-center text-xs opacity-60">No staff notifications yet.</li>}
      </ul>
    </section>
  );
}
