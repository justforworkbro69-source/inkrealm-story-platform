import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import {
  adminAssignGuildModerator,
  adminCreateOfficialGuild,
  adminSetGuildFeatured,
  adminSetGuildStatus,
  getGuildModerationContext,
  listGuildsForSupervision,
  updateGuildSettings,
} from '../lib/guild.functions';
import { MemberIdChip } from './MemberProfilePanel';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { BannerImage } from './inkwells/ui';
import { EmblemPicker, InkwellBannerLocked, InkwellBannerUploader } from './inkwells/BannerEditor';

type SupervisionRaw = Awaited<ReturnType<typeof listGuildsForSupervision>>;
type Row = SupervisionRaw['guilds'][number];
type Supervision = { synced: boolean; message?: string; guilds: Row[]; access: SupervisionRaw['access'] };

const CATEGORIES = GUILD_CATEGORIES;

export default function GuildSupervisionPanel() {
  const [data, setData] = useState<Supervision | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [candidates, setCandidates] = useState<{ id: string; name: string; memberId: string | null }[]>([]);
  const [moderatorPick, setModeratorPick] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try { setData((await listGuildsForSupervision()) as Supervision); }
    catch (e) { setError(e instanceof Error ? e.message : 'Guild supervision could not load.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const selected = useMemo(() => data?.guilds.find(g => g.id === selectedId) ?? null, [data, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    getGuildModerationContext().then(ctx => setCandidates(ctx.candidates ?? [])).catch(() => setCandidates([]));
  }, [selectedId]);

  const run = async (fn: () => Promise<unknown>, successMessage: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(successMessage); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };

  const createOfficial = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    await run(
      () => adminCreateOfficialGuild({ data: {
        name: String(fd.get('name') ?? ''),
        category: String(fd.get('category') ?? 'General') as any,
        description: String(fd.get('description') ?? ''),
        rules: String(fd.get('rules') ?? ''),
      } }),
      'Official guild created.',
    );
    setShowCreate(false);
  };

  const saveGuild = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selected) return;
    const fd = new FormData(e.currentTarget);
    await run(
      () => updateGuildSettings({ data: { guildId: selected.id, name: String(fd.get('name') ?? ''), category: String(fd.get('category') ?? 'General') as any, description: String(fd.get('description') ?? ''), rules: String(fd.get('rules') ?? '') } }),
      'Guild details saved.',
    );
  };

  if (loading && !data) return <div className="max-w-6xl p-6 text-sm text-[#a39cb6]">Loading guild supervision…</div>;

  return (
    <div className="max-w-7xl space-y-4 text-[#ece9f4]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">Guilds and Supervision</h2>
          <p className="mt-1 text-sm text-[#a39cb6]">Create and edit official guilds, assign moderators scoped to each guild, manage membership, review reports, suspend or restore guilds and view activity.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a2240] px-3 py-2.5 text-sm font-bold"><RefreshCw size={15} aria-hidden /> Refresh</button>
          <button onClick={() => setShowCreate(v => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b2fc0] px-4 py-2.5 text-sm font-extrabold text-white"><Plus size={16} aria-hidden /> New official guild</button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-bold text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm font-bold text-rose-200">{error}</p>}

      {data && !data.synced && (
        <div className="rounded-xl border border-amber-400 bg-amber-500/10 p-4 text-sm font-semibold text-amber-200">
          <p className="font-black">Guild supervision needs the schema sync</p>
          <p className="mt-1">{data.message}</p>
          <p className="mt-1">Once the Guilds, Guild Members, Guild Moderators and Guild Post Reactions tables are synced, all management controls here activate against real data.</p>
        </div>
      )}

      {showCreate && data?.synced && (
        <form onSubmit={createOfficial} className="space-y-3 rounded-xl border border-[#1b1529] bg-[#0f0b18] p-5">
          <h3 className="text-base font-black">Create an official guild (no InkDrops cost)</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">Guild name<input name="name" required minLength={3} maxLength={80} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Category<select name="category" className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-3 text-sm">{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
          <label className="block text-xs font-bold">Description<textarea name="description" required minLength={10} rows={3} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-3 text-sm" /></label>
          <label className="block text-xs font-bold">Rules<textarea name="rules" rows={2} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-3 text-sm" /></label>
          <button disabled={busy} className="rounded-xl bg-[#5b2fc0] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">{busy ? 'Creating…' : 'Create official guild'}</button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search guilds by name, category or creator…" className="min-w-[220px] flex-1 rounded-xl border border-[#2a2240] bg-[#09070f] px-3 py-2.5 text-sm" />
      </div>

      {data?.guilds?.length ? (
        <div className="overflow-x-auto rounded-xl border border-[#1b1529]">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-[#130f1e] text-xs uppercase text-[#a39cb6]">
              <tr><th className="p-3">Guild</th><th className="p-3">Category</th><th className="p-3">Creator</th><th className="p-3">Members</th><th className="p-3">Created</th><th className="p-3">Status</th><th className="p-3">Moderators</th><th className="p-3">Reported</th><th className="p-3">Activity</th><th className="p-3"></th></tr>
            </thead>
            <tbody>
              {data.guilds.filter(g => !search.trim() || (g.name + ' ' + g.category + ' ' + g.creatorName).toLowerCase().includes(search.trim().toLowerCase())).map(g => (
                <tr key={g.id} className="border-t border-[#1b1529] align-top">
                  <td className="p-3"><div className="flex items-center gap-3"><BannerImage src={g.banner} focalX={g.bannerFocalX} focalY={g.bannerFocalY} category={g.category} name={g.name} className="h-10 w-20 shrink-0 rounded-md" /><div className="font-bold">{g.name}</div></div>{g.official && <span className="mt-1 inline-block rounded-full bg-[#221b36] px-2 py-0.5 text-[12px] font-black uppercase">Official</span>}</td>
                  <td className="p-3">{g.category}</td>
                  <td className="p-3 text-xs">{g.creatorName}</td>
                  <td className="p-3">{g.memberCount}</td>
                  <td className="p-3 text-xs">{g.createdAt ? new Date(g.createdAt).toLocaleDateString() : '—'}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-[13px] font-black ${g.status === 'Active' ? 'bg-emerald-500/20 text-emerald-200' : g.status === 'Suspended' ? 'bg-rose-500/20 text-rose-200' : 'bg-zinc-500/20 text-zinc-300'}`}>{g.status}</span></td>
                  <td className="p-3"><div className="flex flex-wrap gap-1">{g.moderators.length ? g.moderators.map(m => <span key={m.userId} className="rounded-full bg-[#221b36] px-2 py-0.5 text-[13px] font-bold">{m.name}</span>) : <span className="text-xs text-[#a39cb6]">None</span>}</div></td>
                  <td className="p-3">{g.reportedContent > 0 ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[13px] font-black text-amber-200"><ShieldAlert size={11} aria-hidden /> {g.reportedContent}</span> : <span className="text-xs text-[#a39cb6]">0</span>}</td>
                  <td className="p-3 text-xs">{g.lastActivityAt ? new Date(g.lastActivityAt).toLocaleDateString() : '—'}<div className="text-[#a39cb6]">{g.postCount} posts</div></td>
                  <td className="p-3"><button onClick={() => setSelectedId(g.id === selectedId ? null : g.id)} className="rounded-lg border border-[#2a2240] px-2.5 py-1.5 text-xs font-bold">{selectedId === g.id ? 'Close' : 'Manage'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#2a2240] p-8 text-center"><h3 className="font-black">No guilds yet</h3><p className="mt-1 text-sm text-[#a39cb6]">Official guilds are seeded automatically the first time Guild Hall loads.</p></div>
      )}

      {selected && (
        <section className="space-y-4 rounded-xl border border-[#1b1529] bg-[#0f0b18] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black">{selected.name}</h3>
            <div className="flex flex-wrap gap-2">
              {selected.status !== 'Active' && <button disabled={busy} onClick={() => void run(() => adminSetGuildStatus({ data: { guildId: selected.id, status: 'Active' } }), 'Guild restored to Active.')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white">Restore guild</button>}
              {selected.status === 'Active' && <button disabled={busy} onClick={() => void run(() => adminSetGuildStatus({ data: { guildId: selected.id, status: 'Suspended' } }), 'Guild suspended.')} className="rounded-lg border border-amber-500/50 px-3 py-1.5 text-xs font-bold text-amber-200">Suspend</button>}
              <button disabled={busy} onClick={() => void run(() => adminSetGuildFeatured({ data: { guildId: selected.id, featured: !selected.featured } }), selected.featured ? 'Removed from Featured.' : 'Now featured on Inkwells.')} className="rounded-lg border border-[#e2c27a]/50 px-3 py-1.5 text-xs font-bold text-[#ecd39a]">{selected.featured ? 'Unfeature' : 'Feature'}</button>
              {selected.status !== 'Archived' && <button disabled={busy} onClick={() => void run(() => adminSetGuildStatus({ data: { guildId: selected.id, status: 'Archived' } }), 'Guild archived.')} className="rounded-lg border px-3 py-1.5 text-xs font-bold">Archive</button>}
            </div>
          </div>

          <StaffImageEditor key={selected.id} guild={selected} busy={busy} canManageBanner={data?.access.canManageInkwellBanner ?? false} onBannerSaved={() => void load()} onSave={(patch, msg) => void run(() => updateGuildSettings({ data: { guildId: selected.id, ...patch } }), msg)} />

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#1b1529] p-3"><div className="text-[13px] font-black uppercase text-[#a39cb6]">Members</div><div className="text-2xl font-black">{selected.memberCount}</div></div>
            <div className="rounded-lg border border-[#1b1529] p-3"><div className="text-[13px] font-black uppercase text-[#a39cb6]">Posts</div><div className="text-2xl font-black">{selected.postCount}</div></div>
            <div className="rounded-lg border border-[#1b1529] p-3"><div className="text-[13px] font-black uppercase text-[#a39cb6]">Reported content</div><div className="text-2xl font-black">{selected.reportedContent}</div></div>
            <div className="rounded-lg border border-[#1b1529] p-3"><div className="text-[13px] font-black uppercase text-[#a39cb6]">Last activity</div><div className="text-sm font-black">{selected.lastActivityAt ? new Date(selected.lastActivityAt).toLocaleString() : '—'}</div></div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <form onSubmit={saveGuild} className="space-y-3 rounded-lg border border-[#2a2240] p-4">
              <h4 className="text-sm font-black">Edit name, description and rules</h4>
              <label className="block text-xs font-bold">Guild name<input name="name" defaultValue={selected.name} minLength={3} maxLength={80} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-2.5 text-sm" /></label>
              <label className="block text-xs font-bold">Category<select name="category" defaultValue={selected.category} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-2.5 text-sm">{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
              <label className="block text-xs font-bold">Description<textarea name="description" defaultValue={selected.description} rows={3} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-2.5 text-sm" /></label>
              <label className="block text-xs font-bold">Rules<textarea name="rules" defaultValue={selected.rules} rows={3} className="mt-1 w-full rounded-xl border border-[#2a2240] bg-[#09070f] p-2.5 text-sm" /></label>
              <button disabled={busy} className="rounded-xl bg-[#5b2fc0] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">Save guild details</button>
            </form>

            <div className="space-y-3 rounded-lg border border-[#2a2240] p-4">
              <h4 className="text-sm font-black">Assign a moderator (scoped to this guild)</h4>
              <div className="flex gap-2">
                <select value={moderatorPick} onChange={e => setModeratorPick(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#2a2240] bg-[#09070f] p-2.5 text-sm">
                  <option value="">Choose a member…</option>
                  {candidates.map(c => <option key={c.id} value={c.id}>{c.name}{c.memberId ? ` · ${c.memberId}` : ''}</option>)}
                </select>
                <button disabled={busy || !moderatorPick} onClick={() => void run(() => adminAssignGuildModerator({ data: { guildId: selected.id, userId: moderatorPick, action: 'Assign' } }), 'Moderator assigned to this guild.')} className="rounded-xl bg-[#5b2fc0] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">Assign</button>
              </div>
              <div className="space-y-1.5">
                {selected.moderators.length ? selected.moderators.map(m => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 rounded-lg border border-[#1b1529] px-3 py-2 text-sm">
                    <span className="inline-flex items-center gap-2"><Users size={13} aria-hidden /> {m.name} {m.memberId && <MemberIdChip memberId={m.memberId} size="sm" />}</span>
                    <button disabled={busy} onClick={() => void run(() => adminAssignGuildModerator({ data: { guildId: selected.id, userId: m.userId, action: 'Remove' } }), 'Moderator removed.')} className="rounded border border-rose-500/50 px-2 py-1 text-[13px] font-bold text-rose-300">Remove</button>
                  </div>
                )) : <p className="text-xs text-[#a39cb6]">No moderators assigned to this guild.</p>}
              </div>
              <p className="text-xs text-[#a39cb6]">Moderators can only manage the guilds they are assigned to. Owner, Co-owner and Admin share supervision over every guild.</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * Banner + emblem management for one community, writing to that community's own record.
 * The banner column is Owner/Co-owner only: it renders the upload uploader solely
 * when `canManageBanner` (server-verified leadership) is true and a read-only
 * banner otherwise. The emblem column keeps the existing staff behaviour and
 * saves through the caller's `onSave` patch.
 */
export function StaffImageEditor({ guild, busy, canManageBanner = false, onBannerSaved, onSave }: { guild: { id: string; name: string; category: string; banner: string; bannerFocalX: number; bannerFocalY: number; emblem: string }; busy: boolean; canManageBanner?: boolean; onBannerSaved?: () => void; onSave: (patch: Record<string, unknown>, message: string) => void }) {
  const [emblem, setEmblem] = useState(guild.emblem);
  const dirty = emblem !== guild.emblem;
  const save = () => onSave({
    ...(emblem !== guild.emblem ? (emblem ? { emblem } : { removeEmblem: true }) : {}),
  }, 'Emblem saved.');
  return (
    <div className="grid gap-4 rounded-lg border border-[#2a2240] p-4 lg:grid-cols-[2fr_1fr]">
      <div><h4 className="mb-2 text-sm font-black">Banner</h4>
        {canManageBanner
          ? <InkwellBannerUploader key={`${guild.banner}:${guild.bannerFocalX}:${guild.bannerFocalY}:${emblem}`} guild={{ ...guild, emblem }} onSaved={onBannerSaved} />
          : <InkwellBannerLocked guild={guild} />}
      </div>
      <div className="space-y-3"><h4 className="text-sm font-black">Emblem</h4><EmblemPicker value={emblem} onChange={setEmblem} name={guild.name} />
        <button disabled={busy || !dirty} onClick={save} className="rounded-xl bg-[#5b2fc0] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">Save emblem</button></div>
    </div>
  );
}
