import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, BookOpen, CalendarDays, Crown, Flag, ImagePlus, LogOut, Megaphone, MessagesSquare, ScrollText, Settings, ShieldAlert, Users } from 'lucide-react';
import { loginWithRedirect } from 'zitejs/auth';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from '@project/components/ui/alert-dialog';
import { Switch } from '@project/components/ui/switch';
import { cn } from '@project/components/lib/utils';
import { getInkwell, leaveGuild, updateGuildPreferences } from '../../lib/guild.functions';
import { JoinDialog } from './JoinDialog';
import { ManageTab, ReportsTab } from './ManageTab';
import { MembersTab } from './MembersTab';
import { PostFeed } from './PostFeed';
import { ReportDialog, type ReportTarget } from './ReportDialog';
import { Avatar, BannerImage, Emblem, OfficialBadge, SkeletonBlock, errorText, iw, useLoad } from './ui';

type Tab = 'discussions' | 'announcements' | 'events' | 'members' | 'stories' | 'about' | 'manage' | 'reports';
type Detail = Awaited<ReturnType<typeof getInkwell>>;

export function InkwellPage({ guildId, viewerId, onBack, onOpenProfile }: { guildId: string; viewerId: string; onBack: () => void; onOpenProfile?: (uid: string) => void }) {
  const { data, error, loading, reload } = useLoad(() => getInkwell({ data: { guildId } }), [guildId]);
  const [tab, setTab] = useState<Tab>('discussions');
  const [joinOpen, setJoinOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);

  if (loading && !data) return <div className="space-y-4"><SkeletonBlock className="h-56" /><SkeletonBlock className="h-12" /><SkeletonBlock className="h-64" /></div>;
  if (error || !data) return <div className="space-y-3"><BackButton onBack={onBack} /><div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">{error || 'This Inkwell could not be opened.'} <button onClick={() => void reload()} className="ml-2 underline">Retry</button></div></div>;

  const { guild, viewer } = data;
  const needJoin = () => (viewer.signedIn ? (viewer.canJoin ? setJoinOpen(true) : toast.info('Your membership here is not active.')) : loginWithRedirect());
  const tabs: { key: Tab; label: string; icon: typeof Users; count?: number }[] = [
    { key: 'discussions', label: 'Discussions', icon: MessagesSquare },
    { key: 'announcements', label: 'Announcements', icon: Megaphone, count: data.announcements.length || undefined },
    { key: 'events', label: 'Events', icon: CalendarDays, count: data.events.length || undefined },
    { key: 'members', label: 'Members', icon: Users, count: guild.memberCount },
    { key: 'stories', label: 'Stories', icon: BookOpen },
    { key: 'about', label: 'About', icon: ScrollText },
    ...(viewer.isAdmin ? [{ key: 'manage' as Tab, label: 'Manage', icon: Settings }] : []),
    ...(viewer.isModerator ? [{ key: 'reports' as Tab, label: 'Reports', icon: ShieldAlert, count: data.reports.length || undefined }] : []),
  ];

  const leave = async () => {
    try { await leaveGuild({ data: { guildId } }); toast.success(`You left ${guild.name}.`); await reload(); }
    catch (e) { toast.error(errorText(e)); }
  };

  return (
    <div className="space-y-5 text-[#ece7ff]">
      <BackButton onBack={onBack} />
      <header className={cn('overflow-hidden', iw.panel)}>
        <div className="relative">
          <BannerImage src={guild.banner} focalX={guild.bannerFocalX} focalY={guild.bannerFocalY} category={guild.category} name={guild.name} className="h-40 sm:h-56 lg:h-64" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#120e26] to-transparent" />
          {/* Banner upload entry point — rendered only for the platform Owner/Co-owner. */}
          {viewer.canManageInkwellBanner && (
            <button type="button" onClick={() => setTab('manage')} className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-xl bg-black/55 px-3 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/75">
              <ImagePlus size={14} aria-hidden /> Change banner
            </button>
          )}
        </div>
        <div className="relative flex flex-col gap-4 px-4 pb-5 sm:flex-row sm:items-end sm:px-6">
          <Emblem src={guild.emblem} name={guild.name} className="-mt-12 h-20 w-20 text-2xl sm:-mt-14 sm:h-24 sm:w-24" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className={iw.label}>{guild.category}</span>{guild.official && <OfficialBadge />}{guild.status !== 'Active' && <span className={cn(iw.chip, 'border-amber-400/40 text-amber-200')}>{guild.status}</span>}</div>
            <h1 className="mt-1 break-words font-serif text-2xl font-semibold text-white sm:text-3xl">{guild.name}</h1>
            <p className={cn('mt-1 text-sm', iw.muted)}>{guild.memberCount.toLocaleString()} members · {guild.postCount.toLocaleString()} posts{viewer.membership?.status === 'Active' && <> · <span className={iw.gold}>You’re a {viewer.isCreator ? 'founder' : viewer.membership.role.toLowerCase()}</span></>}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {viewer.membership?.status === 'Active'
              ? !viewer.isCreator && <button onClick={() => setLeaveOpen(true)} className={cn(iw.btn, iw.ghost)}><LogOut size={15} aria-hidden /> Leave</button>
              : viewer.membership?.status === 'Suspended'
                ? <span className={cn(iw.chip, 'border-amber-400/40 px-3 py-2 text-amber-200')}>Membership suspended</span>
                : <button onClick={needJoin} disabled={viewer.signedIn && !viewer.canJoin} className={cn(iw.btn, iw.primary)}>{viewer.signedIn ? 'Join Inkwell' : 'Sign in to join'}</button>}
            {viewer.signedIn && !viewer.isCreator && <button onClick={() => setReport({ guildId, targetType: 'Guild', targetId: guildId, label: guild.name })} aria-label="Report this Inkwell" className={cn(iw.btn, iw.ghost, 'px-3')}><Flag size={15} /></button>}
          </div>
        </div>
      </header>

      <nav aria-label="Inkwell sections" className="-mx-1 overflow-x-auto px-1">
        <div className="flex w-max gap-1 rounded-2xl border border-[#2a2150] bg-[#0f0b20] p-1">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} aria-current={tab === t.key ? 'page' : undefined}
              className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition', tab === t.key ? 'bg-[#7b5cf0] text-white' : 'text-[#b9b0dc] hover:bg-[#1b1540]')}>
              <t.icon size={15} aria-hidden /> {t.label}{t.count !== undefined && <span className="rounded-full bg-black/25 px-1.5 text-xs">{t.count}</span>}
            </button>
          ))}
        </div>
      </nav>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0">
          {(tab === 'discussions' || tab === 'announcements' || tab === 'events') && (
            <PostFeed key={tab} guildId={guildId} section={tab} canPost={viewer.canPost} canAnnounce={viewer.canAnnounce} viewerId={viewerId} onReport={setReport} onNeedJoin={needJoin} onOpenProfile={onOpenProfile} onPosted={() => void reload()} />
          )}
          {tab === 'members' && <MembersTab guildId={guildId} viewerId={viewerId} onOpenProfile={onOpenProfile} onChanged={() => void reload()} />}
          {tab === 'stories' && <StoriesTab stories={data.featuredStories} />}
          {tab === 'about' && <AboutPanel data={data} onOpenProfile={onOpenProfile} onSaved={() => void reload()} full />}
          {tab === 'manage' && viewer.isAdmin && <ManageTab guild={guild} canManageBanner={viewer.canManageInkwellBanner} onSaved={() => void reload()} />}
          {tab === 'reports' && viewer.isModerator && <ReportsTab guildId={guildId} reports={data.reports} onChanged={() => void reload()} />}
        </main>
        <aside className="hidden space-y-4 lg:block"><AboutPanel data={data} onOpenProfile={onOpenProfile} onSaved={() => void reload()} /></aside>
      </div>

      <JoinDialog open={joinOpen} onOpenChange={setJoinOpen} guild={guild} onJoined={() => void reload()} />
      <ReportDialog target={report} onClose={() => setReport(null)} />
      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent className="border-[#2a2150] bg-[#100c22] text-[#ece7ff]">
          <AlertDialogTitle>Leave {guild.name}?</AlertDialogTitle>
          <AlertDialogDescription className={iw.muted}>You can rejoin any time. Your posts stay in the Inkwell.</AlertDialogDescription>
          <AlertDialogFooter><AlertDialogCancel className={iw.ghost}>Stay</AlertDialogCancel><AlertDialogAction onClick={() => void leave()} className="bg-[#7b5cf0] text-white">Leave</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  return <button onClick={onBack} className={cn('inline-flex items-center gap-1.5 text-sm hover:text-white', iw.muted)}><ArrowLeft size={16} aria-hidden /> All Inkwells</button>;
}

