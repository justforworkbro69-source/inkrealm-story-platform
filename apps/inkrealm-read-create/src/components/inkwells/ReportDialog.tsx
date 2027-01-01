import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@project/components/ui/dialog';
import { cn } from '@project/components/lib/utils';
import { reportGuildContent } from '../../lib/guild.functions';
import { errorText, iw } from './ui';

const CATEGORIES = ['Harassment', 'Bullying', 'Threats', 'Hate or discrimination', 'Impersonation', 'Spam', 'Inappropriate content', 'Other'] as const;
export type ReportTarget = { guildId: string; targetType: 'Guild' | 'Guild Post' | 'Guild Reply'; targetId: string; label: string };

export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Inappropriate content');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!target) return;
    if (description.trim().length < 5) { toast.error('Tell the moderators a little about the problem (at least 5 characters).'); return; }
    setBusy(true);
    try {
      const r = await reportGuildContent({ data: { ...target, category, description: description.trim() } });
      toast.success(r.duplicate ? 'You already reported this — moderators have it.' : 'Report sent to the moderators. Thank you.');
      setDescription(''); onClose();
    } catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={Boolean(target)} onOpenChange={v => !v && !busy && onClose()}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md border-[#2a2150] bg-[#100c22] text-[#ece7ff] [&>button]:text-[#b9b0dc]">
        <DialogTitle className="font-serif text-lg text-white">Report {target?.label}</DialogTitle>
        <DialogDescription className={cn('text-sm', iw.muted)}>Reports go privately to this Inkwell’s moderators and INKREALM staff.</DialogDescription>
        <label className="block"><span className={iw.label}>Reason</span><select value={category} onChange={e => setCategory(e.target.value as typeof category)} className={cn(iw.input, 'mt-1.5')}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className={iw.label}>Details</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={4} maxLength={2000} className={cn(iw.input, 'mt-1.5')} placeholder="What happened?" /></label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className={cn(iw.btn, iw.ghost)}>Cancel</button>
          <button onClick={() => void submit()} disabled={busy} className={cn(iw.btn, iw.primary)}>{busy && <Loader2 size={14} className="animate-spin" />} Send report</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
