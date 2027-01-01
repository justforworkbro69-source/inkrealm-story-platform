import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@project/components/ui/dialog';
import { Switch } from '@project/components/ui/switch';
import { cn } from '@project/components/lib/utils';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { joinGuild } from '../../lib/guild.functions';
import { errorText, iw } from './ui';

export function JoinDialog({ open, onOpenChange, guild, onJoined }: {
  open: boolean; onOpenChange: (v: boolean) => void; guild: { id: string; name: string; category: string; rules: string; introQuestions: string[] }; onJoined: () => void;
}) {
  const [answers, setAnswers] = useState<string[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [notifications, setNotifications] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setAnswers(guild.introQuestions.map(() => '')); setGenres([guild.category]); } }, [open, guild.introQuestions, guild.category]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await joinGuild({ data: { guildId: guild.id, answers: guild.introQuestions.map((question, i) => ({ question, answer: (answers[i] ?? '').trim() })), preferences: { notifications, genres } } });
      toast.success(r.alreadyMember ? 'You are already a member.' : `Welcome to ${guild.name}!`);
      onOpenChange(false); onJoined();
    } catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto border-[#2a2150] bg-[#100c22] text-[#ece7ff] [&>button]:text-[#b9b0dc]">
        <DialogTitle className="font-serif text-xl text-white">Join {guild.name}</DialogTitle>
        <DialogDescription className={cn('text-sm', iw.muted)}>Introduce yourself — answers are optional and visible to the Inkwell’s leaders.</DialogDescription>
        {guild.rules && <div className={cn('max-h-32 overflow-y-auto p-3 text-sm', iw.panelSoft)}><p className={iw.label}>Community rules</p><p className="mt-1 whitespace-pre-wrap text-[#d6cff5]">{guild.rules}</p></div>}
        {guild.introQuestions.map((q, i) => (
          <label key={i} className="block"><span className="text-sm font-medium text-[#ece7ff]">{q}</span><textarea value={answers[i] ?? ''} onChange={e => setAnswers(a => a.map((x, j) => (j === i ? e.target.value : x)))} rows={2} maxLength={1000} className={cn(iw.input, 'mt-1.5')} /></label>
        ))}
        <div>
          <p className={iw.label}>Your interests</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GUILD_CATEGORIES.filter(c => c !== 'General').map(c => {
              const on = genres.includes(c);
              return <button key={c} type="button" aria-pressed={on} onClick={() => setGenres(g => (on ? g.filter(x => x !== c) : [...g, c].slice(0, 10)))} className={cn(iw.chip, on ? 'border-[#8b6cf0] bg-[#7b5cf0]/25 text-white' : 'border-[#2c2352] text-[#b9b0dc]')}>{c}</button>;
            })}
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm"><span>Notify me about announcements, events, replies and reactions</span><Switch checked={notifications} onCheckedChange={setNotifications} /></label>
        <div className="flex justify-end gap-2">
          <button onClick={() => onOpenChange(false)} disabled={busy} className={cn(iw.btn, iw.ghost)}>Cancel</button>
          <button onClick={() => void join()} disabled={busy} className={cn(iw.btn, iw.primary)}>{busy && <Loader2 size={14} className="animate-spin" />} Join Inkwell</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
