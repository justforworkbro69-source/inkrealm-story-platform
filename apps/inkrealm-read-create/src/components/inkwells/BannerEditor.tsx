import { useRef, useState } from 'react';
import { useUpload } from 'zitejs/upload';
import { ImagePlus, Loader2, Move, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { updateInkwellBanner } from '../../lib/guild.functions';
import { BannerImage, Emblem, errorText, iw } from './ui';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const BANNER_MAX = 5 * 1024 * 1024;
export const EMBLEM_MAX = 2 * 1024 * 1024;

export type BannerValue = { url: string; focalX: number; focalY: number };

/** Client-side pre-check; the server re-verifies type and size on save. */
export function checkImage(file: File, max: number): string | null {
  if (!ALLOWED.has(file.type)) return 'Please choose a PNG, JPG or WebP image.';
  if (file.size > max) return `That image is ${(file.size / 1024 / 1024).toFixed(1)} MB — the limit is ${max / 1024 / 1024} MB.`;
  return null;
}

/**
 * Upload / replace / remove / position a community banner, previewing how it
 * will look on the community page and on discovery cards. The previous banner
 * stays in place until a new upload finishes successfully.
 */
export function BannerEditor({ value, onChange, original, name, category, emblem }: {
  value: BannerValue; onChange: (v: BannerValue) => void; original?: BannerValue; name: string; category: string; emblem?: string;
}) {
  const { upload, isUploading } = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const pick = async (file?: File) => {
    if (!file) return;
    const problem = checkImage(file, BANNER_MAX);
    if (problem) { setError(problem); return; }
    setError('');
    try {
      const { url } = await upload(file);
      onChange({ url, focalX: 50, focalY: 50 });
    } catch {
      setError('The upload did not finish. Your current banner is unchanged — please try again.');
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const setFocal = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!value.url || (e.type === 'pointermove' && e.buttons !== 1)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onChange({ ...value, focalX: Math.round(Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100))), focalY: Math.round(Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100))) });
  };

  const changed = original && (original.url !== value.url || original.focalX !== value.focalX || original.focalY !== value.focalY);

  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={e => void pick(e.target.files?.[0])} />
      {value.url ? (
        <div>
          <p className={cn(iw.label, 'mb-1.5 flex items-center gap-1')}><Move size={12} aria-hidden /> Drag or tap to set the focal point</p>
          <div onPointerDown={setFocal} onPointerMove={setFocal} className="relative aspect-[3/1] cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-[#2c2352]">
            <img src={value.url} alt="Banner preview" draggable={false} className="h-full w-full object-contain bg-black/40" />
            <span className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.5)]" style={{ left: `${value.focalX}%`, top: `${value.focalY}%` }} />
            {isUploading && <div className="absolute inset-0 grid place-items-center bg-black/60 text-sm text-white"><Loader2 className="animate-spin" aria-hidden /></div>}
          </div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={cn('text-xs', iw.muted)}>Horizontal {value.focalX}%<input type="range" min={0} max={100} value={value.focalX} onChange={e => onChange({ ...value, focalX: Number(e.target.value) })} className="mt-1 w-full accent-[#8b6cf0]" /></label>
            <label className={cn('text-xs', iw.muted)}>Vertical {value.focalY}%<input type="range" min={0} max={100} value={value.focalY} onChange={e => onChange({ ...value, focalY: Number(e.target.value) })} className="mt-1 w-full accent-[#8b6cf0]" /></label>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()} disabled={isUploading}
          className="flex aspect-[3/1] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#3a2f6a] bg-[#0d0a1c] text-sm text-[#b9b0dc] transition hover:border-[#8b6cf0] hover:bg-[#130e2a]">
          {isUploading ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
          <span className="font-medium">{isUploading ? 'Uploading banner…' : 'Upload a banner image'}</span>
          <span className={cn('text-xs', iw.faint)}>PNG, JPG or WebP · up to 5 MB · wide images (3:1) work best</span>
        </button>
      )}

      <div className="flex flex-wrap gap-2">
        {value.url && <button type="button" disabled={isUploading} onClick={() => input.current?.click()} className={cn(iw.btn, iw.ghost, 'py-2')}><RefreshCw size={14} aria-hidden /> Replace</button>}
        {value.url && <button type="button" disabled={isUploading} onClick={() => onChange({ url: '', focalX: 50, focalY: 50 })} className={cn(iw.btn, iw.danger, 'py-2')}><Trash2 size={14} aria-hidden /> Remove</button>}
        {changed && <button type="button" disabled={isUploading} onClick={() => onChange(original!)} className={cn(iw.btn, iw.ghost, 'py-2')}><Undo2 size={14} aria-hidden /> Undo changes</button>}
      </div>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
        <div>
          <p className={cn(iw.label, 'mb-1.5')}>Community page</p>
          <div className="overflow-hidden rounded-xl border border-[#2c2352]">
            <BannerImage src={value.url} focalX={value.focalX} focalY={value.focalY} category={category} className="h-24 sm:h-28" />
            <div className="flex items-center gap-2 bg-[#120e26] px-3 pb-2">
              <Emblem src={emblem} name={name || 'I'} className="-mt-5 h-10 w-10 rounded-xl" />
              <span className="truncate font-serif text-sm font-semibold text-white">{name || 'Your Inkwell'}</span>
            </div>
          </div>
        </div>
        <div>
          <p className={cn(iw.label, 'mb-1.5')}>Discovery card</p>
          <div className="overflow-hidden rounded-xl border border-[#2c2352]">
            <BannerImage src={value.url} focalX={value.focalX} focalY={value.focalY} category={category} className="aspect-[16/7]" />
            <div className="bg-[#120e26] px-3 py-2"><span className="block truncate font-serif text-sm font-semibold text-white">{name || 'Your Inkwell'}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Emblem / avatar picker — separate from the banner, so one never replaces the other. */
