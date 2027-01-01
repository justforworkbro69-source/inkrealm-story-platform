import { MessageSquareText, Users } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { BannerImage, Emblem, OfficialBadge, iw } from './ui';

export type InkwellCardData = {
  id: string; name: string; category: string; description: string; banner: string; bannerFocalX: number; bannerFocalY: number;
  emblem: string; official: boolean; memberCount: number; postCount: number; status: string; joinedRole?: string | null;
};

/** Discovery card — banner, emblem and details all come from this community's own record. */
export function InkwellCard({ inkwell, onOpen, size = 'md' }: { inkwell: InkwellCardData; onOpen: (id: string) => void; size?: 'md' | 'lg' }) {
  return (
    <button
      onClick={() => onOpen(inkwell.id)}
      className={cn('group flex min-w-0 flex-col overflow-hidden text-left transition hover:-translate-y-0.5 hover:border-[#4a3c86] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8b6cf0]', iw.panel)}
    >
      <BannerImage src={inkwell.banner} focalX={inkwell.bannerFocalX} focalY={inkwell.bannerFocalY} category={inkwell.category} name={inkwell.name} className={size === 'lg' ? 'aspect-[16/8]' : 'aspect-[16/7]'} />
      <div className="relative flex flex-1 flex-col px-4 pb-4">
        <Emblem src={inkwell.emblem} name={inkwell.name} className="-mt-7 h-14 w-14" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9d8fe0]">{inkwell.category}</span>
          {inkwell.official && <OfficialBadge />}
          {inkwell.joinedRole && <span className={cn(iw.chip, 'border-[#7b5cf0]/40 bg-[#7b5cf0]/15 text-[#d4c8ff]')}>{inkwell.joinedRole === 'Member' ? 'Joined' : inkwell.joinedRole}</span>}
          {inkwell.status !== 'Active' && <span className={cn(iw.chip, 'border-amber-400/40 text-amber-200')}>{inkwell.status}</span>}
        </div>
        <h3 className="mt-1 truncate font-serif text-lg font-semibold text-[#f3efff] group-hover:text-white">{inkwell.name}</h3>
        <p className={cn('mt-1 line-clamp-2 text-sm leading-relaxed', iw.muted)}>{inkwell.description}</p>
        <div className={cn('mt-auto flex items-center gap-4 pt-3 text-xs', iw.faint)}>
          <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {inkwell.memberCount.toLocaleString()} members</span>
          <span className="inline-flex items-center gap-1"><MessageSquareText size={13} aria-hidden /> {inkwell.postCount.toLocaleString()} posts</span>
        </div>
      </div>
    </button>
  );
}
