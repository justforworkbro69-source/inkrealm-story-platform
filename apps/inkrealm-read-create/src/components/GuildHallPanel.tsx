import { useEffect, useState } from 'react';
import { InkwellsDiscovery } from './inkwells/InkwellsDiscovery';
import { InkwellPage } from './inkwells/InkwellPage';
import { CreateInkwellDialog } from './inkwells/CreateInkwellDialog';

/**
 * Inkwells — the reader-facing interface of the INKREALM community system.
 * Staff manage the same records from Guild Hall Community (GuildSupervisionPanel).
 */
export default function GuildHallPanel({ user, onOpenProfile }: { user: any; onOpenProfile?: (userId: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('inkwell')));
  const [creating, setCreating] = useState(false);

  // Keep ?inkwell=<id> in the address bar so community pages can be shared and notification links land here.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (openId) url.searchParams.set('inkwell', openId); else url.searchParams.delete('inkwell');
    window.history.replaceState(window.history.state, '', url.toString());
    window.scrollTo({ top: 0 });
  }, [openId]);

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 rounded-3xl bg-[#0a0716] p-3 sm:p-5 lg:p-6">
      {openId
        ? <InkwellPage guildId={openId} viewerId={String(user?.id ?? '')} onBack={() => setOpenId(null)} onOpenProfile={onOpenProfile} />
        : <InkwellsDiscovery onOpen={setOpenId} onCreate={() => setCreating(true)} />}
      <CreateInkwellDialog open={creating} onOpenChange={setCreating} onCreated={setOpenId} />
    </div>
  );
}
