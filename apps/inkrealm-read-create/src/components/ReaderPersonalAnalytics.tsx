import { useEffect, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { getMyReaderAnalytics, saveMyReadingGoal } from '../lib/analytics.functions';
import { LineTrendChart, BarCompareChart, DonutChart, HeatmapCalendar, StatCard, ProgressMeter } from '@project/components/charts/ChartKit';

type ReaderAnalytics = Awaited<ReturnType<typeof getMyReaderAnalytics>>;

export default function ReaderPersonalAnalytics({ user }: { user: any }) {
  const [data, setData] = useState<ReaderAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [goalInput, setGoalInput] = useState('');
  const [goalNote, setGoalNote] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);
  const [range, setRange] = useState<7 | 30 | 90>(30);

  const load = () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setError('');
    getMyReaderAnalytics()
      .then(result => { setData(result); if (result.goal?.minutesPerDay) setGoalInput(String(result.goal.minutesPerDay)); })
      .catch(e => setError(e instanceof Error ? e.message : 'Your reading analytics could not be loaded.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [user?.id]);

  const saveGoal = async () => {
    setSavingGoal(true);
    setGoalNote('');
    try {
      const minutes = Math.max(0, Math.min(720, Math.round(Number(goalInput) || 0)));
      const result = await saveMyReadingGoal({ data: { minutesPerDay: minutes } });
      setGoalNote(result.persisted ? `Daily goal saved: ${minutes} minutes.` : (result as any).message ?? 'Reading goals need the pending schema sync.');
      if (result.persisted) load();
    } catch (e) {
      setGoalNote(e instanceof Error ? e.message : 'Goal could not be saved.');
    } finally {
      setSavingGoal(false);
    }
  };

  if (!user) {
    return (
      <section className="rounded-2xl border border-[#3b2d63] bg-[#15122e] p-5 md:p-8">
        <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reading Journey</p>
        <h1 className="mt-1 text-3xl font-black text-[#f8f0ff]">Your Personal Reading Analytics</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5a9d5]">History, progress, favourites, followed authors, favourite genres, reading goals and streaks — computed from your own records only and never shared with other readers or writers.</p>
        <button type="button" onClick={() => loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in to view your analytics</button>
      </section>
    );
  }

  return (
    <section className="inkrealm-ds space-y-5 text-[#ece9f8]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#d8bf76]">Reading Journey · your own records only</p>
          <h1 className="mt-1 text-2xl font-black md:text-3xl">Your Personal Reading Analytics</h1>
          <p className="mt-1 max-w-2xl text-xs text-[#aaa5c0]">Everything on this page is read from your own progress, reading signals, library, ratings and follow records. No other reader or writer can see it.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {([7, 30, 90] as const).map(n => <button key={n} type="button" onClick={() => setRange(n)} aria-pressed={range === n} className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${range === n ? 'border-[#9c7bff] bg-[#4c2d8e] text-white' : 'border-[#393052]'}`}>{n} days</button>)}
          <button type="button" onClick={load} className="rounded-xl border border-[#393052] px-3 py-1.5 text-xs font-bold">Refresh</button>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-rose-700 bg-rose-950/40 p-3 text-sm text-rose-200">{error}</p>}
      {loading && !data && <p className="rounded-2xl border border-[#302752] bg-[#101027] p-6 text-sm text-[#aaa5c0]">Gathering your reading records…</p>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Stories in progress" value={data.totals.storiesTracked} hint={`${data.totals.chaptersWithProgress} chapters with saved progress`} />
            <StatCard label="Reading time (30 days)" value={`${data.totals.minutesLast30d} min`} hint={`${data.totals.sessionsLast30d} recorded sessions`} tone="info" />
            <StatCard label="Current streak" value={`${data.totals.currentStreakDays} d`} hint={`Best streak ${data.totals.bestStreakDays} days`} tone="positive" />
            <StatCard label="Library & favourites" value={data.totals.libraryStories} hint={`${data.totals.favourites} favourites · ${data.totals.followedAuthors} authors followed`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <section className="space-y-4">
              {(() => {
                const windowDays = data.daily.slice(-range);
                return (
                  <>
                    <LineTrendChart
                      title="Daily reading activity"
                      subtitle="Reading minutes, recorded sessions and completions from your own reading signals"
                      unit="minutes / sessions"
                      rangeLabel={`${range} days (UTC)`}
                      data={windowDays.map(day => ({ day: day.day, minutes: day.minutes, sessions: day.sessions, completions: day.completions }))}
                      xKey="day"
                      series={[
                        { key: 'minutes', label: 'Reading minutes', color: '#8b5cf6', unit: 'min' },
                        { key: 'sessions', label: 'Sessions', color: '#38bdf8' },
                        { key: 'completions', label: 'Completions', color: '#34d399' },
                      ]}
                      note="A day with no reading signal shows zero. Minutes are rounded from recorded session durations."
                    />
                    <HeatmapCalendar
                      title="Reading heatmap"
                      subtitle="Days where you recorded a reading session"
                      unit="sessions"
                      rangeLabel="Last 90 days"
                      days={data.daily.map(day => ({ day: day.day, value: day.sessions }))}
                    />
                  </>
                );
              })()}
              <BarCompareChart
                title="Reading by weekday"
                subtitle="Recorded minutes over the last 90 days grouped by weekday (UTC)"
                unit="minutes"
                rangeLabel="Last 90 days"
                data={(() => {
                  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                  const totals = labels.map(label => ({ day: label, minutes: 0, sessions: 0 }));
                  for (const day of data.daily) {
                    const index = new Date(day.day + 'T00:00:00Z').getUTCDay();
                    totals[index].minutes += day.minutes;
                    totals[index].sessions += day.sessions;
                  }
                  return totals;
                })()}
                xKey="day"
                series={[{ key: 'minutes', label: 'Reading minutes', color: '#f59e0b' }, { key: 'sessions', label: 'Sessions', color: '#34d399' }]}
              />
            </section>

            <aside className="space-y-4">
              <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
                <h2 className="text-sm font-black">Daily reading goal</h2>
                {data.goal ? (
                  <div className="mt-3 space-y-3">
                    <ProgressMeter label={`Today: ${data.goal.todayMinutes} of ${data.goal.minutesPerDay} minutes`} value={data.goal.todayMinutes} max={data.goal.minutesPerDay} valueLabel={`${data.goal.todayProgressPercent}%`} tone="#8b5cf6" />
                    <p className="text-[11px] opacity-70">Days met (30 days): {data.goal.daysMet30d} · reading days tracked: {data.goal.daysTracked30d}</p>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] opacity-70">No daily goal is set. Set one below — goals are stored on your profile, and your progress is computed only from your recorded reading minutes.</p>
                )}
                <div className="mt-3 flex gap-2">
                  <input type="number" min={0} max={720} value={goalInput} onChange={e => setGoalInput(e.target.value)} placeholder="Minutes / day" aria-label="Daily reading goal in minutes" className="w-28 rounded-lg border border-[#393052] bg-[#0f0d20] px-2.5 py-1.5 text-xs" />
                  <button type="button" onClick={() => void saveGoal()} disabled={savingGoal} className="rounded-lg bg-[#5D3FD3] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{savingGoal ? 'Saving…' : 'Save goal'}</button>
                </div>
                {goalNote && <p role="status" className="mt-2 text-[11px] leading-4 text-[#9fb4e0]">{goalNote}</p>}
              </section>

              <DonutChart
                title="Favourite genres"
                subtitle="Genres across the stories you read or saved"
                unit="stories"
                data={data.favouriteGenres.slice(0, 7).map(item => ({ name: item.genre, value: item.count }))}
                centerLabel="stories"
              />

              <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
                <h2 className="text-sm font-black">Your reading status</h2>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[10px] uppercase opacity-65">Minutes (7d)</span><b className="text-lg">{data.totals.minutesLast7d}</b></div>
                  <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[10px] uppercase opacity-65">Completions (30d)</span><b className="text-lg">{data.totals.completionsLast30d}</b></div>
                  <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[10px] uppercase opacity-65">Ratings given</span><b className="text-lg">{data.totals.ratingsGiven}</b></div>
                  <div className="rounded-xl border border-current/15 p-2.5"><span className="block text-[10px] uppercase opacity-65">Comments & reviews</span><b className="text-lg">{data.totals.commentsAndReviews}</b></div>
                </div>
              </section>
            </aside>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
              <h2 className="text-sm font-black">Continue reading</h2>
              {data.inProgress.length ? (
                <ul className="mt-3 space-y-2 text-xs">
                  {data.inProgress.map(story => (
                    <li key={story.storyId} className="flex items-center justify-between gap-2 rounded-xl border border-current/15 p-2.5">
                      <span className="min-w-0"><b className="block truncate">{story.title}</b><span className="text-[10px] opacity-65">{story.author} · {story.chaptersStarted}/{story.chapterCount || '—'} chapters started</span></span>
                      <button type="button" onClick={() => { window.location.hash = 'library'; }} className="shrink-0 rounded-lg border border-current/25 px-2 py-1 text-[10px] font-bold">Open library</button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs opacity-65">No saved reading progress yet. Open a published story to start tracking.</p>}
            </section>
            <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
              <h2 className="text-sm font-black">Your favourites</h2>
              {data.favourites.length ? (
                <ul className="mt-3 space-y-2 text-xs">
                  {data.favourites.slice(0, 8).map(story => (
                    <li key={story.id} className="rounded-xl border border-current/15 p-2.5"><b className="block truncate">{story.title}</b><span className="text-[10px] opacity-65">{story.author} · {story.genres.slice(0, 3).join(', ')}</span></li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs opacity-65">No favourites yet. Add stories to Favourites from the library.</p>}
            </section>
            <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
              <h2 className="text-sm font-black">Authors you follow</h2>
              {data.followedAuthors.length ? (
                <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                  {data.followedAuthors.map(author => <li key={author.id} className="rounded-full border border-current/25 px-2.5 py-1">{author.name}</li>)}
                </ul>
              ) : <p className="mt-2 text-xs opacity-65">You are not following any authors yet.</p>}
              <p className="mt-3 text-[11px] leading-4 opacity-65">Recommendations are built from your reading history on the For You page; nothing here is shared.</p>
            </section>
          </div>

          <section className="rounded-2xl border border-[#302752] bg-[#101027] p-4">
            <h2 className="text-sm font-black">How these numbers are measured</h2>
            <ul className="mt-2 space-y-1 text-[11px] leading-4 opacity-70">
              {data.notes.map(note => <li key={note}>• {note}</li>)}
              <li>• Streaks count consecutive days with at least one recorded reading signal — missing days are never backfilled or estimated.</li>
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
