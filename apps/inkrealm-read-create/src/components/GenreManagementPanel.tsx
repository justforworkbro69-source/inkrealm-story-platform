import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import {
  adminMergeGenres,
  adminSaveGenre,
  listGenreCatalogue,
  seedDefaultGenreCatalogue,
} from '../lib/platform.functions';

type CatalogueResult = Awaited<ReturnType<typeof listGenreCatalogue>>;
type GenreRow = CatalogueResult['genres'][number];

type AdminRow = GenreRow & { status?: string; aliases?: string };

/**
 * Owner / Co-owner / Admin genre catalogue management.
 *
 * The database GenreCatalogue table is the live source; until it is synced the
 * panel shows the built-in catalogue read-only and explains exactly what to do.
 */
export default function GenreManagementPanel() {
  const [data, setData] = useState<CatalogueResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ id?: string; genreName: string; parentGenreKey: string; genreDescription: string; genreAliases: string; genreStatus: 'Active' | 'Inactive' } | null>(null);
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try { setData(await listGenreCatalogue()); }
    catch (e) { setError(e instanceof Error ? e.message : 'The genre catalogue could not load.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const rows: AdminRow[] = useMemo(() => (data?.genres ?? []) as AdminRow[], [data]);
  const parents = useMemo(() => rows.filter(r => !r.parentKey), [rows]);
  const visible = useMemo(() => rows.filter(r => !search.trim() || (r.name + ' ' + r.key + ' ' + (r.parentName ?? '')).toLowerCase().includes(search.trim().toLowerCase())), [rows, search]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(ok); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };

  const seed = () => run(async () => { const r = await seedDefaultGenreCatalogue(); setNotice(`Seeded ${r.created} genre(s); ${r.total} in the catalogue.`); }, 'Default genre catalogue seeded.');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const payload = {
      id: form.id,
      genreName: form.genreName.trim(),
      parentGenreKey: form.parentGenreKey || null,
      genreDescription: form.genreDescription.trim(),
      genreAliases: form.genreAliases.split(',').map(a => a.trim()).filter(Boolean),
      genreStatus: form.genreStatus,
    };
    try {
      await adminSaveGenre({ data: payload as any });
      setNotice(form.id ? 'Genre updated.' : 'Genre created.');
      setForm(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'The genre could not be saved.'); }
  };

  const merge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) { setError('Choose two different genres to merge.'); return; }
    try {
      await adminMergeGenres({ data: { sourceKey: mergeSource, targetKey: mergeTarget } as any });
      setNotice('Genres merged. Stories keep their assignments via the merged alias.');
      setMergeSource(''); setMergeTarget('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'The genres could not be merged.'); }
  };

  return (
    <div className="max-w-6xl space-y-4 text-[#e8eaf2]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">Genre catalogue</h2>
          <p className="mt-1 text-sm text-[#9299ad]">The shared catalogue drives story submission, Reader discovery filters, search and Writer's Studio. Existing story genre assignments are preserved when genres are renamed or merged.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#343847] px-3 py-2.5 text-sm font-bold"><RefreshCw size={15} aria-hidden /> Refresh</button>
          <button disabled={busy || !data?.synced} onClick={() => void seed()} className="rounded-xl border border-[#343847] px-3 py-2.5 text-sm font-bold disabled:opacity-40" title={data?.synced ? 'Seed the built-in catalogue into the database' : 'Requires the Genre Catalogue table to be synced'}>Seed defaults</button>
          <button disabled={busy || !data?.synced} onClick={() => setForm({ genreName: '', parentGenreKey: '', genreDescription: '', genreAliases: '', genreStatus: 'Active' })} className="inline-flex items-center gap-1.5 rounded-xl bg-[#315da8] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40"><Plus size={16} aria-hidden /> New genre</button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-bold text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm font-bold text-rose-200">{error}</p>}

      {data && !data.synced && (
        <div className="rounded-xl border border-amber-400 bg-amber-500/10 p-4 text-sm font-semibold text-amber-200">
          <p className="font-black">Genre editing needs the schema sync</p>
          <p className="mt-1">Readers, Writer's Studio and submission already use the built-in catalogue (it is live). To let admins add, rename, deactivate or merge genres, run <code className="rounded bg-black/20 px-1">zitejs sync</code> to create the <strong>Genre Catalogue</strong> table, then click <strong>Seed defaults</strong>. Nothing here is written until the table exists.</p>
        </div>
      )}

      {form && (
        <form onSubmit={save} className="space-y-3 rounded-xl border border-[#292d3a] bg-[#141720] p-5">
          <h3 className="text-base font-black">{form.id ? 'Edit genre' : 'New genre'}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">Genre name<input required minLength={2} maxLength={80} value={form.genreName} onChange={e => setForm({ ...form, genreName: e.target.value })} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
            <label className="text-xs font-bold">Parent genre
              <select value={form.parentGenreKey} onChange={e => setForm({ ...form, parentGenreKey: e.target.value })} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm">
                <option value="">None — this is a parent genre</option>
                {parents.filter(p => p.key !== form.id).map(p => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold">Status
              <select value={form.genreStatus} onChange={e => setForm({ ...form, genreStatus: e.target.value as 'Active' | 'Inactive' })} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm">
                <option value="Active">Active — selectable</option>
                <option value="Inactive">Inactive — hidden from new selection</option>
              </select>
            </label>
            <label className="text-xs font-bold">Aliases (comma-separated)<input value={form.genreAliases} onChange={e => setForm({ ...form, genreAliases: e.target.value })} placeholder="sci-fi, scifi" className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
          </div>
          <label className="block text-xs font-bold">Description<textarea rows={2} maxLength={600} value={form.genreDescription} onChange={e => setForm({ ...form, genreDescription: e.target.value })} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-3 text-sm" /></label>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="rounded-xl bg-[#315da8] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save genre'}</button>
            <button type="button" onClick={() => setForm(null)} className="rounded-xl border border-[#343847] px-4 py-2.5 text-sm font-bold">Cancel</button>
          </div>
        </form>
      )}

      <form onSubmit={merge} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#292d3a] bg-[#141720] p-4">
        <label className="min-w-[180px] flex-1 text-xs font-bold">Merge genre (retire)
          <select value={mergeSource} onChange={e => setMergeSource(e.target.value)} disabled={!data?.synced} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-2.5 text-sm disabled:opacity-40">
            <option value="">Choose a genre…</option>
            {rows.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        <label className="min-w-[180px] flex-1 text-xs font-bold">Into
          <select value={mergeTarget} onChange={e => setMergeTarget(e.target.value)} disabled={!data?.synced} className="mt-1 w-full rounded-xl border border-[#343847] bg-[#0d0f16] p-2.5 text-sm disabled:opacity-40">
            <option value="">Choose the surviving genre…</option>
            {rows.filter(r => r.key !== mergeSource).map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        <button disabled={busy || !data?.synced || !mergeSource || !mergeTarget} className="rounded-xl border border-[#343847] px-4 py-2.5 text-sm font-bold disabled:opacity-40">Merge</button>
      </form>

      <label className="flex items-center gap-2 rounded-xl border border-[#343847] bg-[#0d0f16] px-3 py-2.5 text-sm">
        <Search size={15} className="text-[#9299ad]" aria-hidden />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search genres, parents or keys…" className="w-full bg-transparent outline-none" />
      </label>

      {loading ? <p className="p-6 text-center text-sm text-[#9299ad]">Loading genres…</p>
        : <div className="overflow-x-auto rounded-xl border border-[#292d3a]">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#171923] text-xs uppercase text-[#9299ad]"><tr><th className="p-3">Genre</th><th className="p-3">Key</th><th className="p-3">Parent</th><th className="p-3">Status</th><th className="p-3">Source</th><th className="p-3"></th></tr></thead>
              <tbody>
                {visible.map(g => (
                  <tr key={g.key} className="border-t border-[#292d3a]">
                    <td className="p-3 font-bold">{g.name}</td>
                    <td className="p-3 text-xs text-[#9299ad]">{g.key}</td>
                    <td className="p-3 text-xs">{g.parentName ?? '—'}</td>
                    <td className="p-3 text-xs">{g.status ?? 'Active'}</td>
                    <td className="p-3 text-xs">{data?.source === 'database' ? 'Database' : 'Built-in'}</td>
                    <td className="p-3">
                      {data?.synced ? (
                        <button onClick={() => setForm({ id: g.key, genreName: g.name, parentGenreKey: g.parentKey ?? '', genreDescription: g.description ?? '', genreAliases: (g as any).aliases ?? '', genreStatus: (g.status as any) === 'Inactive' ? 'Inactive' : 'Active' })} className="rounded-lg border border-[#343847] px-2.5 py-1.5 text-xs font-bold">Edit</button>
                      ) : <span className="text-xs text-[#9299ad]">Read-only until synced</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
    </div>
  );
}
