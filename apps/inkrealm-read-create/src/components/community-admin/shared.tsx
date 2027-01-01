import type { ReactNode } from 'react';
import { toast } from 'sonner';

export const card = 'rounded-xl border border-[#2a2240] bg-[#0f1219] p-4';
export const input = 'rounded-lg border border-[#2a2240] bg-[#0b0d13] px-2.5 py-1.5 text-xs text-[#ece9f4] placeholder:text-[#6f6a84]';

export function Btn({ children, onClick, disabled, tone = 'default', type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; tone?: 'default' | 'primary' | 'danger'; type?: 'button' | 'submit' }) {
  const tones = {
    default: 'border border-[#2a2240] text-[#d6d1e6] hover:bg-[#1c2130]',
    primary: 'bg-[#5b2fc0] text-white hover:brightness-110',
    danger: 'border border-rose-500/40 text-rose-300 hover:bg-rose-500/10',
  };
  return <button type={type} onClick={onClick} disabled={disabled} className={`rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]}`}>{children}</button>;
}

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#a9a2c2]">
      <span>{total} record{total === 1 ? '' : 's'} · page {page + 1} of {pages}</span>
      <div className="flex gap-2">
        <Btn disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</Btn>
        <Btn disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Next</Btn>
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const tone = /suspend|escalat/i.test(status) ? 'border-amber-400/40 text-amber-300' : /archiv|dismiss|hidden/i.test(status) ? 'border-slate-500/40 text-slate-300' : /resolv|active|published/i.test(status) ? 'border-emerald-400/40 text-emerald-300' : 'border-sky-400/40 text-sky-300';
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${tone}`}>{status}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-[#2a2240] p-6 text-center text-xs text-[#a9a2c2]">{children}</p>;
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-4 text-xs text-rose-200">
      {error instanceof Error ? error.message : 'Could not load this section.'} <button type="button" className="ml-2 underline" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-[#1a1f2b]" />)}</div>;
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export const toastError = (error: unknown) => toast.error(error instanceof Error ? error.message : 'That action failed.');
