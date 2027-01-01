import { useState } from 'react';
import { useDebounce } from 'use-debounce';
import { Compass, Flame, Plus, Search, Sparkles, Star, Clock, BookMarked } from 'lucide-react';
import { loginWithRedirect } from 'zitejs/auth';
import { cn } from '@project/components/lib/utils';
import { GUILD_CATEGORIES } from '@project/components/platform/guilds';
import { listInkwells } from '../../lib/guild.functions';
import { InkwellCard, type InkwellCardData } from './InkwellCard';
import { SkeletonBlock, iw, useLoad } from './ui';

type Sort = 'popular' | 'recent' | 'newest' | 'name';

export function InkwellsDiscovery({ onOpen, onCreate }: { onOpen: (id: string) => void; onCreate: () => void }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | (typeof GUILD_CATEGORIES)[number]>('All');
  const [sort, setSort] = useState<Sort>('popular');
  const [debounced] = useDebounce(search, 300);
  const { data, error, loading, reload } = useLoad(() => listInkwells({ data: { search: debounced, category, sort } }), [debounced, category, sort]);
  const filtering = Boolean(debounced.trim()) || category !== 'All';

  return (
    <div className="space-y-8 text-[#ece7ff]">
      <Hero signedIn={data?.signedIn ?? false} total={data?.total ?? 0} onCreate={onCreate} />

      <div className={cn('space-y-3 p-3 sm:p-4', iw.panel)}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#776e9c]" aria-hidden />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search Inkwells by name or topic" aria-label="Search Inkwells" className={cn(iw.input, 'pl-9')} />
          </label>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="Sort Inkwells" className={cn(iw.input, 'sm:w-48')}>
            <option value="popular">Most members</option>
            <option value="recent">Recently active</option>
            <option value="newest">Newest</option>
            <option value="name">A–Z</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['All', ...GUILD_CATEGORIES] as const).map(c => {
            const count = c === 'All' ? data?.total : data?.categoryCounts.find(x => x.category === c)?.count;
            return (
              <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c}
                className={cn(iw.chip, 'px-3 py-1.5 transition', category === c ? 'border-[#8b6cf0] bg-[#7b5cf0]/25 text-white' : 'border-[#2c2352] text-[#b9b0dc] hover:border-[#4a3c86]')}>
                {c}{count !== undefined && <span className="opacity-60">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">{error} <button onClick={() => void reload()} className="ml-2 underline">Try again</button></div>}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} className="h-72" />)}</div>
      ) : data && filtering ? (
        <Section icon={Search} title={`${data.results.length} result${data.results.length === 1 ? '' : 's'}`} subtitle={category !== 'All' ? category : undefined}>
          {data.results.length ? <Grid list={data.results} onOpen={onOpen} /> : <Empty text="No Inkwells match yet. Try another word or category — or found one yourself." />}
        </Section>
      ) : data ? (
        <>
          {data.sections.joined.length > 0 && <Section icon={BookMarked} title="Your Inkwells"><Grid list={data.sections.joined} onOpen={onOpen} /></Section>}
          {data.sections.featured.length > 0 && <Section icon={Star} title="Featured" subtitle="Hand-picked circles worth dipping into"><Grid list={data.sections.featured} onOpen={onOpen} large /></Section>}
          {data.sections.recommended.length > 0 && data.signedIn && <Section icon={Sparkles} title="Recommended for you" subtitle="Based on the Inkwells and genres you follow"><Grid list={data.sections.recommended} onOpen={onOpen} /></Section>}
          <Section icon={Compass} title="Official Inkwells" subtitle="Run by the INKREALM team"><Grid list={data.sections.official} onOpen={onOpen} /></Section>
          <Section icon={Flame} title="Popular"><Grid list={data.sections.popular} onOpen={onOpen} /></Section>
          <Section icon={Clock} title="Recently active"><Grid list={data.sections.recent} onOpen={onOpen} /></Section>
        </>
      ) : null}
    </div>
  );
}

function Hero({ signedIn, total, onCreate }: { signedIn: boolean; total: number; onCreate: () => void }) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-[#2a2150] bg-[radial-gradient(120%_120%_at_90%_0%,#3b2a86_0%,transparent_55%),linear-gradient(135deg,#1a1240,#0c0919)] p-6 sm:p-10">
      <p className={iw.label}>INKREALM Community</p>
      <h1 className="mt-2 max-w-2xl font-serif text-3xl font-semibold leading-tight text-white sm:text-4xl">Inkwells — where readers and writers gather around the stories they love.</h1>
      <p className={cn('mt-3 max-w-xl text-sm leading-relaxed sm:text-base', iw.muted)}>Join genre circles, trade theories, meet authors and take part in reading events. {total > 0 && <span className={iw.gold}>{total} Inkwells open.</span>}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <button onClick={() => (signedIn ? onCreate() : loginWithRedirect())} className={cn(iw.btn, iw.primary)}><Plus size={16} aria-hidden /> Found an Inkwell</button>
        {!signedIn && <button onClick={() => loginWithRedirect()} className={cn(iw.btn, iw.ghost)}>Sign in to join</button>}
      </div>
    </section>
  );
}

function Section({ icon: Icon, title, subtitle, children }: { icon: typeof Star; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-end gap-2">
        <Icon size={18} className="mb-1 text-[#e2c27a]" aria-hidden />
        <div className="min-w-0"><h2 className="font-serif text-xl font-semibold text-white">{title}</h2>{subtitle && <p className={cn('text-sm', iw.faint)}>{subtitle}</p>}</div>
      </div>
      {children}
    </section>
  );
}

function Grid({ list, onOpen, large }: { list: InkwellCardData[]; onOpen: (id: string) => void; large?: boolean }) {
  return <div className={cn('grid gap-4 sm:grid-cols-2', large ? 'lg:grid-cols-3' : 'lg:grid-cols-3 xl:grid-cols-4')}>{list.map(g => <InkwellCard key={g.id} inkwell={g} onOpen={onOpen} size={large ? 'lg' : 'md'} />)}</div>;
}

function Empty({ text }: { text: string }) {
  return <div className={cn('p-8 text-center text-sm', iw.panelSoft, iw.muted)}>{text}</div>;
}
