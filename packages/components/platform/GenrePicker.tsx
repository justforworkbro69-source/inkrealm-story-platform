import { useEffect, useMemo, useRef, useState } from 'react';
import { GENRE_CATALOGUE, genreDisplayName, normaliseGenreKey, resolvePrimaryGenre, slugifyGenre, type FlatGenre } from '../platform/genre-catalogue';

/**
 * INKREALM genre picker: a searchable, grouped, multi-select control with an
 * explicit Primary genre choice. Values are stable catalogue keys. Legacy or
 * custom values already on a story are preserved and shown, never dropped.
 */
export function GenrePicker({
  value,
  primary,
  onChange,
  max = 8,
  allowCustom = true,
  catalogue,
  label = 'Genres',
  hint,
}: {
  value: string[];
  primary?: string;
  onChange: (next: { genres: string[]; primary: string }) => void;
  max?: number;
  allowCustom?: boolean;
  catalogue?: { key: string; name: string; parentKey: string | null; parentName: string | null; legacy?: boolean }[];
  label?: string;
  hint?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const flat: FlatGenre[] = useMemo(() => {
    if (catalogue && catalogue.length) {
      return catalogue.map((g, i) => ({ key: g.key, name: g.name, parentKey: g.parentKey, parentName: g.parentName, order: i, aliases: [g.key, g.name.toLowerCase()], legacy: g.legacy }));
    }
    const out: FlatGenre[] = [];
    let order = 0;
    for (const p of GENRE_CATALOGUE) {
      out.push({ key: p.key, name: p.name, parentKey: null, parentName: null, order: order++, aliases: [p.key, p.name.toLowerCase()] });
      for (const c of p.children) out.push({ key: c.key, name: c.name, parentKey: p.key, parentName: p.name, order: order++, aliases: [c.key, c.name.toLowerCase()] });
    }
    return out;
  }, [catalogue]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = flat.filter(g => !q || g.name.toLowerCase().includes(q) || g.key.includes(q) || (g.parentName ?? '').toLowerCase().includes(q));
    const parents = matches.filter(g => !g.parentKey);
    return parents.map(p => ({ parent: p, children: matches.filter(c => c.parentKey === p.key) }));
  }, [flat, query]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const selectedNames = value.slice();
  const primaryKey = resolvePrimaryGenre(value, primary);

  const toggle = (key: string) => {
    const has = value.includes(key);
    let next: string[];
    if (has) next = value.filter(v => v !== key);
    else {
      if (value.length >= max) return;
      next = [...value, key];
    }
    onChange({ genres: next, primary: resolvePrimaryGenre(next, primaryKey) });
  };

  const addCustom = () => {
    const raw = custom.trim();
    if (!raw || value.length >= max) return;
    const key = slugifyGenre(raw);
    if (!key || value.includes(key)) {
      setCustom('');
      return;
    }
    const next = [...value, key];
    onChange({ genres: next, primary: resolvePrimaryGenre(next, primaryKey) });
    setCustom('');
  };

  return (
    <div ref={rootRef} className="relative">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold">{label}</span>
        <span className="text-xs opacity-70">{value.length}/{max} selected</span>
      </div>
      {hint && <p className="mb-2 text-xs opacity-70">{hint}</p>}
      {value.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {selectedNames.map(key => {
            const isPrimary = key === primaryKey;
            return (
              <span key={key} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${isPrimary ? 'border-violet-500 bg-violet-500/15' : 'border-[var(--line,#d8cbb6)]'}`}>
                {genreDisplayName(key, flat)}
                {isPrimary ? <span className="ml-1 rounded-full bg-violet-600 px-1.5 py-0.5 text-[12px] text-white">Primary</span> : (
                  <button type="button" onClick={() => onChange({ genres: value, primary: key })} className="ml-1 text-[12px] underline opacity-80">Make primary</button>
                )}
                <button type="button" aria-label={`Remove ${genreDisplayName(key, flat)}`} onClick={() => toggle(key)} className="ml-1 text-sm leading-none opacity-70 hover:opacity-100">×</button>
              </span>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(o => !o)} className="flex-1 rounded-xl border border-[var(--line,#d8cbb6)] px-3 py-2.5 text-left text-sm font-semibold" aria-expanded={open}>
          {value.length ? 'Add or change genres' : 'Choose genres'}
        </button>
      </div>
      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-3 shadow-xl" role="dialog" aria-label="Genre catalogue">
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search genres…" className="mb-3 w-full rounded-lg border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" />
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {grouped.map(({ parent, children }) => (
              <div key={parent.key}>
                <button type="button" onClick={() => toggle(parent.key)} className={`w-full rounded-lg px-2 py-1.5 text-left text-sm font-black ${value.includes(parent.key) ? 'bg-violet-500/15' : ''}`}>
                  {parent.name} {value.includes(parent.key) ? '✓' : ''}
                </button>
                <div className="mt-1 grid grid-cols-1 gap-1 pl-2 sm:grid-cols-2">
                  {children.map(c => (
                    <button key={c.key} type="button" onClick={() => toggle(c.key)} disabled={!value.includes(c.key) && value.length >= max} className={`rounded-lg px-2 py-1.5 text-left text-xs font-semibold disabled:opacity-40 ${value.includes(c.key) ? 'bg-violet-500/15 text-violet-700' : ''}`}>
                      {value.includes(c.key) ? '✓ ' : ''}{c.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!grouped.length && <p className="py-4 text-center text-xs opacity-70">No genre matches “{query}”.</p>}
          </div>
          {allowCustom && (
            <div className="mt-3 flex gap-2 border-t border-[var(--line,#d8cbb6)] pt-3">
              <input value={custom} onChange={e => setCustom(e.target.value)} maxLength={60} placeholder="Add a custom genre" className="min-w-0 flex-1 rounded-lg border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-xs" />
              <button type="button" onClick={addCustom} disabled={!custom.trim() || value.length >= max} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-40">Add</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Renders a stored genre list as readable chips (resolve legacy labels). */
export function GenreChips({ genres, primary, className = '' }: { genres: string[]; primary?: string; className?: string }) {
  if (!genres?.length) return null;
  const primaryKey = primary ? normaliseGenreKey(primary) : '';
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {genres.map(g => (
        <span key={g} className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${normaliseGenreKey(g) === primaryKey ? 'bg-violet-600 text-white' : 'bg-violet-500/10 text-violet-700'}`}>
          {genreDisplayName(g)}
        </span>
      ))}
    </div>
  );
}
