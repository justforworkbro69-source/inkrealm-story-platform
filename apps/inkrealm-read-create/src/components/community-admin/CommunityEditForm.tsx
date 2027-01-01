import { useState } from 'react';
import { GUILD_CATEGORIES, type GuildCategory } from '@project/components/platform/guilds';
import { Btn, card, input } from './shared';

type Guild = { name: string; category: string; description: string; rules: string; official: boolean };
type Patch = { name?: string; category?: GuildCategory; description?: string; rules?: string; official?: boolean };

export default function CommunityEditForm({ guild, canSetOfficial, busy, onSave }: { guild: Guild; canSetOfficial: boolean; busy: boolean; onSave: (patch: Patch, message: string) => void }) {
  const [draft, setDraft] = useState(guild);
  const [error, setError] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.name.trim().length < 3) return setError('Name must be at least 3 characters.');
    if (draft.description.trim().length < 10) return setError('Description must be at least 10 characters.');
    setError('');
    const patch: Patch = {};
    if (draft.name !== guild.name) patch.name = draft.name.trim();
    if (draft.category !== guild.category) patch.category = draft.category as GuildCategory;
    if (draft.description !== guild.description) patch.description = draft.description.trim();
    if (draft.rules !== guild.rules) patch.rules = draft.rules.trim();
    if (canSetOfficial && draft.official !== guild.official) patch.official = draft.official;
    if (!Object.keys(patch).length) return setError('Nothing has changed yet.');
    onSave(patch, 'Community details saved.');
  };
  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <h3 className="text-sm font-black">Community information</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs text-[#a9a2c2]">Name<input value={draft.name} maxLength={80} onChange={e => setDraft({ ...draft, name: e.target.value })} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#a9a2c2]">Category
          <select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })} className={`${input} mt-1 w-full`}>{GUILD_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <label className="block text-xs text-[#a9a2c2]">Description<textarea value={draft.description} maxLength={2000} rows={3} onChange={e => setDraft({ ...draft, description: e.target.value })} className={`${input} mt-1 w-full`} /></label>
      <label className="block text-xs text-[#a9a2c2]">Rules<textarea value={draft.rules} maxLength={4000} rows={3} onChange={e => setDraft({ ...draft, rules: e.target.value })} className={`${input} mt-1 w-full`} /></label>
      {canSetOfficial && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.official} onChange={e => setDraft({ ...draft, official: e.target.checked })} /> Official INKREALM community</label>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      <Btn type="submit" tone="primary" disabled={busy}>Save details</Btn>
    </form>
  );
}
