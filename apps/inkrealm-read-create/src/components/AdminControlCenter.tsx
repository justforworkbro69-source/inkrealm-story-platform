import { useEffect, useMemo, useState } from 'react';
import OwnerOperationsPanel from './OwnerOperationsPanel';
import SupportQueuePanel from './SupportQueuePanel';
import PolicyManagementPanel from './PolicyManagementPanel';
import OwnerTransferPanel from './OwnerTransferPanel';
import AdminStoryCataloguePanel from './AdminStoryCataloguePanel';
import ApprovedStoriesPanel from './ApprovedStoriesPanel';
import OwnerAnalyticsDashboard from './OwnerAnalyticsDashboard';
import AdminAnalyticsSuite from './AdminAnalyticsSuite';
import CommunityAdminCenter from './community-admin/CommunityAdminCenter';
import GenreManagementPanel from './GenreManagementPanel';
import StaffManagementPanel from './StaffManagementPanel';
import UserManagementTable from './UserManagementTable';
import AnnouncementManager from './AnnouncementManager';
import { getOwnerDashboardOverview, getMyPlatformRole, listOwnerStoryPerformance, listOwnerStaffDirectory, listOwnerAuditLog } from '../lib/stories.functions';
import { getPlatformConfiguration, savePlatformSetting, getMyStaffContext } from '../lib/staff.functions';
import { StatCard, LineTrendChart, DonutChart } from '@project/components/charts/ChartKit';

export type AdminPage = 'Overview' | 'Content Management' | 'User Management' | 'Guilds & Community' | 'Announcements & Communication' | 'Analytics & Reports' | 'Platform Configuration' | 'Security & Supervision' | 'Staff Management' | 'Ownership transfer' | 'Moderation queue' | 'Story placement' | 'Policy management' | 'Support inbox' | 'Branding & visual identity' | 'Author feature controls';

type Props = {
  user: any;
  roles: string[];
  initialPage?: AdminPage;
  onNavigate?: (page: AdminPage) => void;
  /** Optional injected panels (used by the route to avoid circular imports). */
  renderAdminPanel?: (initialTab?: 'Overview' | 'Users & roles' | 'Moderation' | 'Audit log' | 'Approved stories') => React.ReactNode;
  renderAuthorFeatureControls?: (user: any) => React.ReactNode;
  renderBrandingPanel?: (user: any) => React.ReactNode;
};

const NAV: { label: string; page: AdminPage; group: string; ownerOnly?: boolean; note: string }[] = [
  { label: 'Overview', page: 'Overview', group: 'CONTROL CENTER', note: 'Platform stats, recent admin activity, system health' },
  { label: 'Content Management', page: 'Content Management', group: 'CONTROL CENTER', note: 'Moderation queue, approved stories, story placement, performance' },
  { label: 'User Management', page: 'User Management', group: 'CONTROL CENTER', note: 'Users, readers, writers, staff, roles, restrictions, activity' },
  { label: 'Guilds & Community', page: 'Guilds & Community', group: 'COMMUNITY', note: 'Community dashboard, directory, leaders, moderators, reports, audit log, InkDrops' },
  { label: 'Announcements & Communication', page: 'Announcements & Communication', group: 'COMMUNITY', note: 'Scheduling, targeting, priority, support inbox' },
  { label: 'Analytics & Reports', page: 'Analytics & Reports', group: 'INSIGHT', note: 'Platform, reader, writer, story, genre, guild analytics' },
  { label: 'Platform Configuration', page: 'Platform Configuration', group: 'INSIGHT', note: 'General, reading, genres, homepage, appearance, notifications' },
  { label: 'Security & Supervision', page: 'Security & Supervision', group: 'SECURITY', note: 'Staff management, audit logs, invitations, policies, enforcement' },
  { label: 'Staff Management', page: 'Staff Management', group: 'SECURITY', ownerOnly: true, note: 'Staff directory, appointments, roles, permission matrix, suspend/reinstate, audits' },
  { label: 'Ownership transfer', page: 'Ownership transfer', group: 'SECURITY', ownerOnly: true, note: 'Owner-only ownership transfer' },
];

