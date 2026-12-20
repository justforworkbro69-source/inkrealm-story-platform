import { useEffect, useState } from 'react';
import { getStudioAnalyticsInsights } from '../lib/studio.functions';
import { BarCompareChart, DonutChart, StatCard, ChartLoadingState, ChartErrorState, ProgressMeter } from '@project/components/charts/ChartKit';

type Insights = Awaited<ReturnType<typeof getStudioAnalyticsInsights>>;
type Novels = { id: string; title: string; storyId?: string }[];

/**
 * Author-facing deep insights for one author-owned story. Every metric is
 * labelled with what the instrumentation can actually measure: recorded
 * chapter opens are page views (never unique readers), and completion or
 * reading-time panels explain when reading-signal rows are missing.
 */
export default function StudioInsightsPanel({ novels }: { novels: Novels }) {
  const [storyId, setStoryId] = useState('');
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!novels.length) { setStoryId(''); setData(null); return; }
    if (!novels.some(novel => novel.id === storyId)) setStoryId(novels[0].id);
  }, [novels, storyId]);

  const load = () => {
    if (!storyId) return;
    setLoading(true);
    setError('');
    getStudioAnalyticsInsights({ data: { storyId } })
      .then(result => setData(result))
      .catch(e => setError(e instanceof Error ? e.message : 'Insights could not load'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [storyId]);

  if (!novels.length) return null;
  const selected = novels.find(novel => novel.id === storyId);

  return (
    <section className="inkrealm-ds mt-7 border-t border-[var(--line)] pt-5" aria-label="Story insights">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">DEEPER AUTHOR INSIGHTS</p>
          <h2 className="section-title mt-1">Story insights</h2>
          <p className="mt-1 max-w-2xl text-xs muted">Chapter-by-chapter retention, weekday reading patterns and reader feedback themes for one of your published stories. Each panel states which records it reads so you always know how a number was produced.</p>
        </div>
        <div className="flex items-end gap-2">
          <label className="text-[13px] muted">
            <span className="block font-bold uppercase tracking-wider">Story</span>
            <select value={storyId} onChange={e => setStoryId(e.target.value)} className="mt-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-xs">
              {novels.map(novel => <option key={novel.id} value={novel.id}>{novel.title}{novel.storyId ? ` · ${novel.storyId}` : ''}</option>)}
            </select>
          </label>
          <button type="button" onClick={load} className="secondary-btn text-xs">Refresh</button>
        </div>
      </div>

      {loading && !data && <div className="mt-4"><ChartLoadingState label="Reading your story's recorded activity…" /></div>}
      {error && <div className="mt-4"><ChartErrorState message={error} onRetry={load} /></div>}
      {data && !error && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Recorded chapter opens" value={data.totalRecordedOpens} hint="Page views from Chapter Open Events — not unique readers" />
            <StatCard label="Reading-session records" value={data.totalReadingSessions} hint="Rows in Chapter Reading Signals" tone="info" />
            <StatCard label="Published chapters" value={data.chapterRetention.length} hint={data.cadence ? `Avg ${data.cadence.wordsPerPublishedChapter.toLocaleString()} words / chapter` : 'No published chapters yet'} />
            <StatCard label="Average rating" value={data.reviewSummary.averageRating ?? '—'} hint={`${data.reviewSummary.ratingCount} rating(s) · ${data.reviewSummary.commentCount} comment(s)`} tone={data.reviewSummary.averageRating && data.reviewSummary.averageRating >= 4 ? 'positive' : 'default'} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BarCompareChart
              title="Chapter opens by chapter"
              subtitle="Recorded chapter-open events per published chapter, in reading order"
              unit="opens"
              rangeLabel={selected?.storyId ? `Story ${selected.storyId}` : 'All recorded time'}
              data={data.chapterRetention.map(ch => ({ chapter: `Ch ${ch.chapterNumber}`, opens: ch.opens, sessions: ch.readingSessions }))}
              xKey="chapter"
              series={[{ key: 'opens', label: 'Chapter opens (page views)', color: '#8b5cf6' }, { key: 'sessions', label: 'Reading sessions', color: '#38bdf8' }]}
              horizontal
              note="Chapter opens count every visit to a published chapter. Reading sessions count rows in Chapter Reading Signals and may be lower until signal instrumentation records a session."
            />
            <BarCompareChart
              title="Weekday reading pattern"
              subtitle="Chapter opens by day of week over the last 30 days (UTC)"
              unit="opens"
              rangeLabel="Last 30 days · UTC"
              data={data.weekdayOpens.map(day => ({ day: day.label, opens: day.opens }))}
              xKey="day"
              series={[{ key: 'opens', label: 'Chapter opens', color: '#f59e0b' }]}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <h3 className="text-sm font-bold">Chapter retention</h3>
              <p className="mt-1 text-[13px] muted">Completion rate and average session length are computed only from recorded Chapter Reading Signals. A chapter without signal rows shows “not recorded” rather than a guess.</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[12px] uppercase tracking-wider muted">
                    <tr><th className="py-1.5 pr-3">Chapter</th><th className="py-1.5 pr-3">Opens</th><th className="py-1.5 pr-3">Sessions</th><th className="py-1.5 pr-3">Readers recorded</th><th className="py-1.5 pr-3">Completion</th><th className="py-1.5 pr-3">Avg minutes</th></tr>
                  </thead>
                  <tbody>
                    {data.chapterRetention.map(chapter => (
                      <tr key={chapter.chapterId} className="border-t border-[var(--line)]">
                        <td className="py-1.5 pr-3"><b>{chapter.chapterNumber}. {chapter.title}</b><span className="block text-[12px] muted">{chapter.words.toLocaleString()} words</span></td>
                        <td className="py-1.5 pr-3 tabular-nums">{chapter.opens.toLocaleString()}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{chapter.hasSignalInstrumentation ? chapter.readingSessions.toLocaleString() : '—'}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{chapter.hasSignalInstrumentation ? chapter.uniqueReadersRecorded.toLocaleString() : '—'}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{chapter.completionRatePercent === null ? 'not recorded' : `${chapter.completionRatePercent}%`}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{chapter.averageMinutesPerSession === null ? 'not recorded' : `${chapter.averageMinutesPerSession} min`}</td>
                      </tr>
                    ))}
                    {!data.chapterRetention.length && <tr><td colSpan={6} className="py-3 text-xs muted">No published chapters yet — analytics begin once a chapter is published.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="space-y-4">
              <DonutChart
                title="Reader feedback themes"
                subtitle="Keyword themes detected in visible review comments"
                unit="mentions"
                data={data.reviewSummary.feedbackThemes.map(theme => ({ name: theme.label, value: theme.mentions }))}
                centerLabel="mentions"
              />
              {data.cadence && (
                <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
                  <h3 className="text-sm font-bold">Publishing cadence</h3>
                  <div className="mt-2 space-y-2">
                    <ProgressMeter label="Average days between published chapters" value={Math.min(data.cadence.averageDaysBetweenChapters, data.cadence.longestGapDays || 1)} max={data.cadence.longestGapDays || 1} valueLabel={`${data.cadence.averageDaysBetweenChapters} d avg / ${data.cadence.longestGapDays} d longest gap`} tone="#34d399" />
                    <p className="text-[13px] muted">First published {new Date(data.cadence.firstPublishedAt).toLocaleDateString('en-GB', { timeZone: 'UTC' })} · most recent {new Date(data.cadence.lastPublishedAt).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</p>
                  </div>
                </section>
              )}
            </div>
          </div>

          {data.reviewSummary.recentComments.length > 0 && (
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <h3 className="text-sm font-bold">Recent reader comments</h3>
              <ul className="mt-2 space-y-2 text-xs">
                {data.reviewSummary.recentComments.map(comment => (
                  <li key={comment.id} className="rounded-xl border border-[var(--line)] p-2.5"><p className="leading-5">{comment.content}</p><span className="mt-1 block text-[12px] muted">{comment.createdAt ? new Date(comment.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' }) : ''}</span></li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <h3 className="text-sm font-bold">How these numbers are measured</h3>
            <ul className="mt-2 space-y-1 text-[13px] leading-4 muted">
              {data.gapsToNote.map(note => <li key={note}>• {note}</li>)}
              <li>• Weekday grouping uses UTC days so the weekday never shifts with the reader's local timezone.</li>
            </ul>
          </section>
        </div>
      )}
    </section>
  );
}
