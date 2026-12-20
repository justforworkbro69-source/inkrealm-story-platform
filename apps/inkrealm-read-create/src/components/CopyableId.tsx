import { useState } from 'react';
import { Check, Copy, AlertCircle } from 'lucide-react';

/**
 * Robust copy-to-clipboard for INKREALM IDs.
 *
 * `navigator.clipboard` is unavailable on insecure origins and can be denied
 * by the browser; a silent failure there is exactly the "copy button does not
 * work" experience. This helper tries the modern API, falls back to a hidden
 * textarea + execCommand, and finally selects the on-page text so the reader
 * can press Ctrl/Cmd+C — it always reports what happened.
 */
export async function copyText(text: string): Promise<'copied' | 'fallback'> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    /* fall through to the textarea path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    if (ok) return 'copied';
  } catch {
    /* fall through to manual selection */
  }
  return 'fallback';
}

type Tone = 'night' | 'day';

/**
 * Big, bold, copyable ID display. `variant="hero"` is the large
 * profile/book-ID block; `variant="compact"` is an inline chip.
 */
export function CopyableId({
  label,
  value,
  hint,
  variant = 'hero',
  tone = 'night',
  placeholder = 'Assigned after the next database sync',
}: {
  label: string;
  value: string | null | undefined;
  hint?: string;
  variant?: 'hero' | 'compact';
  tone?: Tone;
  placeholder?: string;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const text = String(value ?? '').trim();
  const selectSelf = (node: HTMLElement | null) => {
    if (!node) return;
    try {
      const range = document.createRange();
      range.selectNodeContents(node);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch {
      /* selection is best-effort */
    }
  };
  const copy = async (event: React.MouseEvent<HTMLElement>) => {
    if (!text) return;
    const result = await copyText(text);
    setState(result);
    if (result === 'fallback') {
      const block = (event.currentTarget.closest('[data-copyable-id]') as HTMLElement) ?? null;
      selectSelf(block?.querySelector('[data-copyable-value]') ?? null);
    }
    window.setTimeout(() => setState('idle'), 2600);
  };

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={copy}
        disabled={!text}
        title={`Copy ${label}`}
        aria-label={`Copy ${label} ${text || placeholder}`}
        data-copyable-id
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-black tracking-wide disabled:opacity-60 ${
          tone === 'night'
            ? 'border-violet-400/50 bg-violet-500/15 text-[#d9c9ff]'
            : 'border-violet-400/60 bg-violet-500/10 text-violet-800'
        }`}
      >
        <span data-copyable-value className="select-all font-mono">{text || placeholder}</span>
        {state === 'copied' ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
      </button>
    );
  }

  return (
    <div
      data-copyable-id
      className={`w-full max-w-xl rounded-2xl border px-4 py-3 sm:px-5 sm:py-4 ${
        tone === 'night' ? 'border-[#4a3f79] bg-[#1b1738]' : 'border-[#cdbf9d] bg-[#f4ecd9]'
      }`}
    >
      <div className={`text-[13px] font-black uppercase tracking-[0.22em] ${tone === 'night' ? 'text-[#bca8e8]' : 'text-[#8a6d2f]'}`}>
        {label}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-3">
        <span
          data-copyable-value
          onCopy={undefined}
          className={`select-all break-all font-mono text-2xl font-black leading-tight sm:text-3xl ${
            text ? (tone === 'night' ? 'text-[#f4efff]' : 'text-[#2b2233]') : 'opacity-60'
          }`}
        >
          {text || placeholder}
        </span>
        <button
          type="button"
          onClick={copy}
          disabled={!text}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50 ${
            state === 'copied' ? 'bg-emerald-600' : 'bg-[#5D3FD3]'
          }`}
        >
          {state === 'copied' ? <Check size={16} aria-hidden /> : state === 'fallback' ? <AlertCircle size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          {state === 'copied' ? 'Copied!' : 'Copy ID'}
        </button>
      </div>
      {state === 'fallback' ? (
        <p role="status" className={`mt-2 text-xs font-bold ${tone === 'night' ? 'text-amber-300' : 'text-amber-800'}`}>
          Copy was blocked by the browser — the ID is selected now, press Ctrl+C (or Cmd+C).
        </p>
      ) : hint ? (
        <p className={`mt-2 text-xs font-semibold ${tone === 'night' ? 'text-[#9d92c4]' : 'text-[#7d6b45]'}`}>{hint}</p>
      ) : null}
    </div>
  );
}
