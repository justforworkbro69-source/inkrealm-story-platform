import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock3, Eye, Pause, Pin, Play, Plus, Trash2, XCircle } from 'lucide-react';
import {
  createAnnouncementV2,
  deleteAnnouncement,
  listAnnouncementsForAdmin,
  transitionAnnouncement,
  updateAnnouncementV2,
} from '../lib/platform.functions';
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_PRIORITIES,
  formatPlatformTime,
} from '@project/components/platform/announcements';

type Row = Awaited<ReturnType<typeof listAnnouncementsForAdmin>>[number];

const STATUS_STYLES: Record<string, string> = {
  Draft: 'bg-slate-500/20 text-slate-200',
  Scheduled: 'bg-sky-500/20 text-sky-200',
  Active: 'bg-emerald-500/20 text-emerald-200',
  Paused: 'bg-amber-500/20 text-amber-200',
  Expired: 'bg-rose-500/20 text-rose-200',
  Archived: 'bg-zinc-500/20 text-zinc-300',
  Published: 'bg-emerald-500/20 text-emerald-200',
};

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AnnouncementManager({ timeZone = 'UTC' }: { timeZone?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'All' | 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Expired' | 'Archived'>('All');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<(typeof ANNOUNCEMENT_AUDIENCES)[number]>('Everyone');
  const [category, setCategory] = useState<(typeof ANNOUNCEMENT_CATEGORIES)[number]>('Platform Update');
  const [priority, setPriority] = useState<(typeof ANNOUNCEMENT_PRIORITIES)[number]>('Normal');
  const [image, setImage] = useState('');
  const [actionLabel, setActionLabel] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [durationDays, setDurationDays] = useState('');
  const [pinned, setPinned] = useState(false);
  const [audienceTargets, setAudienceTargets] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try { setRows(await listAnnouncementsForAdmin()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Announcements could not load.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const reset = () => {
    setEditingId(null); setTitle(''); setBody(''); setAudience('Everyone'); setCategory('Platform Update'); setPriority('Normal');
    setImage(''); setActionLabel(''); setActionUrl(''); setStartsAt(''); setExpiresAt(''); setDurationDays(''); setPinned(false); setAudienceTargets('');
  };

  const startEdit = (r: Row) => {
    reset();
    setEditingId(r.id); setShowForm(true);
    setTitle(r.title); setBody(r.body); setAudience(r.audience as any); setCategory(r.category as any); setPriority(r.priority as any);
    setImage(r.image || ''); setActionLabel(r.actionLabel || ''); setActionUrl(r.actionUrl || '');
    setStartsAt(toLocalInput(r.startsAt)); setExpiresAt(toLocalInput(r.expiresAt)); setPinned(Boolean(r.pinned));
    const targets = r.audienceTargets ?? {};
    setAudienceTargets([...(targets.guildIds ?? []), ...(targets.sections ?? []), ...(targets.userIds ?? [])].join(', '));
  };

  const parseTargets = (raw: string) => {
    const tokens = raw.split(/[,\n]+/).map(t => t.trim()).filter(Boolean);
    if (audience === 'Platform Sections') return { guildIds: [], sections: tokens, userIds: [] };
    if (audience === 'Selected Members') return { guildIds: [], sections: [], userIds: tokens };
    if (audience === 'Guild Members') return { guildIds: tokens, sections: [], userIds: [] };
    return { guildIds: [], sections: [], userIds: [] };
  };

  const payload = () => {
    const targets = parseTargets(audienceTargets);
    const toIso = (v: string) => (v ? new Date(v).toISOString() : null);
    return {
      title, body, audience, category, priority,
      image: image.trim() || '',
      actionLabel: actionLabel.trim(),
      actionUrl: actionUrl.trim() || '',
      startsAt: toIso(startsAt),
      expiresAt: toIso(expiresAt),
      durationDays: durationDays ? Number(durationDays) : null,
      pinned,
      guildIds: targets.guildIds, sections: targets.sections, userIds: targets.userIds,
    };
  };

  const save = async (publishMode: 'Draft' | 'Scheduled' | 'Now') => {
    setBusy(true); setError(''); setNotice('');
    try {
      const data = payload();
      if (editingId) {
        await updateAnnouncementV2({ data: { id: editingId, ...data } as any });
        if (publishMode !== 'Draft') await transitionAnnouncement({ data: { id: editingId, action: publishMode === 'Now' ? 'PublishNow' : 'Schedule' } });
        setNotice(publishMode === 'Draft' ? 'Announcement saved.' : publishMode === 'Now' ? 'Announcement published and readers notified.' : 'Scheduled — it will activate automatically at the start time.');
      } else {
        const result = await createAnnouncementV2({ data: { ...data, publishMode } as any });
        setNotice(publishMode === 'Draft' ? 'Draft saved.' : publishMode === 'Now' ? `Published — ${result.notified} member(s) notified.` : 'Scheduled — it will activate automatically at the start time.');
      }
      setShowForm(false); reset(); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the announcement.'); }
    finally { setBusy(false); }
  };

  const act = async (id: string, action: 'Pause' | 'Resume' | 'Cancel' | 'Archive' | 'Reopen' | 'PublishNow') => {
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await transitionAnnouncement({ data: { id, action } });
      setNotice(`Announcement ${action === 'PublishNow' ? 'published' : action.toLowerCase() + 'd'} (status: ${r.status}).`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the announcement.'); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this announcement permanently?')) return;
    setBusy(true); setError('');
    try { await deleteAnnouncement({ data: { id } }); setNotice('Announcement deleted.'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete the announcement.'); }
    finally { setBusy(false); }
  };

  const filtered = useMemo(() => rows.filter(r =>
    (filter === 'All' || r.status === filter) &&
    (!search.trim() || (r.title + ' ' + r.body + ' ' + r.category).toLowerCase().includes(search.trim().toLowerCase()))
  ), [rows, filter, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { All: rows.length };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  return (
    <div className="max-w-6xl space-y-4 text-[#e8eaf2]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">Platform announcements</h2>
          <p className="mt-1 text-sm text-[#9299ad]">Schedule, publish, pause and expire announcements. Readers see only Active announcements in their audience, enforced on the server. Platform timezone: <strong className="text-white">{timeZone}</strong>.</p>
        </div>
        <button onClick={() => { reset(); setShowForm(v => !v); }} className="inline-flex items-center gap-1.5 rounded-xl bg-[#315da8] px-4 py-2.5 text-sm font-extrabold text-white"><Plus size={16} aria-hidden /> {showForm ? 'Close editor' : 'New announcement'}</button>
      </div>

      {notice && <p role="status" className="rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-bold text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm font-bold text-rose-200">{error}</p>}

      {showForm && (
        <form onSubmit={e => { e.preventDefault(); void save('Draft'); }} className="space-y-3 rounded-xl border border-[#292d3a] bg-[#141720] p-5">
          <h3 className="text-base font-black">{editingId ? 'Edit announcement' : 'New announcement'}</h3>
          <input required minLength={3} maxLength={180} value={title} onChange={e => setTitle(e.target.value)} placeholder="Announcement title" className="w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3" />
          <textarea required minLength={5} maxLength={10000} rows={4} value={body} onChange={e => setBody(e.target.value)} placeholder="Announcement body — markdown not rendered; plain text and line breaks are shown." className="w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3" />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-bold">Audience
              <select value={audience} onChange={e => setAudience(e.target.value as any)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm">{ANNOUNCEMENT_AUDIENCES.map(a => <option key={a} value={a}>{a}</option>)}</select>
            </label>
            <label className="text-xs font-bold">Category
              <select value={category} onChange={e => setCategory(e.target.value as any)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm">{ANNOUNCEMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            <label className="text-xs font-bold">Priority
              <select value={priority} onChange={e => setPriority(e.target.value as any)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm">{ANNOUNCEMENT_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select>
            </label>
          </div>
          {(audience === 'Guild Members' || audience === 'Platform Sections' || audience === 'Selected Members') && (
            <label className="block text-xs font-bold">{audience === 'Guild Members' ? 'Guild IDs (comma-separated)' : audience === 'Platform Sections' ? 'Sections (e.g. home, discover, studio)' : 'User IDs (comma-separated)'}
              <textarea rows={2} value={audienceTargets} onChange={e => setAudienceTargets(e.target.value)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" placeholder={audience === 'Platform Sections' ? 'home, discover' : 'Paste IDs separated by commas'} />
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">Optional image URL<input type="url" value={image} onChange={e => setImage(e.target.value)} placeholder="https://…" className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Optional action button label<input value={actionLabel} onChange={e => setActionLabel(e.target.value)} maxLength={60} placeholder="Read the update" className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Action destination URL<input type="url" value={actionUrl} onChange={e => setActionUrl(e.target.value)} placeholder="https://…" className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Expiry duration (days from start)<input type="number" min={1} max={365} value={durationDays} onChange={e => setDurationDays(e.target.value)} placeholder="e.g. 14" className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Schedule start ({timeZone})<input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Explicit expiry ({timeZone})<input type="datetime-local" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /> Pin to the top of the announcement strip</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !title.trim() || !body.trim()} onClick={() => void save('Now')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">Publish now</button>
            <button type="button" disabled={busy || !title.trim() || !body.trim() || !startsAt} onClick={() => void save('Scheduled')} className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">Schedule</button>
            <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="rounded-xl border border-[#343847] px-4 py-2.5 text-sm font-extrabold disabled:opacity-40">Save draft</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search announcements…" className="min-w-[200px] flex-1 rounded-xl border border-[#343847] bg-[#0d0f16] px-3 py-2.5 text-sm" />
        <div className="flex gap-1 overflow-x-auto">
          {(['All', 'Draft', 'Scheduled', 'Active', 'Paused', 'Expired', 'Archived'] as const).map(s => (
            <button key={s} onClick={() => setFilter(s)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${filter === s ? 'bg-[#315da8] text-white' : 'border border-[#343847]'}`}>{s}{counts[s] ? ` (${counts[s]})` : ''}</button>
          ))}
        </div>
      </div>

      {loading ? <p className="p-6 text-center text-sm text-[#9299ad]">Loading announcements…</p>
        : filtered.length === 0 ? <div className="rounded-xl border border-dashed border-[#343847] p-8 text-center"><h3 className="font-black">No announcements</h3><p className="mt-1 text-sm text-[#9299ad]">Create one to reach readers, writers or staff.</p></div>
        : <div className="space-y-3">{filtered.map(a => (
          <article key={a.id} className="rounded-xl border border-[#292d3a] bg-[#141720] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${STATUS_STYLES[a.status] ?? 'bg-slate-500/20'}`}>
                    {a.status === 'Scheduled' ? <Clock3 size={11} aria-hidden /> : a.status === 'Paused' ? <Pause size={11} aria-hidden /> : a.status === 'Active' ? <CheckCircle2 size={11} aria-hidden /> : a.status === 'Expired' ? <XCircle size={11} aria-hidden /> : null}
                    {a.status}
                  </span>
                  {a.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-200"><Pin size={10} aria-hidden /> Pinned</span>}
                  <span className="rounded-full bg-[#252a3a] px-2 py-0.5 text-[11px] font-bold">{a.category}</span>
                  <span className="rounded-full bg-[#252a3a] px-2 py-0.5 text-[11px] font-bold">Priority: {a.priority}</span>
                  <span className="rounded-full bg-[#252a3a] px-2 py-0.5 text-[11px] font-bold">{a.audience}</span>
                </div>
                <h3 className="mt-2 text-base font-black">{a.title}</h3>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-[#b8bfd0]">{a.body}</p>
                {a.image && <img src={a.image} alt="" className="mt-2 max-h-40 rounded-lg object-cover" />}
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#9299ad]">
                  <span className="inline-flex items-center gap-1"><CalendarClock size={12} aria-hidden /> Start: {formatPlatformTime(a.startsAt, timeZone)}</span>
                  <span>Expires: {a.expiresAt ? formatPlatformTime(a.expiresAt, timeZone) : 'No expiry'}</span>
                  {a.actionLabel && a.actionUrl && <span className="inline-flex items-center gap-1"><Eye size={12} aria-hidden /> Button: {a.actionLabel}</span>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(a.status === 'Active' || a.status === 'Scheduled') && <button disabled={busy} onClick={() => void act(a.id, 'Pause')} className="rounded-lg border border-amber-500/50 px-2.5 py-1.5 text-xs font-bold text-amber-200">Pause</button>}
                {a.status === 'Paused' && <button disabled={busy} onClick={() => void act(a.id, 'Resume')} className="rounded-lg border border-emerald-500/50 px-2.5 py-1.5 text-xs font-bold text-emerald-200"><Play size={11} className="mr-1 inline" aria-hidden />Resume</button>}
                {(a.status === 'Draft' || a.status === 'Scheduled' || a.status === 'Paused') && <button disabled={busy} onClick={() => void act(a.id, 'PublishNow')} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-extrabold text-white">Publish now</button>}
                {a.status === 'Scheduled' && <button disabled={busy} onClick={() => void act(a.id, 'Cancel')} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold">Cancel schedule</button>}
                {!['Archived', 'Expired'].includes(a.status) && <button disabled={busy} onClick={() => void act(a.id, 'Archive')} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold">Archive</button>}
                {['Archived', 'Expired'].includes(a.status) && <button disabled={busy} onClick={() => void act(a.id, 'Reopen')} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold">Reopen as draft</button>}
                <button disabled={busy} onClick={() => startEdit(a)} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold">Edit</button>
                <button disabled={busy} onClick={() => void remove(a.id)} className="rounded-lg border border-rose-500/50 p-1.5 text-rose-300" title="Delete announcement"><Trash2 size={13} aria-hidden /></button>
              </div>
            </div>
          </article>
        ))}</div>}
    </div>
  );
}
