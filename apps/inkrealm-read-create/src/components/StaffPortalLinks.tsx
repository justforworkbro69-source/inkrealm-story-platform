import { useEffect, useState } from 'react';
import { getMyPlatformRole } from '../lib/stories.functions';

type PortalCard = { href: string; title: string; blurb: string; cta: string; show: (roles: string[]) => boolean };

const PORTALS: PortalCard[] = [
  {
    href: '/admin',
    title: 'Shared Owner Control Center',
    blurb: 'Full platform authority, staff hierarchy, security and administration. Ownership transfer is Owner-only.',
    cta: 'Open Shared Dashboard →',
    show: roles => roles.some(r => ['Owner', 'Co-owner'].includes(r)),
  },
  {
    href: '/administrator',
    title: 'Secondary Admin Dashboard',
    blurb: 'Platform operations, user management, moderation oversight, announcements and guild supervision.',
    cta: 'Open Secondary Admin Dashboard →',
    show: roles => roles.includes('Secondary Admin') || roles.includes('Admin'),
  },
  {
    href: '/chief-editor',
    title: 'Chief Editor Dashboard',
    blurb: 'Editorial queue, editor assignment, turnaround monitoring, approvals and revision guidance.',
    cta: 'Open Chief Editor Dashboard →',
    show: roles => roles.includes('Chief Editor'),
  },
  {
    href: '/editor',
    title: 'Editor Workspace',
    blurb: 'Assigned reviews, structured feedback, revision requests and approval recommendations.',
    cta: 'Open Editor Workspace →',
    show: roles => roles.includes('Editor'),
  },
  {
    href: '/supermoderator',
    title: 'Supermoderator Dashboard',
    blurb: 'Moderation queue, guild oversight, report assignment and escalation management.',
    cta: 'Open Supermoderator Dashboard →',
    show: roles => roles.includes('Supermoderator'),
  },
  {
    href: '/moderator',
    title: 'Moderator Workspace',
    blurb: 'Community investigations, reports, warnings and short restrictions.',
    cta: 'Open Moderator Workspace →',
    show: roles => roles.includes('Moderator'),
  },
];

const STAFF_ROLES = ['Owner', 'Co-owner', 'Secondary Admin', 'Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'];

export default function StaffPortalLinks({ user }: { user: any }) {
  const [roles, setRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!user) { setLoading(false); return; }
    getMyPlatformRole().then(setRoles).catch(() => setRoles([])).finally(() => setLoading(false));
  }, [user?.id]);
  if (!user) return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">Staff access</h1><p className="mt-2">Sign in with your appointed staff account to open your secure workspace.</p></section>;

  const cards = PORTALS.filter(card => card.show(roles));
  return (
    <section className="min-h-[60vh] rounded-none border border-[#34275d] bg-[#111027] p-5 text-[#eee8ff] md:p-8">
      <p className="text-xs font-black uppercase tracking-widest text-[#d8bf76]">INKREALM · Staff Access</p>
      <h1 className="mt-2 text-3xl font-black">Your staff workspace</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#aaa3bd]">Each staff role has a separate secure URL and a different set of permissions. Choose the portal assigned to your account — delegated permissions are resolved live from your staff appointment.</p>
      {loading ? <p className="mt-6">Checking your staff role…</p> : (
        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {cards.map(card => (
            <a key={card.href} href={card.href} className={`rounded-xl border p-5 ${card.href === '/admin' ? 'border-[#d8bf76] bg-[#1c1735]' : 'border-[#51446e] bg-[#19172e]'}`}>
              <b className="text-lg">{card.title}</b>
              <p className="mt-2 text-sm text-[#aaa3bd]">{card.blurb}</p>
              <span className={`mt-3 inline-block text-sm font-bold ${card.href === '/admin' ? 'text-[#e9cd7d]' : 'text-[#b9a9e6]'}`}>{card.cta}</span>
            </a>
          ))}
          {!roles.some(role => STAFF_ROLES.includes(role)) && <p className="rounded-xl border border-[#51446e] p-5 text-sm">No staff role is assigned to this account. Contact the Platform Owner if you believe this is incorrect.</p>}
        </div>
      )}
      <a href="/" className="mt-7 inline-block rounded-xl bg-[#315da8] px-5 py-3 text-sm font-bold text-white">Return to INKREALM</a>
    </section>
  );
}
