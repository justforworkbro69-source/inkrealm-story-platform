import { useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@project/components/lib/utils';
import { reactToGuildContent } from '../../lib/guild.functions';
import { errorText } from './ui';

export const REACTIONS = [
  { key: 'Like', emoji: '👍' },
  { key: 'Love', emoji: '❤️' },
  { key: 'Insightful', emoji: '💡' },
  { key: 'Support', emoji: '🤝' },
  { key: 'Funny', emoji: '😄' },
] as const;
type ReactionKey = (typeof REACTIONS)[number]['key'];

/** One reaction per reader per item; updates instantly and reverts if the server refuses. */
export function ReactionBar({ targetId, targetType, counts, mine, canReact, onNeedJoin }: {
  targetId: string; targetType: 'Post' | 'Reply'; counts: Record<string, number>; mine: string | null; canReact: boolean; onNeedJoin: () => void;
}) {
  const [state, setState] = useState({ counts, mine });
  const [busy, setBusy] = useState(false);
  const toggle = async (key: ReactionKey) => {
    if (!canReact) { onNeedJoin(); return; }
    if (busy) return;
    const prev = state;
    const next = { ...prev.counts };
    if (prev.mine) next[prev.mine] = Math.max(0, (next[prev.mine] ?? 1) - 1);
    const removing = prev.mine === key;
    if (!removing) next[key] = (next[key] ?? 0) + 1;
    setState({ counts: next, mine: removing ? null : key });
    setBusy(true);
    try { await reactToGuildContent({ data: { targetId, targetType, reaction: key } }); }
    catch (e) { setState(prev); toast.error(errorText(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap gap-1">
      {REACTIONS.map(r => {
        const count = state.counts[r.key] ?? 0;
        const active = state.mine === r.key;
        return (
          <button key={r.key} onClick={() => void toggle(r.key)} aria-pressed={active} aria-label={`${r.key}${count ? ` (${count})` : ''}`} title={r.key}
            className={cn('inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs transition', active ? 'border-[#8b6cf0] bg-[#7b5cf0]/25 text-white' : 'border-[#2a2150] text-[#b9b0dc] hover:border-[#4a3c86]', !count && !active && 'opacity-70')}>
            <span aria-hidden>{r.emoji}</span>{count > 0 && <span>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