function AboutPanel({ data, onOpenProfile, onSaved, full }: { data: Detail; onOpenProfile?: (uid: string) => void; onSaved: () => void; full?: boolean }) {
  const { guild } = data;
  return (
    <div className={cn('space-y-4', full && 'lg:[&>*]:max-w-none')}>
      <Card title="About"><p className="whitespace-pre-wrap text-sm leading-relaxed text-[#d6cff5]">{guild.description}</p></Card>
      {guild.rules && <Card title="Rules"><ol className="list-decimal space-y-1 pl-5 text-sm text-[#d6cff5]">{guild.rules.split('\n').map(r => r.trim()).filter(Boolean).map((r, i) => <li key={i}>{r}</li>)}</ol></Card>}
      <Card title="Leadership">
        {data.leadership.length ? data.leadership.map(l => (
          <button key={l.userId} onClick={() => onOpenProfile?.(l.userId)} className="flex w-full items-center gap-2 py-1 text-left">
            <Avatar src={l.image} name={l.name} size={28} /><span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
            <span className={cn('inline-flex items-center gap-1 text-xs', iw.gold)}>{l.role !== 'Moderator' && <Crown size={12} aria-hidden />}{l.role}</span>
          </button>
        )) : <p className={cn('text-sm', iw.muted)}>{guild.official ? 'Stewarded by the INKREALM team.' : 'No leaders listed.'}</p>}
      </Card>
      {data.memberPreview.length > 0 && <Card title="Newest members"><div className="flex flex-wrap gap-1.5">{data.memberPreview.map(m => <button key={m.userId} onClick={() => onOpenProfile?.(m.userId)} title={m.name}><Avatar src={m.image} name={m.name} size={32} /></button>)}</div></Card>}
      {data.events.length > 0 && !full && <Card title="Upcoming events">{data.events.slice(0, 3).map(e => <p key={e.id} className="py-1 text-sm"><span className="text-[#ecd39a]">{e.eventDate ? e.eventDate.slice(0, 10) : ''}</span> {e.title}</p>)}</Card>}
      {data.viewer.membership?.status === 'Active' && <MembershipPrefs guildId={guild.id} enabled={data.viewer.membership.preferences.notifications !== false} genres={data.viewer.membership.preferences.genres ?? []} onSaved={onSaved} />}
    </div>
  );
}

