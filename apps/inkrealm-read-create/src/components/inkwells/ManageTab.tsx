import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plus, X } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { adminResolveGuildReport, getInkwell, updateGuildSettings } from '../../lib/guild.functions';
import { BannerEditor, EmblemPicker, type BannerValue } from './BannerEditor';
import { errorText, iw } from './ui';

type GuildCard = Awaited<ReturnType<typeof getInkwell>>['guild'];

type Category = (typeof GUILD_CATEGORIES)[number];

/** Manage an Inkwell — only images that actually changed are sent, and the server re-checks permission and files. */
export function ManageTab({ guild, onSaved }: { guild: GuildCard; onSaved: () => void }) {
  const originalBanner: BannerValue = { url: guild.banner, focalX: guild.bannerFocalX, focalY: guild.bannerFocalY };
  const [banner, setBanner] = useState(originalBanner);
  const [emblem, setEmblem] = useState(guild.emblem);
  const [name, setName] = useState(guild.name);
  const [category, setCategory] = useState(guild.category as Category);
  const [description, setDescription] = useState(guild.description);
  const [rules, setRules] = useState(guild.rules);
  const [questions, setQuestions] = useState<string[]>(guild.introQuestions);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBanner({ url: guild.banner, focalX: guild.bannerFocalX, focalY: guild.bannerFocalY }); setEmblem(guild.emblem); }, [guild.id, guild.banner, guild.emblem, guild.bannerFocalX, guild.bannerFocalY]);

  const save = async () => {
    if (name.trim().length < 3) { toast.error('The name needs at least 3 characters.'); return; }
    setBusy(true);
    try {
      await updateGuildSettings({ data: {
        guildId: guild.id, name: name.trim(), category, description: description.trim(), rules: rules.trim(),
        introQuestions: questions.map(q => q.trim()).filter(q => q.length >= 3),
        ...(banner.url !== guild.banner ? (banner.url ? { banner: banner.url } : { removeBanner: true }) : {}),
        ...(banner.focalX !== guild.bannerFocalX || banner.focalY !== guild.bannerFocalY ? { bannerFocalX: banner.focalX, bannerFocalY: banner.focalY } : {}),
        ...(emblem !== guild.emblem ? (emblem ? { emblem } : { removeEmblem: true }) : {}),
      } });
      toast.success('Inkwell updated.');
      onSaved();
    } catch (e) {
      toast.error(errorText(e, 'Changes were not saved. Your previous banner and details are unchanged.'));
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <section className={cn('space-y-3 p-4 sm:p-5', iw.panel)}>
        <h3 className="font-serif text-lg font-semibold text-white">Banner</h3>
        <BannerEditor value={banner} onChange={setBanner} original={originalBanner} name={name} category={category} emblem={emblem} />
      </section>
      <section className={cn('space-y-3 p-4 sm:p-5', iw.panel)}>
        <h3 className="font-serif text-lg font-semibold text-white">Emblem</h3>
        <EmblemPicker value={emblem} onChange={setEmblem} name={name} />
      </section>
      <section className={cn('space-y-3 p-4 sm:p-5', iw.panel)}>
        <h3 className="font-serif text-lg font-semibold text-white">Details</h3>
        <label className="block"><span className={iw.label}>Name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={80} className={cn(iw.input, 'mt-1.5')} /></label>
        <label className="block"><span className={iw.label}>Category</span><select value={category} onChange={e => setCategory(e.target.value as Category)} className={cn(iw.input, 'mt-1.5')}>{GUILD_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="block"><span className={iw.label}>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={2000} className={cn(iw.input, 'mt-1.5')} /></label>
        <label className="block"><span className={iw.label}>Rules</span><textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} maxLength={4000} className={cn(iw.input, 'mt-1.5')} /></label>
        <div>
          <span className={iw.label}>Introduction questions</span>
          <div className="mt-1.5 space-y-2">
            {questions.map((q, i) => <div key={i} className="flex gap-2"><input value={q} onChange={e => setQuestions(qs => qs.map((x, j) => (j === i ? e.target.value : x)))} maxLength={200} className={iw.input} /><button aria-label="Remove question" onClick={() => setQuestions(qs => qs.filter((_, j) => j !== i))} className={cn(iw.btn, iw.ghost, 'px-3')}><X size={14} /></button></div>)}
            {questions.length < 5 && <button onClick={() => setQuestions(qs => [...qs, ''])} className={cn(iw.btn, iw.ghost, 'py-2')}><Plus size={14} /> Add question</button>}
          </div>
        </div>
      </section>
      <div className="sticky bottom-3 flex justify-end"><button onClick={() => void save()} disabled={busy} className={cn(iw.btn, iw.primary)}>{busy && <Loader2 size={14} className="animate-spin" />} Save changes</button></div>
    </div>
  );
}

type Report = { id: string; reference: string; category: string; description: string; status: string; targetType: string; targetId: string };

export function ReportsTab({ guildId, reports, onChanged }: { guildId: string; reports: Report[]; onChanged: () => void }) {
  const [busy, setBusy] = useState('');
  const act = async (r: Report, action: 'Resolve' | 'Dismiss', hideTarget = false) => {
    setBusy(r.id);
    try { await adminResolveGuildReport({ data: { guildId, reportId: r.id, action, hideTarget, decision: hideTarget ? 'Content hidden by Inkwell moderators.' : action === 'Dismiss' ? 'No violation found.' : 'Resolved by Inkwell moderators.' } }); toast.success('Report updated.'); onChanged(); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(''); }
  };
  if (!reports.length) return <div className={cn('p-8 text-center text-sm', iw.panelSoft, iw.muted)}>No open reports. All quiet in this Inkwell.</div>;
  return (
    <div className="space-y-3">
      {reports.map(r => (
        <div key={r.id} className={cn('p-4', iw.panel)}>
          <div className="flex flex-wrap items-center gap-2 text-xs"><span className="font-mono text-[#c6bdf0]">{r.reference}</span><span className={cn(iw.chip, 'border-amber-400/40 text-amber-200')}>{r.category}</span><span className={iw.faint}>{r.targetType} · {r.status}</span></div>
          <p className="mt-2 whitespace-pre-wrap text-sm text-[#d6cff5]">{r.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.targetType !== 'Guild' && <button disabled={busy === r.id} onClick={() => void act(r, 'Resolve', true)} className={cn(iw.btn, iw.danger, 'py-2')}>Hide content & resolve</button>}
            <button disabled={busy === r.id} onClick={() => void act(r, 'Resolve')} className={cn(iw.btn, iw.ghost, 'py-2')}>Resolve</button>
            <button disabled={busy === r.id} onClick={() => void act(r, 'Dismiss')} className={cn(iw.btn, iw.ghost, 'py-2')}>Dismiss</button>
          </div>
        </div>
      ))}
    </div>
  );
}
