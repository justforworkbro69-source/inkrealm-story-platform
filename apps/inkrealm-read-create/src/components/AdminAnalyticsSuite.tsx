import { useEffect, useMemo, useState } from 'react';
import { getAdminAnalyticsSuite, exportAdminAnalytics } from '../lib/analytics.functions';
import { LineTrendChart, BarCompareChart, DonutChart, HeatmapCalendar, StatCard, ProgressMeter, INKREALM_CHART_PALETTE } from '@project/components/charts/ChartKit';

type Suite = Awaited<ReturnType<typeof getAdminAnalyticsSuite>>;
type Period = 7 | 30 | 90;

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
};

export default function AdminAnalyticsSuite({ compact = false }: { compact?: boolean }) {
  const [days, setDays] = useState<Period>(30);
  const [data, setData] = useState<Suite | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [section, setSection] = useState<'growth' | 'publishing' | 'engagement' | 'genres' | 'guilds' | 'health'>('growth');
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState('');

  const load = (period: Period = days) => {
    setLoading(true);
    setError('');
    getAdminAnalyticsSuite({ data: { days: period } })
      .then(setData)
      .catch(e => setError(e instanceof Error ? e.message : 'Analytics could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { void load(days); }, [days]);

  const download = async () => {
    setExporting(true);
    setExportNote('');
    try {
      const result = await exportAdminAnalytics({ data: { days } });
      const blob = new Blob([result.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExportNote(`Exported ${result.filename}. ${result.note}`);
    } catch (e) {
      setExportNote(e instanceof Error ? e.message : 'Export requires the analytics export permission.');
    } finally {
      setExporting(false);
    }
  };

  const heatmapDays = useMemo(() => (data ? data.series.map(point => ({ day: point.day, value: point.opens })) : []), [data]);
  const sections: { key: typeof section; label: string }[] = [
    { key: 'growth', label: 'Growth & reading activity' },
    { key: 'publishing', label: 'Publishing performance' },
    { key: 'engagement', label: 'Engagement' },
    { key: 'genres', label: 'Genres' },
    { key: 'guilds', label: 'Guilds & community' },
    { key: 'health', label: 'Platform health' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[12px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Analytics & Reports</p>
          <h3 className="mt-1 text-lg font-black">Platform analytics suite</h3>
          <p className="mt-1 max-w-2xl text-xs opacity-70">Every figure is read live from platform records. Recorded page views are never labelled as unique readers, and missing instrumentation is called out in the notes.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([7, 30, 90] as Period[]).map(period => (
            <button key={period} type="button" onClick={() => setDays(period)} aria-pressed={days === period} className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${days === period ? 'border-[#9c7bff] bg-[#4c2d8e] text-white' : 'border-current/25 opacity-80'}`}>{period} days</button>
          ))}
          <button type="button" onClick={() => void load()} className="rounded-xl border border-current/25 px-3 py-1.5 text-xs font-bold">Refresh</button>
          <button type="button" onClick={() => void download()} disabled={exporting} className="rounded-xl bg-[#5D3FD3] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{exporting ? 'Exporting…' : 'Export CSV'}</button>
        </div>
      </div>
      {exportNote && <p role="status" className="rounded-xl border border-current/20 p-2 text-xs opacity-85">{exportNote}</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-500/50 p-3 text-sm text-rose-300">{error}</p>}
      {loading && !data && <p role="status" className="rounded-2xl border border-current/15 p-6 text-sm opacity-70">Loading platform analytics…</p>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Recorded chapter opens" value={data.totals.recordedOpens} hint="Page-view events, not unique readers" tone="info" />
            <StatCard label="Reading sessions recorded" value={data.totals.recordingSessions} hint="Reading-signal rows, not active users" />
            <StatCard label="Unique readers recorded" value={data.totals.uniqueReadersRecorded} hint="Peak daily distinct reader ids on reading signals" tone="positive" />
            <StatCard label="Reading time recorded" value={formatDuration(data.totals.readingSeconds)} hint="Sum of recorded session durations" />
          </div>
          <nav aria-label="Analytics sections" className="flex flex-wrap gap-2 border-b border-current/15 pb-2">
            {sections.map(item => (
              <button key={item.key} type="button" onClick={() => setSection(item.key)} aria-current={section === item.key ? 'page' : undefined} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${section === item.key ? 'border-[#9c7bff] bg-[#3a2b66] text-white' : 'border-current/20 opacity-75'}`}>{item.label}</button>
            ))}
          </nav>

          {section === 'growth' && (
            <div className="space-y-4">
              <LineTrendChart
                title="Reading activity over time"
                subtitle="Daily recorded chapter opens, reading sessions, completions and unique readers recorded"
                unit="count / day"
                rangeLabel={`${days}-day view (UTC)`}
                data={data.series}
                xKey="day"
                series={[
                  { key: 'opens', label: 'Chapter opens', color: '#8b5cf6' },
                  { key: 'sessions', label: 'Reading sessions', color: '#38bdf8' },
                  { key: 'completions', label: 'Completions recorded', color: '#34d399' },
                  { key: 'readersRecorded', label: 'Unique readers recorded', color: '#f59e0b' },
                ]}
                note="Chapter opens are recorded page views. Unique readers recorded counts distinct reader ids on reading-signal records only."
              />
              <HeatmapCalendar
                title="Daily chapter-open heatmap"
                subtitle="Recorded chapter-open intensity by day"
                unit="opens"
                rangeLabel={`${days} days`}
                days={heatmapDays}
              />
              <LineTrendChart
                title="Platform growth signals"
                subtitle="New stories created, chapters published and member profiles created"
                unit="count / day"
                rangeLabel={`${days}-day view`}
                data={data.growth}
                xKey="day"
                series={[
                  { key: 'storiesCreated', label: 'Stories created', color: '#a78bfa' },
                  { key: 'chaptersPublished', label: 'Chapters published', color: '#34d399' },
                  { key: 'profilesCreated', label: 'Member profiles created', color: '#f59e0b' },
                ]}
                note="Account creation timestamps are not exposed by the auth directory, so account growth is represented by member profiles created."
              />
            </div>
          )}

          {section === 'publishing' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Submissions awaiting decision" value={data.publishing.openSubmissions} tone={data.publishing.openSubmissions > 0 ? 'warning' : 'positive'} />
                <StatCard label="Approved submissions" value={data.publishing.approved} tone="positive" />
                <StatCard label="Rejected submissions" value={data.publishing.rejected} />
                <StatCard label="Average review turnaround" value={data.publishing.averageTurnaroundHours === null ? '—' : `${data.publishing.averageTurnaroundHours}h`} hint="Age of decided submission records at read time" tone="info" />
              </div>
              <BarCompareChart
                title="Submission decisions over time"
                subtitle="Submissions received, decisions recorded and chapters published"
                unit="count / day"
                rangeLabel={`${days}-day view`}
                data={data.publishing.submissionSeries}
                xKey="day"
                series={[
                  { key: 'submitted', label: 'Submissions received', color: '#8b5cf6' },
                  { key: 'decided', label: 'Decisions recorded', color: '#38bdf8' },
                  { key: 'publishedChapters', label: 'Chapters published', color: '#34d399' },
                ]}
                note={data.publishing.turnaroundNote}
              />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Revisions requested" value={data.publishing.revisionsRequested} hint="Editorial revision requests logged" />
                <StatCard label="Published stories" value={data.health.publishedStories} />
                <StatCard label="Scheduled chapters" value={data.publishing.scheduledChapters} hint="Queued through the existing publishing automation" />
                <StatCard label="Average opens per chapter" value={data.publishing.averageOpensPerChapter} hint={`${data.publishing.chaptersWithOpens} chapters have recorded opens`} />
              </div>
            </div>
          )}

          {section === 'engagement' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Visible comments" value={data.engagementTotals.comments} />
                <StatCard label="Ratings recorded" value={data.engagementTotals.ratings} hint={data.engagementTotals.averageRating !== null ? `Average ${data.engagementTotals.averageRating} ★` : 'No ratings yet'} />
                <StatCard label="Story favourites" value={data.engagementTotals.favorites} tone="positive" />
                <StatCard label="Author follows" value={data.engagementTotals.authorFollows} tone="positive" />
              </div>
              <LineTrendChart
                title="Community engagement over time"
                subtitle="Comments, library actions, guild posts and guild replies recorded per day"
                unit="count / day"
                rangeLabel={`${days}-day view`}
                data={data.engagement}
                xKey="day"
                series={[
                  { key: 'comments', label: 'Comments & reviews', color: '#fb7185' },
                  { key: 'libraryActions', label: 'Library actions', color: '#38bdf8' },
                  { key: 'guildPosts', label: 'Guild posts', color: '#a78bfa' },
                  { key: 'guildReplies', label: 'Guild replies', color: '#34d399' },
                ]}
              />
              <DonutChart
                title="Community actions breakdown"
                subtitle="Recorded totals for the current period (all-time counts for library, follows and ratings)"
                unit="actions"
                data={[
                  { name: 'Comments & reviews', value: data.engagementTotals.comments },
                  { name: 'Story favourites', value: data.engagementTotals.favorites },
                  { name: 'Story follows', value: data.engagementTotals.following },
                  { name: 'Author follows', value: data.engagementTotals.authorFollows },
                  { name: 'Ratings', value: data.engagementTotals.ratings },
                ]}
                centerLabel="actions"
              />
            </div>
          )}

          {section === 'genres' && (
            <div className="space-y-4">
              <BarCompareChart
                title="Published stories and recorded opens by primary genre"
                subtitle="Top genres across the published catalogue"
                unit="count"
                rangeLabel="All published stories"
                horizontal
                height={Math.max(260, Math.min(520, data.genres.length * 30))}
                data={data.genres.slice(0, 14).map(row => ({ genre: row.genre, opens: row.opens, stories: row.stories, chapters: row.chapters }))}
                xKey="genre"
                series={[
                  { key: 'opens', label: 'Recorded opens', color: '#8b5cf6' },
                  { key: 'chapters', label: 'Published chapters', color: '#34d399' },
                  { key: 'stories', label: 'Published stories', color: '#f59e0b' },
                ]}
                note="Genres use each story’s primary genre where set, otherwise its first catalogue genre."
              />
              <DonutChart
                title="Share of recorded opens by genre"
                subtitle="Top 7 genres by cumulative recorded opens"
                unit="opens"
                data={data.genres.slice(0, 7).map(row => ({ name: row.genre, value: row.opens }))}
              />
            </div>
          )}

          {section === 'guilds' && (
            <div className="space-y-4">
              {!data.guilds.synced ? (
                <p className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-4 text-sm">Guild tables are forward-declared in the schema and require the pending schema sync to populate guild totals. Guild Hall post and reply activity from the existing community tables is shown below.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard label="Guilds" value={data.guilds.total} hint={`${data.guilds.active} active`} />
                  <StatCard label="Guild memberships" value={data.guilds.members} tone="positive" />
                  <StatCard label="Guild posts" value={data.guilds.posts} />
                  <StatCard label="Guild replies" value={data.guilds.replies} />
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <StatCard label="Guild-related reports" value={data.guilds.reportedItems} tone={data.guilds.reportedItems ? 'warning' : 'default'} />
                <StatCard label="Hidden guild posts" value={data.health.hiddenGuildPosts} hint="Posts hidden by moderation" />
              </div>
              <LineTrendChart
                title="Guild Hall activity"
                subtitle="Guild posts and replies recorded per day"
                unit="count / day"
                rangeLabel={`${days}-day view`}
                data={data.engagement}
                xKey="day"
                series={[
                  { key: 'guildPosts', label: 'Guild posts', color: '#a78bfa' },
                  { key: 'guildReplies', label: 'Guild replies', color: '#22d3ee' },
                ]}
              />
            </div>
          )}

          {section === 'health' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Open submissions" value={data.health.openSubmissions} tone={data.health.openSubmissions ? 'warning' : 'positive'} />
                <StatCard label="Pending user reports" value={data.health.pendingReports} tone={data.health.pendingReports ? 'warning' : 'positive'} hint={`${data.health.escalatedReports} escalated`} />
                <StatCard label="Active restrictions" value={data.health.activeRestrictions} tone={data.health.activeRestrictions ? 'info' : 'default'} />
                <StatCard label="Pending appeals" value={data.health.pendingAppeals} tone={data.health.pendingAppeals ? 'warning' : 'positive'} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-current/15 p-4">
                  <h3 className="text-sm font-black">Staff distribution by role</h3>
                  <div className="mt-3 space-y-3">
                    {Object.entries(data.health.staffByRole).length ? Object.entries(data.health.staffByRole).map(([role, count], index) => (
                      <ProgressMeter key={role} label={role} value={count} max={Math.max(1, ...Object.values(data.health.staffByRole))} valueLabel={`${count} staff`} tone={INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length]} />
                    )) : <p className="text-xs opacity-65">No delegated staff roles recorded yet.</p>}
                  </div>
                </section>
                <section className="rounded-2xl border border-current/15 p-4">
                  <h3 className="text-sm font-black">Reported content breakdown</h3>
                  <DonutChart
                    title="Account & moderation queues"
                    unit="records"
                    height={180}
                    data={[
                      { name: 'Open submissions', value: data.health.openSubmissions },
                      { name: 'Pending reports', value: data.health.pendingReports },
                      { name: 'Active restrictions', value: data.health.activeRestrictions },
                      { name: 'Pending appeals', value: data.health.pendingAppeals },
                    ]}
                  />
                </section>
              </div>
            </div>
          )}

          {!compact && (
            <section className="rounded-2xl border border-current/15 p-4">
              <h3 className="text-sm font-black">Measurement notes & data honesty</h3>
              <ul className="mt-2 space-y-1 text-xs opacity-75">
                {data.notes.map(note => <li key={note}>• {note}</li>)}
                <li>• {data.revenue.note}</li>
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