function MembershipPrefs({ guildId, enabled, genres, onSaved }: { guildId: string; enabled: boolean; genres: string[]; onSaved: () => void }) {
  const [on, setOn] = useState(enabled);
  const change = async (v: boolean) => {
    setOn(v);
    try { await updateGuildPreferences({ data: { guildId, preferences: { notifications: v, genres } } }); toast.success(v ? 'Notifications on for this Inkwell.' : 'Notifications muted for this Inkwell.'); onSaved(); }
    catch (e) { setOn(!v); toast.error(errorText(e)); }
  };
  return <Card title="Your membership"><label className="flex items-center justify-between gap-3 text-sm"><span>Notifications from this Inkwell</span><Switch checked={on} onCheckedChange={v => void change(v)} /></label></Card>;
}

function StoriesTab({ stories }: { stories: Detail['featuredStories'] }) {
  if (!stories.length) return <div className={cn('p-8 text-center text-sm', iw.panelSoft, iw.muted)}>No featured stories for this Inkwell’s category yet.</div>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {stories.map(s => (
        <a key={s.id} href={`/story/${s.id}`} className={cn('overflow-hidden transition hover:border-[#4a3c86]', iw.panel)}>
          <div className="aspect-[2/3] bg-[#1a1436]">{s.cover && <img src={s.cover} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
          <div className="p-3"><p className="line-clamp-2 font-serif text-sm font-semibold text-white">{s.title}</p><p className={cn('mt-0.5 truncate text-xs', iw.faint)}>{s.author}</p></div>
        </a>
      ))}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className={cn('p-4', iw.panel)}><h3 className={cn(iw.label, 'mb-2')}>{title}</h3>{children}</section>;
}
