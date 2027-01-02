import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import { Droplets, Loader2, Plus, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@project/components/ui/dialog';
import { cn } from '@project/components/lib/utils';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { createMemberGuild, getGuildCreationQuote } from '../../lib/guild.functions';
import { BannerEditor, EmblemPicker, type BannerValue } from './BannerEditor';
import { InkwellCard } from './InkwellCard';
import { errorText, iw } from './ui';

const detailsSchema = z.object({
  name: z.string().trim().min(3, { error: 'Give your Inkwell a name of at least 3 characters.' }).max(80, { error: 'Keep the name under 80 characters.' }),
  description: z.string().trim().min(10, { error: 'Describe your Inkwell in at least 10 characters.' }).max(2000),
  rules: z.string().trim().max(4000, { error: 'Rules must be under 4,000 characters.' }),
});

type Category = (typeof GUILD_CATEGORIES)[number];
const STEPS = ['Details', 'Banner & emblem', 'Preview & create'] as const;

export function CreateInkwellDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: (id: string) => void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('General');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [questions, setQuestions] = useState<string[]>([]);
  const [banner, setBanner] = useState<BannerValue>({ url: '', focalX: 50, focalY: 50 });
  const [emblem, setEmblem] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof getGuildCreationQuote>> | null>(null);
  // Banner upload is shown only to the platform Owner/Co-owner (server-verified
  // via the creation quote); founders create the Inkwell banner-free otherwise.
  const canManageBanner = quote?.canManageInkwellBanner ?? false;
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  // One key per attempt: a double-click or network retry replays instead of charging twice.
  const [requestKey, setRequestKey] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(0); setErrors({}); setConfirmed(false);
    setRequestKey(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    getGuildCreationQuote().then(setQuote).catch(() => setQuote(null));
  }, [open]);

  const validateDetails = () => {
    const parsed = detailsSchema.safeParse({ name, description, rules });
    const next: Record<string, string> = {};
    if (!parsed.success) for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
    questions.forEach((q, i) => { if (q.trim().length < 3) next[`q${i}`] = 'Questions need at least 3 characters (or remove it).'; });
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const result = await createMemberGuild({ data: {
        name: name.trim(), category, description: description.trim(), rules: rules.trim(),
        ...(canManageBanner ? { banner: banner.url || undefined, bannerFocalX: banner.focalX, bannerFocalY: banner.focalY } : {}),
        emblem: emblem || undefined,
        introQuestions: questions.map(q => q.trim()).filter(Boolean), requestKey,
      } });
      toast.success(result.idempotentReplay ? 'Your Inkwell was already created.' : `Inkwell founded — ${result.charged} InkDrops spent. Balance: ${result.balance}.`);
      onOpenChange(false);
      setName(''); setDescription(''); setRules(''); setQuestions([]); setBanner({ url: '', focalX: 50, focalY: 50 }); setEmblem('');
      if (result.guildId) onCreated(result.guildId);
    } catch (e) {
      toast.error(errorText(e, 'Your Inkwell could not be created. No InkDrops were deducted.'));
    } finally {
      setSubmitting(false);
    }
  };

  const preview = useMemo(() => ({ id: 'preview', name: name || 'Your Inkwell', category, description: description || 'Your description will appear here.', banner: canManageBanner ? banner.url : '', bannerFocalX: banner.focalX, bannerFocalY: banner.focalY, emblem, official: false, memberCount: 1, postCount: 0, status: 'Active' }), [name, category, description, banner, emblem, canManageBanner]);

  return (
    <Dialog open={open} onOpenChange={v => !submitting && onOpenChange(v)}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto border-[#2a2150] bg-[#100c22] p-0 text-[#ece7ff] [&>button]:text-[#b9b0dc]">
        <div className="border-b border-[#231b44] px-5 pb-4 pt-5 sm:px-6">
          <DialogTitle className="font-serif text-xl font-semibold text-white">Found an Inkwell</DialogTitle>
          <DialogDescription className={cn('mt-1 text-sm', iw.muted)}>Step {step + 1} of 3 · {step === 1 && !canManageBanner ? 'Emblem' : STEPS[step]}</DialogDescription>
          <div className="mt-3 flex gap-1.5">{STEPS.map((s, i) => <span key={s} className={cn('h-1 flex-1 rounded-full', i <= step ? 'bg-[#8b6cf0]' : 'bg-[#2a2150]')} />)}</div>
        </div>

        <div className="space-y-4 px-5 py-5 sm:px-6">
          {step === 0 && (
            <>
              <Field label="Name" error={errors.name}><input value={name} onChange={e => setName(e.target.value)} maxLength={80} className={iw.input} placeholder="e.g. The Midnight Archivists" /></Field>
              <Field label="Category"><select value={category} onChange={e => setCategory(e.target.value as Category)} className={iw.input}>{GUILD_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Description" error={errors.description}><textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={2000} className={iw.input} placeholder="What will members read, discuss and share here?" /></Field>
              <Field label="Community rules" hint="Optional — one rule per line works well."><textarea value={rules} onChange={e => setRules(e.target.value)} rows={3} maxLength={4000} className={iw.input} placeholder={'Be kind.\nTag spoilers.'} /></Field>
              <div>
                <p className={iw.label}>Introduction questions <span className="normal-case tracking-normal opacity-70">(optional, asked when readers join)</span></p>
                <div className="mt-2 space-y-2">
                  {questions.map((q, i) => (
                    <div key={i}>
                      <div className="flex gap-2"><input value={q} onChange={e => setQuestions(qs => qs.map((x, j) => (j === i ? e.target.value : x)))} maxLength={200} className={iw.input} placeholder="What brings you here?" /><button type="button" aria-label="Remove question" onClick={() => setQuestions(qs => qs.filter((_, j) => j !== i))} className={cn(iw.btn, iw.ghost, 'px-3')}><X size={14} /></button></div>
                      {errors[`q${i}`] && <p className="mt-1 text-xs text-rose-300">{errors[`q${i}`]}</p>}
                    </div>
                  ))}
                  {questions.length < 5 && <button type="button" onClick={() => setQuestions(qs => [...qs, ''])} className={cn(iw.btn, iw.ghost, 'py-2')}><Plus size={14} aria-hidden /> Add question</button>}
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              {canManageBanner ? (
                <div><p className={cn(iw.label, 'mb-2')}>Banner</p><BannerEditor value={banner} onChange={setBanner} name={name} category={category} emblem={emblem} /></div>
              ) : (
                <p className="rounded-xl border border-[#2c2352] bg-[#0d0a1c] p-3 text-sm text-[#b9b0dc]">Banner artwork is set by the platform Owner or Co-owner after creation — your Inkwell starts with the standard Inkwell banner.</p>
              )}
              <div><p className={cn(iw.label, 'mb-2')}>Emblem</p><EmblemPicker value={emblem} onChange={setEmblem} name={name} /></div>
            </>
          )}
          {step === 2 && (
            <>
              <div className="mx-auto max-w-sm"><InkwellCard inkwell={preview} onOpen={() => setStep(1)} /></div>
              {rules.trim() && <div className={cn('p-4 text-sm', iw.panelSoft)}><p className={iw.label}>Rules</p><p className="mt-1 whitespace-pre-wrap text-[#d6cff5]">{rules}</p></div>}
              <div className="rounded-2xl border border-[#e2c27a]/30 bg-[#e2c27a]/[0.06] p-4">
                <p className="flex items-center gap-2 font-semibold text-[#ecd39a]"><Droplets size={16} aria-hidden /> Founding costs {quote?.cost ?? 10} InkDrops</p>
                <p className={cn('mt-1 text-sm', iw.muted)}>{quote ? quote.message : 'Checking your balance…'} InkDrops are only deducted once your Inkwell is successfully created.</p>
                {quote?.canAfford && <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="h-4 w-4 accent-[#8b6cf0]" /> Spend {quote.cost} InkDrops to found this Inkwell (balance after: {quote.balance - quote.cost}).</label>}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-[#231b44] px-5 py-4 sm:px-6">
          <button type="button" onClick={() => (step === 0 ? onOpenChange(false) : setStep(s => s - 1))} disabled={submitting} className={cn(iw.btn, iw.ghost)}>{step === 0 ? 'Cancel' : 'Back'}</button>
          {step < 2
            ? <button type="button" onClick={() => { if (step === 0 && !validateDetails()) return; setStep(s => s + 1); }} className={cn(iw.btn, iw.primary)}>Continue</button>
            : <button type="button" onClick={() => void submit()} disabled={submitting || !quote?.canAfford || !confirmed} className={cn(iw.btn, iw.primary)}>{submitting && <Loader2 size={15} className="animate-spin" aria-hidden />} {submitting ? 'Founding…' : 'Create Inkwell'}</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={iw.label}>{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <span className={cn('mt-1 block text-xs', iw.faint)}>{hint}</span>}
      {error && <span className="mt-1 block text-xs text-rose-300">{error}</span>}
    </label>
  );
}