export function EmblemPicker({ value, onChange, name }: { value: string; onChange: (url: string) => void; name: string }) {
  const { upload, isUploading } = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    const problem = checkImage(file, EMBLEM_MAX);
    if (problem) { setError(problem); return; }
    setError('');
    try { onChange((await upload(file)).url); }
    catch { setError('The upload did not finish. Your current emblem is unchanged.'); }
    finally { if (input.current) input.current.value = ''; }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={e => void pick(e.target.files?.[0])} />
      <div className="relative"><Emblem src={value} name={name || 'I'} className="h-16 w-16" />{isUploading && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60"><Loader2 className="animate-spin text-white" size={18} aria-hidden /></div>}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={isUploading} onClick={() => input.current?.click()} className={cn(iw.btn, iw.ghost, 'py-2')}><ImagePlus size={14} aria-hidden /> {value ? 'Replace emblem' : 'Upload emblem'}</button>
        {value && <button type="button" disabled={isUploading} onClick={() => onChange('')} className={cn(iw.btn, iw.danger, 'py-2')}><Trash2 size={14} aria-hidden /> Remove</button>}
      </div>
      <p className={cn('w-full text-xs', iw.faint)}>Square PNG, JPG or WebP · up to 2 MB</p>
      {error && <p role="alert" className="w-full text-sm text-rose-300">{error}</p>}
    </div>
  );
}

export type InkwellBannerGuild = { id: string; name: string; category: string; banner: string; bannerFocalX: number; bannerFocalY: number; emblem?: string };

/**
 * Owner/Co-owner-only Inkwell banner upload: pick/replace/remove a banner,
 * set its focal point, then save through `updateInkwellBanner`, which
 * re-checks the Owner/Co-owner role server-side, verifies the uploaded file,
 * writes it and re-reads it back before reporting success. Render this ONLY
 * when the server-verified viewer flag (`canManageInkwellBanner`) is true —
 * every other viewer gets `InkwellBannerLocked` instead.
 */
export function InkwellBannerUploader({ guild, onSaved }: { guild: InkwellBannerGuild; onSaved?: () => void }) {
  const original: BannerValue = { url: guild.banner, focalX: guild.bannerFocalX, focalY: guild.bannerFocalY };
  const [banner, setBanner] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = banner.url !== guild.banner || banner.focalX !== guild.bannerFocalX || banner.focalY !== guild.bannerFocalY;

  const save = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await updateInkwellBanner({ data: {
        guildId: guild.id,
        ...(banner.url !== guild.banner ? (banner.url ? { banner: banner.url } : { removeBanner: true }) : {}),
        bannerFocalX: banner.focalX, bannerFocalY: banner.focalY,
      } });
      if (!result.saved || result.banner !== banner.url) throw new Error('The banner upload completed, but the saved banner could not be confirmed. Please reload and try again.');
      setMessage('Banner saved and verified.');
      onSaved?.();
    } catch (e) {
      setError(errorText(e, 'The banner was not saved. Your current banner is unchanged.'));
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <BannerEditor value={banner} onChange={setBanner} original={original} name={guild.name} category={guild.category} emblem={guild.emblem} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !dirty} onClick={() => void save()} className={cn(iw.btn, iw.primary)}>
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
          {busy ? 'Saving banner…' : 'Save banner'}
        </button>
        <span className={cn('text-xs', iw.faint)}>Platform Owner / Co-owner only. The server verifies the upload before anything changes.</span>
      </div>
      {message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}

/** Read-only banner view for everyone except the platform Owner/Co-owner: the
 * banner itself stays visible on the Inkwell, but no upload control is shown. */
export function InkwellBannerLocked({ guild }: { guild: InkwellBannerGuild }) {
  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-[#2c2352]">
        <BannerImage src={guild.banner} focalX={guild.bannerFocalX} focalY={guild.bannerFocalY} category={guild.category} name={guild.name} className="h-28 sm:h-32" />
      </div>
      <p className={cn('text-xs', iw.faint)}>Only the platform Owner and Co-owner can change this Inkwell&rsquo;s banner.</p>
    </div>
  );
}
