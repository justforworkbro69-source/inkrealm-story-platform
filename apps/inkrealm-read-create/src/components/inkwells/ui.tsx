import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { BadgeCheck, Feather } from 'lucide-react';
import { cn } from '@project/components/lib/utils';

/** Inkwells visual tokens — deep violet surfaces, lavender text, restrained gold. */
export const iw = {
  panel: 'rounded-2xl border border-[#2a2150] bg-[#120e26]',
  panelSoft: 'rounded-2xl border border-[#231b44] bg-[#0f0b20]',
  muted: 'text-[#a59cc8]',
  faint: 'text-[#776e9c]',
  label: 'text-[11px] font-bold uppercase tracking-[0.14em] text-[#9d8fe0]',
  input: 'w-full rounded-xl border border-[#2c2352] bg-[#0b0819] px-3 py-2.5 text-sm text-[#efeaff] placeholder:text-[#6b6290] focus:border-[#8b6cf0] focus:outline-none focus:ring-2 focus:ring-[#8b6cf0]/30',
  btn: 'inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
  primary: 'bg-[#7b5cf0] text-white shadow-[0_8px_24px_-12px_rgba(123,92,240,0.9)] hover:bg-[#8a6ef5]',
  ghost: 'border border-[#2f2657] bg-[#151030] text-[#e3dcff] hover:border-[#4a3c86] hover:bg-[#1b1540]',
  danger: 'border border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20',
  gold: 'text-[#e2c27a]',
  chip: 'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium',
};

const CATEGORY_HUES: Record<string, [string, string]> = {
  General: ['#3b2a78', '#17112f'],
  Fantasy: ['#4b2b8a', '#1a1035'],
  'Science Fiction': ['#243a7a', '#0e1230'],
  Romance: ['#6a2a6e', '#1d0f2a'],
  'Mystery & Detective': ['#2e2f5a', '#0f0e1f'],
  Horror: ['#4a1838', '#12080f'],
  'Action & Adventure': ['#5a3a2a', '#1a1022'],
  'Historical Fiction': ['#5a4a2a', '#1a1424'],
  'Cultivation & Martial Arts': ['#2a5a55', '#0d1a22'],
};

/** Renders THIS community's own banner at its saved focal point; tasteful fallback only when none was uploaded. */
export function BannerImage({ src, focalX = 50, focalY = 50, category = 'General', name = '', className }: { src?: string; focalX?: number; focalY?: number; category?: string; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const [a, b] = CATEGORY_HUES[category] ?? CATEGORY_HUES.General;
  return (
    <div className={cn('relative overflow-hidden bg-[#0f0b20]', className)}>
      {src && !failed ? (
        <img src={src} alt={name ? `${name} banner` : ''} loading="lazy" decoding="async" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: `${focalX}% ${focalY}%` }} />
      ) : (
        <div className="absolute inset-0" style={{ background: `radial-gradient(120% 90% at 85% 10%, ${a} 0%, transparent 60%), linear-gradient(135deg, ${a} 0%, ${b} 75%)` }}>
          <Feather className="absolute -bottom-4 right-4 h-24 w-24 rotate-12 text-white/[0.06]" aria-hidden />
        </div>
      )}
    </div>
  );
}

export function Emblem({ src, name, className }: { src?: string; name: string; className?: string }) {
  return (
    <div className={cn('grid shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-[#120e26] bg-gradient-to-br from-[#5b3fd0] to-[#2a1c66] font-serif text-white shadow-lg', className)}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="text-lg font-semibold">{name.trim().charAt(0).toUpperCase() || 'I'}</span>}
    </div>
  );
}

export function Avatar({ src, name, size = 32 }: { src?: string; name: string; size?: number }) {
  return src
    ? <img src={src} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-full bg-[#2a2058] text-xs font-semibold text-[#d9d0ff]" style={{ width: size, height: size }}>{name.trim().charAt(0).toUpperCase() || '?'}</span>;
}

export function OfficialBadge() {
  return <span className={cn(iw.chip, 'border-[#e2c27a]/40 bg-[#e2c27a]/10 text-[#ecd39a]')}><BadgeCheck size={12} aria-hidden /> Official</span>;
}

export function TimeAgo({ iso }: { iso?: string | null }) {
  const [text, setText] = useState('');
  useEffect(() => { if (iso) setText(formatDistanceToNow(new Date(iso), { addSuffix: true })); }, [iso]);
  return <span suppressHydrationWarning>{text}</span>;
}

export function errorText(e: unknown, fallback = 'Something went wrong. Please try again.') {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** Tiny loader: runs `fn` on mount and whenever `deps` change; exposes reload. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true); setError('');
    try { const result = await fn(); if (id === seq.current) setData(result); }
    catch (e) { if (id === seq.current) setError(errorText(e, 'This could not be loaded.')); }
    finally { if (id === seq.current) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-2xl bg-[#1a1436]', className)} />;
}