const LEGACY_LABELS: Record<string, AdminPage> = {
  'Moderation queue': 'Moderation queue',
  'Approved stories': 'Content Management',
  'Story placement': 'Story placement',
  'Story performance': 'Content Management',
  'Users & hierarchy': 'User Management',
  Announcements: 'Announcements & Communication',
  'Guilds and Supervision': 'Guilds & Community',
  'Genre catalogue': 'Platform Configuration',
  Enforcement: 'Security & Supervision',
  Appeals: 'Security & Supervision',
  'Enforcement history': 'Security & Supervision',
  'Audit log': 'Security & Supervision',
  'Author feature controls': 'Platform Configuration',
  'Branding & visual identity': 'Platform Configuration',
  'Support inbox': 'Support inbox',
  'Policy management': 'Policy management',
  'Staff authority': 'Security & Supervision',
  'Staff Management': 'Staff Management',
};

const CONFIG_TABS = ['General', 'Reading', 'Genre catalogue', 'Homepage', 'Recommendation sections', 'Appearance', 'Notifications'] as const;
const CONFIG_KEY_BY_TAB: Record<string, string> = {
  General: 'general', Reading: 'reading', 'Genre catalogue': 'genres', Homepage: 'homepage', 'Recommendation sections': 'recommendations', Appearance: 'appearance', Notifications: 'notifications',
};

