import { useEffect, useState } from 'react';
import { createFileRoute, useRouteContext } from '@tanstack/react-router';
import { loginWithRedirect } from 'zitejs/auth';
import { claimPlatformCoOwner, claimPlatformOwner, getLeadershipEligibility, getMyPlatformRole, listActiveAccountRestriction } from '../lib/stories.functions';
import AccountRestrictionScreen from '../components/AccountRestrictionScreen';
import AdminControlCenter, { ADMIN_NAVIGATION, type AdminPage } from '../components/AdminControlCenter';
import { AdminPanel, AuthorFeatureControls, BrandingPanel } from './index';

export const Route = createFileRoute('/admin')({ssr:'data-only',component: InkRealmAdminRoute });

/** Legacy sidebar labels still reachable through links and role portals. */
const EXTRA_SECTIONS: { label: AdminPage; group?: string; ownerOnly?: boolean }[] = [
  { label: 'Policy management' },
  { label: 'Support inbox' },
];

const STAFF_ROLES = ['Owner', 'Co-owner', 'Secondary Admin', 'Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'];

function InkRealmAdminRoute() {
  const user = useRouteContext({ from: '__root__' }).user;
  const [roles, setRoles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState<AdminPage>('Overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [restriction, setRestriction] = useState<Awaited<ReturnType<typeof listActiveAccountRestriction>> | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      let current = await getMyPlatformRole();
      const eligible = await getLeadershipEligibility().catch(() => ({ owner: false, coOwner: false }));
      if (eligible.owner && !current.includes('Owner')) { await claimPlatformOwner(); current = await getMyPlatformRole(); }
      else if (eligible.coOwner && !current.includes('Co-owner')) { await claimPlatformCoOwner(); current = await getMyPlatformRole(); }
      if (!current.some(r => STAFF_ROLES.includes(r))) { window.location.replace('/staff-access'); return; }
      setRoles(current);
    })().catch(e => setError(e instanceof Error ? e.message : 'Could not verify staff access'));
    listActiveAccountRestriction().then(setRestriction).catch(() => setRestriction({ restricted: false }));
  }, [user?.id]);

  if (user && restriction?.restricted) return <AccountRestrictionScreen restriction={restriction} onUpdate={() => { listActiveAccountRestriction().then(setRestriction).catch(() => {}); }} />;
  if (!user) {
    return <main className="min-h-screen bg-[#07060c] p-6 text-white"><h1 className="text-3xl font-black">INKREALM Staff and Management</h1><p className="mt-3 text-slate-300">Sign in to access the protected administration portal.</p><button onClick={() => loginWithRedirect()} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 font-bold">Sign in securely</button></main>;
  }

  const authorized = roles.some(r => ['Owner', 'Co-owner'].includes(r));

  return (
    <main className="inkrealm-admin inkrealm-ds min-h-screen w-full bg-[#07060c] text-[#ece9f4]">
      {!authorized ? (
        <section className="mx-auto max-w-3xl p-6 md:p-12">
          <div className="rounded-2xl border border-[#2a2240] bg-[#0f0b18] p-6">
            <h2 className="text-xl font-black">Restricted administration</h2>
            <p className="mt-2 text-sm leading-6 text-[#b4aec8]">The Owner Control Center is reserved for the Platform Owner and Co-owner. Each delegated staff role has its own separate dashboard.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {roles.includes('Secondary Admin') || roles.includes('Admin') ? <a href="/administrator" className="rounded-xl bg-[#5b2fc0] px-4 py-3 text-sm font-bold text-white">Open Secondary Admin Dashboard</a> : null}
              {roles.includes('Chief Editor') || roles.includes('Editor') ? <a href="/chief-editor" className="rounded-xl bg-[#5b2fc0] px-4 py-3 text-sm font-bold text-white">Open Chief Editor Dashboard</a> : null}
              {roles.includes('Supermoderator') || roles.includes('Moderator') ? <a href="/supermoderator" className="rounded-xl bg-[#5b2fc0] px-4 py-3 text-sm font-bold text-white">Open Supermoderator Dashboard</a> : null}
              {roles.includes('Editor') ? <a href="/editor" className="rounded-xl bg-[#5b2fc0] px-4 py-3 text-sm font-bold text-white">Open Editor Workspace</a> : null}
              {roles.includes('Moderator') ? <a href="/moderator" className="rounded-xl bg-[#5b2fc0] px-4 py-3 text-sm font-bold text-white">Open Moderator Workspace</a> : null}
              <a href="/" className="rounded-xl border border-[#2a2240] px-4 py-3 text-sm font-bold">Return to INKREALM</a>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
          </div>
        </section>
      ) : (
        <div className="flex min-h-screen w-full flex-col md:flex-row">
          {mobileNavOpen && <button type="button" className="admin-nav-scrim" aria-label="Close administration navigation" onClick={() => setMobileNavOpen(false)} />}
          <button type="button" className="admin-mobile-menu md:hidden" onClick={() => setMobileNavOpen(true)} aria-label="Open administration navigation">☰</button>
          <aside className={`z-20 flex w-full shrink-0 flex-col border-b border-[#1b1529] bg-[#171717] text-[#ece9f4] md:sticky md:top-0 md:h-screen ${sidebarCollapsed ? 'md:w-16' : 'md:w-[250px]'} md:border-b-0 md:border-r md:border-[#2a2438] ${mobileNavOpen ? 'mobile-admin-nav-open' : ''}`}>
            <button type="button" onClick={() => setSidebarCollapsed(v => !v)} aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} className="flex h-12 w-full items-center justify-center border-b border-[#2a2438] text-xl text-[#f3d58a]">☰</button>
            <div className={`border-b border-[#2a2438] px-5 py-5 ${sidebarCollapsed ? 'hidden' : ''}`}>
              <a href="/" className="text-lg font-black tracking-[.16em] text-[#f3d58a]">♛ INKREALM</a>
              <p className="mt-1 text-xs text-[#a3a3a3]">Owner Control Center</p>
              <p className="mt-3 text-[13px] text-[#8f8f8f]">{roles.join(' · ') || 'Checking access…'}</p>
            </div>
            <nav aria-label="Owner Control Center navigation" className={`flex min-h-0 flex-1 gap-1 overflow-x-auto px-3 py-3 md:flex-col md:overflow-y-auto ${sidebarCollapsed ? 'md:px-1' : ''}`}>
              {[
                ...ADMIN_NAVIGATION.filter(item => !item.ownerOnly || roles.includes('Owner')),
                ...EXTRA_SECTIONS,
              ].map(item => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => { if (window.matchMedia('(max-width: 767px)').matches) setMobileNavOpen(false); setActiveSection(item.label as AdminPage); }}
                  aria-current={activeSection === item.label ? 'page' : undefined}
                  title={item.label}
                  className={`w-full shrink-0 rounded-md ${sidebarCollapsed ? 'px-1 text-center' : 'px-3 text-left'} py-2.5 text-[13px] font-semibold transition-colors md:text-sm ${activeSection === item.label ? 'bg-[#2a2438] text-white shadow-inner' : 'text-[#c3c3c3] hover:bg-[#201b2e] hover:text-white'}`}
                >
                  {!sidebarCollapsed && item.group && <span className="mb-1 block text-[12px] font-black tracking-[.18em] text-[#777]">{item.group}</span>}
                  {sidebarCollapsed ? item.label.slice(0, 1) : item.label}
                </button>
              ))}
            </nav>
            <div className="hidden border-t border-[#2a2438] p-3 md:block">
              <a href="/" className="block rounded-md px-3 py-2 text-sm font-semibold text-[#b8b8b8] hover:bg-[#201b2e] hover:text-white">← Return to INKREALM</a>
              {roles.includes('Owner') ? <button type="button" onClick={() => setActiveSection('Ownership transfer')} className={`mt-1 block w-full rounded-md px-3 py-2 text-left text-sm text-[#b8b8b8] hover:bg-[#201b2e] ${activeSection === 'Ownership transfer' ? 'bg-[#201b2e] text-white' : ''}`}>Ownership transfer</button> : null}
            </div>
          </aside>
          <div className="min-w-0 flex-1 p-3 md:p-5 lg:p-7">
            <section className="min-h-[calc(100vh-2rem)] w-full overflow-hidden rounded-xl border border-[#1b1529] bg-[#111318] shadow-[0_12px_40px_rgba(0,0,0,.28)]">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1b1529] px-5 py-5 md:px-7">
                <div>
                  <p className="text-[12px] font-black uppercase tracking-[.2em] text-[#a9a2c2]">INKREALM · CONTROL CENTER</p>
                  <h1 className="mt-1 text-2xl font-black text-white md:text-3xl">{activeSection}</h1>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-[#2a2240] px-3 py-2 text-xs font-bold text-[#c6c1d8]">{roles.join(' · ')}</span>
                  <a href="/" className="rounded-md bg-[#5b2fc0] px-3 py-2 text-xs font-bold text-white">View platform ↗</a>
                </div>
              </header>
              <div className="min-w-0 p-4 md:p-6">
                <AdminControlCenter
                  user={user}
                  roles={roles}
                  initialPage={activeSection}
                  onNavigate={page => setActiveSection(page)}
                  renderAdminPanel={(tab) => <AdminPanel user={user} initialTab={tab} />}
                  renderAuthorFeatureControls={(panelUser) => <AuthorFeatureControls user={panelUser} />}
                  renderBrandingPanel={(panelUser) => <BrandingPanel user={panelUser} />}
                />
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