export default function AdminControlCenter({ user, roles, initialPage, onNavigate, renderAdminPanel, renderAuthorFeatureControls, renderBrandingPanel }: Props) {
  const [activeSection, setActiveSection] = useState<AdminPage>(initialPage ?? 'Overview');
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getOwnerDashboardOverview>> | null>(null);
  const [statsError, setStatsError] = useState('');
  const [recentActivity, setRecentActivity] = useState<Awaited<ReturnType<typeof listOwnerAuditLog>>>([]);
  const [stories, setStories] = useState<Awaited<ReturnType<typeof listOwnerStoryPerformance>>>([]);
  const [directory, setDirectory] = useState<Awaited<ReturnType<typeof listOwnerStaffDirectory>>>([]);
  const [query, setQuery] = useState('');
  const [userTab, setUserTab] = useState<'All accounts' | 'Readers' | 'Writers' | 'Staff' | 'Restrictions & activity'>('All accounts');
  const [contentTab, setContentTab] = useState<'Moderation queue' | 'Approved stories' | 'Story placement' | 'Story performance'>('Moderation queue');
  const [configTab, setConfigTab] = useState<(typeof CONFIG_TABS)[number]>('General');
  const [configSettings, setConfigSettings] = useState<Awaited<ReturnType<typeof getPlatformConfiguration>> | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [configNote, setConfigNote] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [context, setContext] = useState<Awaited<ReturnType<typeof getMyStaffContext>> | null>(null);

  const go = (page: AdminPage) => {
    setActiveSection(page);
    if (onNavigate) onNavigate(page);
  };

  useEffect(() => {
    if (initialPage) setActiveSection(initialPage);
  }, [initialPage]);

  useEffect(() => {
    getOwnerDashboardOverview().then(setStats).catch(e => setStatsError(e instanceof Error ? e.message : 'Dashboard metrics unavailable'));
    listOwnerAuditLog().then(setRecentActivity).catch(() => setRecentActivity([]));
    listOwnerStoryPerformance().then(setStories).catch(() => setStories([]));
    listOwnerStaffDirectory().then(setDirectory).catch(() => setDirectory([]));
    getMyStaffContext().then(setContext).catch(() => setContext(null));
  }, []);

  useEffect(() => {
    if (activeSection !== 'Platform Configuration') return;
    getPlatformConfiguration().then(result => {
      setConfigSettings(result);
      if (result.synced) setConfigDraft(Object.fromEntries(result.settings.map(setting => [setting.key, setting.value])));
    }).catch(e => setConfigSettings({ synced: false, settings: [], message: e instanceof Error ? e.message : 'Configuration could not be loaded.' } as Awaited<ReturnType<typeof getPlatformConfiguration>>));
  }, [activeSection]);

  const searchResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term.length < 2) return { stories: [], users: [] };
    return {
      stories: stories.filter(story => story.title?.toLowerCase().includes(term) || story.author?.toLowerCase().includes(term) || story.storyId?.toLowerCase().includes(term)).slice(0, 8),
      users: directory.filter(account => account.name.toLowerCase().includes(term) || account.email.toLowerCase().includes(term) || account.id.toLowerCase().includes(term)).slice(0, 8),
    };
  }, [query, stories, directory]);

  const auditActivity = useMemo(() => recentActivity.slice(0, 8), [recentActivity]);
  const filteredDirectory = useMemo(() => {
    const term = query.trim().toLowerCase();
    const byTerm = (account: (typeof directory)[number]) => !term || account.name.toLowerCase().includes(term) || account.email.toLowerCase().includes(term) || account.id.toLowerCase().includes(term);
    return directory.filter(account => {
      const roleText = account.roles.join(' ');
      if (userTab === 'Readers') return byTerm(account) && account.roles.every(role => ['Reader', 'Author'].includes(role));
      if (userTab === 'Writers') return byTerm(account) && account.roles.includes('Author');
      if (userTab === 'Staff') return byTerm(account) && ['Owner', 'Co-owner', 'Admin', 'Secondary Admin', 'Chief Editor', 'Editor', 'Supermoderator', 'Moderator'].some(role => roleText.includes(role));
      if (userTab === 'Restrictions & activity') return byTerm(account) && !account.roles.every(role => ['Reader', 'Author'].includes(role));
      return byTerm(account);
    }).slice(0, 200);
  }, [directory, query, userTab]);

  const alerts = useMemo(() => {
    const rows: { label: string; detail: string; tone: 'warning' | 'danger' | 'info' }[] = [];
    if (!stats) return rows;
    if ((stats.pendingStories ?? 0) + (stats.pendingChapters ?? 0) > 0) rows.push({ label: 'Review queue needs attention', detail: `${(stats.pendingStories ?? 0) + (stats.pendingChapters ?? 0)} submissions wait for a decision`, tone: 'warning' });
    if ((stats.pendingAppeals ?? 0) > 0) rows.push({ label: 'Pending appeals', detail: `${stats.pendingAppeals} appeals await review`, tone: 'danger' });
    if ((stats.scheduledChapters ?? 0) > 0) rows.push({ label: 'Scheduled publishing active', detail: `${stats.scheduledChapters} chapters queued in the publishing automation`, tone: 'info' });
    return rows;
  }, [stats]);

  const saveSetting = async (key: string) => {
    const value = configDraft[key] ?? '';
    setConfigNote('');
    try {
      await savePlatformSetting({ data: { key, value, category: configTab === 'Genre catalogue' ? 'Genre Catalogue' : configTab === 'Recommendation sections' ? 'Recommendation Sections' : configTab as any, label: key } });
      setConfigNote(`Saved ${key}.`);
      const reloaded = await getPlatformConfiguration();
      setConfigSettings(reloaded);
    } catch (e) {
      setConfigNote(e instanceof Error ? e.message : 'Setting could not be saved.');
    }
  };



  return (
    <div className="inkrealm-ds flex flex-col gap-4">
      {/* Global search */}
      <div className="relative">
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          placeholder="Search stories, users, emails, Story IDs…"
          aria-label="Global search across stories and users"
          className="w-full rounded-xl border border-[#2a2240] bg-[#0f0b18] px-4 py-2.5 text-sm text-[#ece9f4] placeholder:text-[#6f7891]"
        />
        {searchOpen && query.trim().length >= 2 && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-xl border border-[#2a2240] bg-[#10131c] p-2 shadow-2xl">
            <div className="flex items-center justify-between px-2 py-1 text-[12px] font-black uppercase tracking-wider text-[#a9a2c2]"><span>Stories ({searchResults.stories.length})</span><button type="button" onClick={() => setSearchOpen(false)} className="underline">Close</button></div>
            {searchResults.stories.map(story => (
              <button key={story.id} type="button" onClick={() => { go('Content Management'); setContentTab('Story performance'); setSearchOpen(false); }} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-[#1c2130]">
                <span><b>{story.title}</b> <span className="text-[#a9a2c2]">· {story.author}</span></span>
                <span className="text-[12px] text-[#a9a2c2]">{story.storyId ? `ID ${story.storyId}` : 'No Story ID'} · {story.status}</span>
              </button>
            ))}
            <div className="mt-1 px-2 py-1 text-[12px] font-black uppercase tracking-wider text-[#a9a2c2]">Users ({searchResults.users.length})</div>
            {searchResults.users.map(account => (
              <button key={account.id} type="button" onClick={() => { go('User Management'); setUserTab('All accounts'); setSearchOpen(false); }} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-[#1c2130]">
                <span><b>{account.name}</b> <span className="text-[#a9a2c2]">· {account.email}</span></span>
                <span className="text-[12px] text-[#a9a2c2]">{account.roles.join(', ')}</span>
              </button>
            ))}
            {!searchResults.stories.length && !searchResults.users.length && <p className="px-2 py-3 text-xs text-[#a9a2c2]">No stories or users match that search.</p>}
          </div>
        )}
      </div>

      {activeSection === 'Overview' && (
        <div className="space-y-5">
          {statsError && <p role="alert" className="rounded-xl border border-rose-700 bg-rose-950/40 p-3 text-sm text-rose-200">{statsError}</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Registered accounts', stats?.registeredAccounts, 'info' as const, 'Auth directory accounts'],
              ['Published stories', stats?.publishedStories, 'positive' as const, 'Approved and live'],
              ['Published chapters', stats?.publishedChapters, 'default' as const, 'Live chapters'],
              ['Review queue', (stats?.pendingStories ?? 0) + (stats?.pendingChapters ?? 0), 'warning' as const, 'Pending decisions'],
              ['Tracked opens', stats?.totalTrackedOpens, 'default' as const, 'Recorded chapter opens'],
            ].map(([label, value, tone, hint]) => (
              <StatCard key={String(label)} label={String(label)} value={stats ? Number(value ?? 0) : '—'} tone={tone as any} hint={String(hint)} />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black">Recent admin activity</h3>
                <button type="button" onClick={() => go('Security & Supervision')} className="text-xs font-bold text-[#9fb4e0] underline">Open full audit log</button>
              </div>
              <ul className="mt-3 space-y-1.5 text-xs">
                {auditActivity.map(entry => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#252a37] p-2">
                    <span><b>{entry.caseType}</b> · {entry.targetType} <span className="text-[#a9a2c2]">{entry.targetId?.toString().slice(0, 10)}…</span></span>
                    <span className="text-[12px] text-[#a9a2c2]">{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : ''}</span>
                  </li>
                ))}
                {!auditActivity.length && <li className="rounded-lg border border-dashed border-[#2a2240] p-4 text-center text-[#a9a2c2]">No admin activity recorded yet.</li>}
              </ul>
            </section>
            <div className="space-y-4">
              <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
                <h3 className="text-sm font-black">System health & alerts</h3>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {alerts.map(alert => (
                    <li key={alert.label} className={`rounded-lg border p-2 ${alert.tone === 'danger' ? 'border-rose-500/50 text-rose-200' : alert.tone === 'warning' ? 'border-amber-500/50 text-amber-200' : 'border-sky-500/50 text-sky-200'}`}>
                      <b>{alert.label}</b><span className="block text-[13px] opacity-80">{alert.detail}</span>
                    </li>
                  ))}
                  {!alerts.length && <li className="rounded-lg border border-emerald-500/40 p-2 text-emerald-200">All monitored queues are clear.</li>}
                </ul>
              </section>
              <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
                <h3 className="text-sm font-black">Your authority</h3>
                <p className="mt-2 text-[13px] leading-4 text-[#b4aec8]">Roles: {roles.join(' · ') || '—'}</p>
                {context && <p className="mt-1 text-[13px] text-[#b4aec8]">Permissions: {context.permissions.length} granted{context.isLeadership ? ' (leadership supervision)' : ''}</p>}
                <p className="mt-2 text-[13px] leading-4 text-[#b4aec8]">Owner and Co-owner share the operational Control Center. Ownership transfer remains Owner-only.</p>
              </section>
            </div>
          </div>
        </div>
      )}

      {activeSection === 'Content Management' && (
        <div className="space-y-4">
          <nav aria-label="Content management sections" className="flex flex-wrap gap-2 border-b border-[#1b1529] pb-2">
            {(['Moderation queue', 'Approved stories', 'Story placement', 'Story performance'] as const).map(tab => (
              <button key={tab} type="button" onClick={() => setContentTab(tab)} aria-current={contentTab === tab ? 'page' : undefined} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${contentTab === tab ? 'border-[#cfcbe0] bg-[#2a2440] text-white' : 'border-[#2a2240] text-[#bdb7d2]'}`}>{tab}</button>
            ))}
          </nav>
          {contentTab === 'Moderation queue' && renderAdminPanel && renderAdminPanel('Moderation')}
          {contentTab === 'Approved stories' && <ApprovedStoriesPanel />}
          {contentTab === 'Story placement' && <AdminStoryCataloguePanel />}
          {contentTab === 'Story performance' && <OwnerOperationsPanel key="story-performance" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Story performance" hideNavigation />}
        </div>
      )}

      {activeSection === 'User Management' && (
        <div className="space-y-4">
          <nav aria-label="User management sections" className="flex flex-wrap gap-2 border-b border-[#1b1529] pb-2">
            {(['All accounts', 'Readers', 'Writers', 'Staff', 'Restrictions & activity'] as const).map(tab => (
              <button key={tab} type="button" onClick={() => setUserTab(tab)} aria-current={userTab === tab ? 'page' : undefined} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${userTab === tab ? 'border-[#cfcbe0] bg-[#2a2440] text-white' : 'border-[#2a2240] text-[#bdb7d2]'}`}>{tab}</button>
            ))}
          </nav>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black">Accounts, roles & activity</h3>
              <span className="text-[13px] text-[#a9a2c2]">{filteredDirectory.length} of {directory.length} accounts (use the search box above to filter)</span>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="text-[12px] uppercase tracking-wider text-[#a9a2c2]"><tr><th className="p-2">Member</th><th className="p-2">Roles</th><th className="p-2">Department</th><th className="p-2">Status</th><th className="p-2">Account ID</th></tr></thead>
                <tbody>
                  {filteredDirectory.map(account => (
                    <tr key={account.id} className="border-t border-[#252a37]">
                      <td className="p-2"><b className="block">{account.name}</b><span className="text-[12px] text-[#a9a2c2]">{account.email}</span></td>
                      <td className="p-2"><span className="rounded-full border border-[#2a2240] px-2 py-0.5">{account.roles.join(', ')}</span></td>
                      <td className="p-2">{account.department}</td>
                      <td className="p-2">{account.status}</td>
                      <td className="p-2 font-mono text-[12px] text-[#a9a2c2]">{account.id}</td>
                    </tr>
                  ))}
                  {!filteredDirectory.length && <tr><td colSpan={5} className="p-5 text-center text-[#a9a2c2]">No accounts match this filter.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Invite readers, authors and staff</h3>
            <div className="mt-3"><UserManagementTable /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <OwnerOperationsPanel key="users-hierarchy" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Users & hierarchy" hideNavigation />
          </section>
        </div>
      )}

      {activeSection === 'Guilds & Community' && (
        <div className="space-y-4">
          <CommunityAdminCenter />
        </div>
      )}

      {activeSection === 'Announcements & Communication' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Announcement manager — scheduling, targeting, priority & pinning</h3>
            <div className="mt-3"><AnnouncementManager /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Support inbox</h3>
            <div className="mt-3"><SupportQueuePanel user={user} /></div>
          </section>
        </div>
      )}

      {activeSection === 'Analytics & Reports' && (
        <div className="space-y-5">
          <AdminAnalyticsSuite />
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Owner platform activity dashboard</h3>
            <p className="mt-1 text-[13px] text-[#a9a2c2]">The original platform engagement view (chapter opens, reading sessions, completions) remains available alongside the new suite.</p>
            <div className="mt-4"><OwnerAnalyticsDashboard /></div>
          </section>
        </div>
      )}

      {activeSection === 'Platform Configuration' && (
        <div className="space-y-4">
          <nav aria-label="Configuration areas" className="flex flex-wrap gap-2 border-b border-[#1b1529] pb-2">
            {CONFIG_TABS.map(tab => (
              <button key={tab} type="button" onClick={() => setConfigTab(tab)} aria-current={configTab === tab ? 'page' : undefined} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${configTab === tab ? 'border-[#cfcbe0] bg-[#2a2440] text-white' : 'border-[#2a2240] text-[#bdb7d2]'}`}>{tab}</button>
            ))}
          </nav>
          {configTab === 'Genre catalogue' && <GenreManagementPanel />}
          {configTab === 'Appearance' && (
            <div className="space-y-4">
              {renderBrandingPanel && renderBrandingPanel(user)}
              {renderAuthorFeatureControls && renderAuthorFeatureControls(user)}
            </div>
          )}
          {configTab !== 'Genre catalogue' && configTab !== 'Appearance' && (
            <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
              <h3 className="text-sm font-black">{configTab} configuration</h3>
              {configSettings && !configSettings.synced ? (
                <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/5 p-4 text-xs leading-5">
                  <b className="text-amber-300">Platform Settings table needs the schema sync.</b>
                  <p className="mt-1 text-[#b4aec8]">{configSettings.message} The Platform Settings table (key/value/category with audit fields) is forward-declared in <code>zite.schema.json</code>; configuration stays unavailable until the live database is synced.</p>
                </div>
              ) : configSettings?.synced ? (
                <>
                  {configNote && <p role="status" className="mt-2 text-xs text-[#9fb4e0]">{configNote}</p>}
                  <div className="mt-3 space-y-2">
                    {configSettings.settings.filter(setting => setting.category.toLowerCase().includes(configTab.split(' ')[0].toLowerCase()) || (configTab === 'Recommendation sections' && setting.category === 'Recommendation Sections')).map(setting => (
                      <label key={setting.key} className="block rounded-xl border border-[#252a37] p-3 text-xs">
                        <span className="font-black uppercase tracking-wider text-[#a9a2c2]">{setting.label || setting.key}</span>
                        <div className="mt-1 flex gap-2">
                          <input value={configDraft[setting.key] ?? ''} onChange={e => setConfigDraft(prev => ({ ...prev, [setting.key]: e.target.value }))} className="flex-1 rounded-lg border border-[#2a2240] bg-[#0f1219] px-2.5 py-1.5 text-xs" />
                          <button type="button" onClick={() => void saveSetting(setting.key)} className="rounded-lg bg-[#5b2fc0] px-3 py-1.5 font-bold text-white">Save</button>
                        </div>
                      </label>
                    ))}
                  </div>
                  <form onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const key = String(form.get('key') ?? '').trim(); const value = String(form.get('value') ?? ''); if (!key) return; setConfigDraft(prev => ({ ...prev, [key]: value })); await saveSetting(key); (event.target as HTMLFormElement).reset(); }} className="mt-4 flex flex-wrap gap-2">
                    <input name="key" placeholder={`New ${CONFIG_KEY_BY_TAB[configTab] ?? configTab}.settingKey`} className="min-w-[200px] flex-1 rounded-lg border border-[#2a2240] bg-[#0f1219] px-2.5 py-1.5 text-xs" />
                    <input name="value" placeholder="Value" className="min-w-[160px] flex-1 rounded-lg border border-[#2a2240] bg-[#0f1219] px-2.5 py-1.5 text-xs" />
                    <button type="submit" className="rounded-lg border border-[#2a2240] px-3 py-1.5 text-xs font-bold">Add setting</button>
                  </form>
                  {!configSettings.settings.some(setting => setting.category.toLowerCase().includes(configTab.split(' ')[0].toLowerCase())) && <p className="mt-3 text-xs text-[#a9a2c2]">No {configTab.toLowerCase()} settings saved yet. Add one above — existing homepage recommendation sections and visual identity remain managed by their dedicated panels.</p>}
                </>
              ) : <p className="mt-2 text-xs text-[#a9a2c2]">Loading configuration…</p>}
            </section>
          )}
        </div>
      )}

      {activeSection === 'Staff Management' && (
        <div className="space-y-5">
          <StaffManagementPanel />
          <p className="rounded-xl border border-[#1b1529] bg-[#0f0b18] p-3 text-xs text-[#a9a2c2]">Staff Management is shown to the Owner and Co-owner, plus anyone delegated the <span className="font-mono">platform.manage_staff</span> permission within their rank limits. Every change is written to the staff audit trail (Moderation and Audit · targetType “Staff Authority”).</p>
        </div>
      )}

      {activeSection === 'Security & Supervision' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black">Staff Management</h3>
                <p className="mt-1 text-xs text-[#a9a2c2]">Staff directory, appointments, role changes, suspension, removal and the permission matrix.</p>
              </div>
              <button type="button" onClick={() => go('Staff Management')} className="rounded-lg bg-[#5b2fc0] px-3 py-2 text-xs font-bold text-white">Open Staff Management</button>
            </div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Invitations</h3>
            <div className="mt-3"><OwnerOperationsPanel key="announcements-invites" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Announcements" hideNavigation /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Moderation oversight & enforcement</h3>
            <div className="mt-3"><OwnerOperationsPanel key="enforcement-security" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Enforcement" hideNavigation /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Appeals</h3>
            <div className="mt-3"><OwnerOperationsPanel key="appeals-security" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Appeals" hideNavigation /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Enforcement history</h3>
            <div className="mt-3"><OwnerOperationsPanel key="history-security" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Enforcement history" hideNavigation /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Administrative audit log</h3>
            <div className="mt-3"><OwnerOperationsPanel key="audit-security" user={user} accessRole={roles.includes('Owner') ? 'Owner' : 'Co-owner'} initialTab="Audit log" hideNavigation /></div>
          </section>
          <section className="rounded-2xl border border-[#1b1529] bg-[#0f0b18] p-4">
            <h3 className="text-sm font-black">Policy management</h3>
            <div className="mt-3"><PolicyManagementPanel /></div>
          </section>
        </div>
      )}

      {activeSection === 'Ownership transfer' && roles.includes('Owner') && (
        <div className="space-y-4">
          <OwnerTransferPanel />
        </div>
      )}

      {/* Legacy deep sections preserved for existing links/scripts */}
      {activeSection === 'Moderation queue' && renderAdminPanel && renderAdminPanel('Moderation')}
      {activeSection === 'Story placement' && <AdminStoryCataloguePanel />}
      {activeSection === 'Policy management' && <PolicyManagementPanel />}
      {activeSection === 'Support inbox' && <SupportQueuePanel user={user} />}
      {activeSection === 'Branding & visual identity' && renderBrandingPanel && renderBrandingPanel(user)}
      {activeSection === 'Author feature controls' && renderAuthorFeatureControls && renderAuthorFeatureControls(user)}
    </div>
  );
}

export { NAV as ADMIN_NAVIGATION, LEGACY_LABELS };
