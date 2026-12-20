import { useEffect, useMemo, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { useUpload } from 'zitejs/upload';
import { Check, Copy, Crown, Edit3, Heart, Loader2, MapPin, PenLine, ShieldCheck, UserPlus, UserMinus, Users } from 'lucide-react';
import { CopyableId, copyText } from './CopyableId';
import {
  getMemberProfileTabs,
  getMyMemberProfile,
  getPublicMemberProfile,
  saveMyExtendedProfile,
  toggleMemberFollow,
} from '../lib/platform.functions';
import { getMyInkDropsLedger } from '../lib/guild.functions';
import {
  DEFAULT_PROFILE_PRIVACY,
  PRIVACY_LABELS,
  PRIVACY_LEVELS,
  type PrivacyLevel,
  type ProfilePrivacy,
} from '@project/components/platform/profile-privacy';

type TabsData = Awaited<ReturnType<typeof getMemberProfileTabs>>;
type TabKey = 'overview' | 'fiction' | 'reviews' | 'favorites' | 'collections' | 'threads' | 'posts' | 'achievements' | 'reputation';

const TAB_LABELS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'fiction', label: 'Fiction' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'favorites', label: 'Favorites' },
  { key: 'collections', label: 'Collections' },
  { key: 'threads', label: 'Threads' },
  { key: 'posts', label: 'Posts' },
  { key: 'achievements', label: 'Achievements' },
  { key: 'reputation', label: 'Reputation' },
];

/** Copyable Member ID chip. Purely a handle — never used for authentication. */
export function MemberIdChip({ memberId, size = 'md' }: { memberId: string | null | undefined; size?: 'sm' | 'md' }) {
  const [copied, setCopied] = useState(false);
  if (!memberId) return <span className="rounded-full border border-dashed px-2.5 py-0.5 text-[11px] font-bold opacity-70">Member ID pending sync</span>;
  const copy = async () => {
    const result = await copyText(memberId);
    if (result === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };
  return (
    <button type="button" onClick={copy} title="Copy Member ID" aria-label={`Copy Member ID ${memberId}`} className={`inline-flex items-center gap-1.5 rounded-full border border-violet-400/50 bg-violet-500/15 px-2.5 ${size === 'sm' ? 'py-0.5 text-[11px]' : 'py-1 text-xs'} font-black tracking-wide text-[#d9c9ff]`}>
      <span className="select-all font-mono">{memberId}</span>
      {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-black uppercase tracking-wider opacity-60">{label}</div>
      <div className="mt-0.5 text-sm font-semibold">{children}</div>
    </div>
  );
}

function PrivacyGate({ hidden, children }: { hidden: boolean; children: React.ReactNode }) {
  if (hidden) return <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold opacity-80"><ShieldCheck size={12} aria-hidden /> Private</span>;
  return <>{children}</>;
}

/** Fully self-contained member profile: works for self (with edit controls) and other members. */
export default function MemberProfilePanel({ userId, memberId, onBack }: { userId?: string; memberId?: string; onBack?: () => void }) {
  const [tab, setTab] = useState<TabKey>('overview');
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof getPublicMemberProfile>> | null>(null);
  const [tabs, setTabs] = useState<TabsData | null>(null);
  const [mine, setMine] = useState<Awaited<ReturnType<typeof getMyMemberProfile>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inkDrops, setInkDrops] = useState<Awaited<ReturnType<typeof getMyInkDropsLedger>> | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [privacy, setPrivacy] = useState<ProfilePrivacy>({ ...DEFAULT_PROFILE_PRIVACY });
  const [privacySynced, setPrivacySynced] = useState(true);
  const { upload, isUploading } = useUpload();

  const isSelfView = !userId && !memberId;

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      if (isSelfView) {
        const m = await getMyMemberProfile();
        setMine(m);
        if (m.profile) {
          setDisplayName(m.profile.displayName || '');
          setBio(m.profile.bio || '');
          setPrivacy(m.privacy);
          const tabData = await getMemberProfileTabs({ data: { userId: undefined as any } as any }).catch(() => null);
          setTabs(tabData as any);
        }
      } else {
        const p = await getPublicMemberProfile({ data: { userId: userId || undefined, memberId: memberId || undefined } as any });
        setProfile(p as any);
        if ((p as any)?.id) {
          const tabData = await getMemberProfileTabs({ data: { userId: (p as any).id } }).catch(() => null);
          setTabs(tabData as any);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This profile could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, memberId]);

  useEffect(() => {
    if (!isSelfView) { setInkDrops(null); return; }
    getMyInkDropsLedger().then(setInkDrops).catch(() => setInkDrops(null));
  }, [isSelfView]);

  const selfProfile = mine?.profile;
  const header = isSelfView
    ? {
        displayName: selfProfile?.displayName || displayName || 'INKREALM Member',
        memberId: mine?.memberId ?? null,
        accountId: mine?.userId ?? '',
        image: selfProfile?.image ?? '',
        cover: selfProfile?.cover ?? '',
        bio: selfProfile?.bio ?? bio,
        joinDate: selfProfile?.joinDate ?? 'Join date unavailable',
        isOwner: true,
        roles: (mine as any)?.roles ?? [] as string[],
      }
    : {
        displayName: (profile as any)?.displayName || tabs?.displayName || 'INKREALM Member',
        memberId: (profile as any)?.memberId ?? tabs?.memberId ?? null,
        accountId: (profile as any)?.id ?? '',
        image: (profile as any)?.image ?? tabs?.overview?.image ?? '',
        cover: (profile as any)?.cover ?? tabs?.overview?.cover ?? '',
        bio: (profile as any)?.bio ?? tabs?.overview?.bio ?? '',
        joinDate: (profile as any)?.joinDate ?? tabs?.overview?.joinDate ?? 'Join date unavailable',
        isOwner: Boolean((profile as any)?.isOwner),
        roles: ((profile as any)?.roles ?? (tabs as any)?.overview?.roles ?? []) as string[],
      };

  const ownerView = isSelfView || header.isOwner;

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setMessage('Choose an image file (JPG, PNG or WebP).');
    if (file.size > 5 * 1024 * 1024) return setMessage('Profile pictures must be 5 MB or smaller.');
    setBusy(true); setMessage('');
    try {
      const result = await upload(file);
      await saveMyExtendedProfile({ data: { image: result.url } });
      setMine(m => (m?.profile ? { ...m, profile: { ...m.profile, image: result.url } } : m));
      setMessage('Profile picture updated.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not upload the profile picture.');
    } finally { setBusy(false); }
  };

  const uploadCover = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setMessage('Choose an image file (JPG, PNG or WebP).');
    if (file.size > 8 * 1024 * 1024) return setMessage('Cover images must be 8 MB or smaller.');
    setBusy(true); setMessage('');
    try {
      const result = await upload(file);
      const saved = await saveMyExtendedProfile({ data: { cover: result.url } });
      setMine(m => (m?.profile ? { ...m, profile: { ...m.profile, cover: result.url } } : m));
      setMessage(saved.privacyPersisted === false ? 'Cover saved, but cover/privacy fields need the schema sync to persist.' : 'Cover image updated.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not upload the cover image.');
    } finally { setBusy(false); }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage('');
    try {
      const saved = await saveMyExtendedProfile({ data: { displayName, bio, privacy } });
      setPrivacySynced(saved.privacyPersisted);
      setMine(m => (m?.profile ? { ...m, profile: { ...m.profile, displayName, bio }, privacy } : m));
      setEditing(false);
      setMessage(saved.privacyPersisted === false ? 'Profile saved. Privacy settings need the schema sync to persist.' : 'Profile saved.');
      if (isSelfView) void load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save the profile.');
    } finally { setBusy(false); }
  };

  const follow = async () => {
    const target = (profile as any)?.id;
    if (!target) return;
    setBusy(true);
    try {
      const result = await toggleMemberFollow({ data: { targetUserId: target } });
      setProfile(p => (p ? ({ ...p, isFollowing: result.following } as any) : p));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not update follow state.');
    } finally { setBusy(false); }
  };

  if (loading) {
    return <section className="rounded-2xl border border-[#3a3255] p-8 text-center"><Loader2 className="mx-auto animate-spin" aria-label="Loading profile" /></section>;
  }
  if (error || (!isSelfView && profile && (profile as any).found === false)) {
    return <section className="rounded-2xl border border-[#3a3255] p-8 text-center"><h2 className="text-xl font-black">Profile not available</h2><p className="mt-2 text-sm opacity-80">{error || (profile as any)?.message || 'This member profile could not be found.'}</p>{onBack && <button onClick={onBack} className="mt-4 rounded-xl border px-4 py-2 text-sm font-bold">Back</button>}</section>;
  }

  const achievements = tabs?.achievements ?? [];
  const reputation = tabs?.reputation;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#3a3255] bg-[#131127] text-[#e8eaf2]">
      {/* Header: cover, avatar, name, member id, bio, join date, presence, follow + owner edit */}
      <div className="relative h-36 w-full bg-gradient-to-r from-[#3b2a6b] via-[#5D3FD3] to-[#8a5cf6] sm:h-44">
        {header.cover && <img src={header.cover} alt="Profile cover" className="h-full w-full object-cover" />}
        {ownerView && (
          <label className="absolute right-3 top-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-white backdrop-blur">
            {busy && isUploading ? 'Uploading…' : 'Change cover'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy || isUploading} onChange={e => uploadCover(e.target.files?.[0])} />
          </label>
        )}
      </div>
      <div className="px-5 pb-7 sm:px-8 lg:px-10">
        <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-[#131127] bg-[#2c2352] text-2xl font-black text-[#d9c9ff] shadow-lg sm:h-28 sm:w-28">
              {header.image ? <img src={header.image} alt={`${header.displayName} avatar`} className="h-full w-full object-cover" /> : header.displayName.slice(0, 1).toUpperCase()}
              {ownerView && (
                <label className="absolute inset-x-0 bottom-0 cursor-pointer bg-black/55 py-1 text-center text-[10px] font-bold text-white">
                  {busy && isUploading ? '…' : 'Change'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy || isUploading} onChange={e => uploadAvatar(e.target.files?.[0])} />
                </label>
              )}
            </div>
            <div className="min-w-0 pb-1">
              <h1 className="truncate text-2xl font-black sm:text-3xl">{header.displayName}</h1>
              {header.roles.length>0&&<div className="mt-1.5 flex flex-wrap items-center gap-1.5">{header.roles.slice(0,5).map(r=>{const style=r==='Owner'?'bg-gradient-to-r from-amber-300 to-yellow-500 text-[#3b2c00] ring-2 ring-amber-200/70 shadow-lg shadow-amber-500/25':r==='Co-owner'?'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white ring-2 ring-violet-300/60 shadow-lg shadow-violet-500/25':['Admin','Moderator','Editor'].includes(r)?'border border-sky-400/50 bg-sky-500/20 text-sky-200':r==='Author'?'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200':'border border-white/20 bg-white/10 text-white/85';const Icon=r==='Owner'?Crown:r==='Co-owner'?Users:r==='Author'?PenLine:ShieldCheck;return <span key={r} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider ${style}`} title={`${r} on INKREALM`}><Icon size={12} aria-hidden />{r==='Owner'?'Platform Owner':r==='Co-owner'?'Platform Co-Owner':r}</span>;})}</div>}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {tabs?.overview?.online !== null && tabs?.overview?.online !== undefined && (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${tabs.overview.online ? 'bg-emerald-500/15 text-emerald-700' : 'bg-black/5 opacity-70'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${tabs.overview.online ? 'bg-emerald-500' : 'bg-gray-400'}`} />{tabs.overview.online ? 'Online now' : tabs.overview.recentlyActive || 'Offline'}
                  </span>
                )}
              </div>
              <div className="mt-3">
                <CopyableId
                  label="Profile ID"
                  value={header.memberId || header.accountId}
                  placeholder="Assigned after the next database sync"
                  hint={header.memberId ? 'Share this ID so staff can invite you — it is never a password.' : 'Your permanent INK- handle is assigned after the next database sync; this account ID works for invitations now.'}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {ownerView ? (
              <button type="button" onClick={() => setEditing(v => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500 px-4 py-2 text-sm font-extrabold text-violet-700"><Edit3 size={15} aria-hidden /> {editing ? 'Close editor' : 'Edit profile'}</button>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => void follow()} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-extrabold ${(profile as any)?.isFollowing ? 'border' : 'bg-violet-600 text-white'} disabled:opacity-50`}>
                  {(profile as any)?.isFollowing ? <><UserMinus size={15} aria-hidden /> Unfollow</> : <><UserPlus size={15} aria-hidden /> Follow</>}
                </button>
              </>
            )}
          </div>
        </div>

        <p className="mt-5 max-w-4xl whitespace-pre-wrap text-sm leading-7">{header.bio || 'This member has not written a bio yet.'}</p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-semibold opacity-75">
          <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden /> {header.joinDate}</span>
          <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {tabs?.overview?.followers ?? 0} followers · {tabs?.overview?.following ?? 0} following</span>
        </div>

        {message && <p role="status" className="mt-3 rounded-xl bg-violet-500/15 px-3 py-2 text-sm font-bold text-[#d9c9ff]">{message}</p>}

        {ownerView && editing && (
          <form onSubmit={saveProfile} className="mt-5 space-y-4 rounded-2xl border border-[#3a3255] p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="mb-1 block text-xs font-black uppercase tracking-wider opacity-60">Display name</span>
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} minLength={2} maxLength={120} className="w-full rounded-xl border border-[#3a3255] bg-transparent px-3 py-2.5 text-sm" /></label>
              <label className="block"><span className="mb-1 block text-xs font-black uppercase tracking-wider opacity-60">Account email</span>
                <input readOnly value={selfProfile?.accountEmail ?? ''} className="w-full rounded-xl border border-[#3a3255] bg-white/5 px-3 py-2.5 text-sm" /></label>
            </div>
            <label className="block"><span className="mb-1 block text-xs font-black uppercase tracking-wider opacity-60">Short bio</span>
              <textarea value={bio} onChange={e => setBio(e.target.value)} rows={3} maxLength={2000} className="w-full rounded-xl border border-[#3a3255] bg-transparent px-3 py-2.5 text-sm" /></label>
            <fieldset className="rounded-xl border border-[#3a3255] p-3">
              <legend className="px-1 text-xs font-black uppercase tracking-wider opacity-60">Per-field privacy</legend>
              {!privacySynced && <p className="mb-2 text-xs font-bold text-amber-300">Privacy settings need the schema sync to persist. They are stored with the profile once the database is updated.</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(PRIVACY_LABELS) as (keyof ProfilePrivacy)[]).map(field => (
                  <label key={field} className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span>{PRIVACY_LABELS[field]}</span>
                    <select value={privacy[field]} onChange={e => setPrivacy(p => ({ ...p, [field]: e.target.value as PrivacyLevel }))} className="rounded-lg border border-[#3a3255] bg-transparent px-2 py-1.5 text-xs font-bold">
                      {PRIVACY_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
            <button disabled={busy || isUploading} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save profile'}</button>
          </form>
        )}

        {/* Tabs */}
        <div className="mt-7 flex gap-1.5 overflow-x-auto border-b border-[#3a3255] pb-px" role="tablist" aria-label="Profile sections">
          {TAB_LABELS.map(t => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`shrink-0 rounded-t-lg px-3 py-2 text-xs font-extrabold sm:text-sm ${tab === t.key ? 'border-b-2 border-violet-400 text-[#d9c9ff]' : 'opacity-70 hover:opacity-100'}`}>{t.label}</button>
          ))}
        </div>

        <div className="mt-5">
          {tab === 'overview' && (
            <div className="grid gap-6 lg:grid-cols-3">
              {ownerView && (
                <div className="rounded-2xl border border-[#3a3255] p-4 lg:col-span-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider opacity-70">InkDrops</h3>
                    <span className="text-2xl font-black">{inkDrops ? inkDrops.balance.toLocaleString() : '—'}</span>
                  </div>
                  {inkDrops && !inkDrops.hasBalance && <p className="mt-1 text-xs opacity-70">No InkDrops balance is recorded for your account yet. InkDrops are only ever added by a verified platform transaction — nothing is granted automatically.</p>}
                  {inkDrops?.transactions?.length ? (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="opacity-70"><tr><th className="pb-1 pr-3">When</th><th className="pb-1 pr-3">Type</th><th className="pb-1 pr-3">Reason</th><th className="pb-1 pr-3 text-right">Amount</th><th className="pb-1 text-right">Balance after</th></tr></thead>
                        <tbody>
                          {inkDrops.transactions.map(t => (
                            <tr key={t.id} className="border-t border-[#3a3255]">
                              <td className="py-1.5 pr-3">{t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '—'}</td>
                              <td className="py-1.5 pr-3">{t.type}</td>
                              <td className="py-1.5 pr-3">{t.reason || '—'}</td>
                              <td className={`py-1.5 pr-3 text-right font-bold ${t.amount < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{t.amount > 0 ? '+' : ''}{t.amount}</td>
                              <td className="py-1.5 text-right">{t.balanceAfter ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : inkDrops?.ledgerSynced === false
                    ? <p className="mt-2 text-xs opacity-70">The InkDrops transaction ledger table is not synced yet, so no transaction history can be shown. Your recorded balance above comes from your existing profile row.</p>
                    : inkDrops && <p className="mt-2 text-xs opacity-70">No InkDrops transactions yet.</p>}
                </div>
              )}
              <div className="rounded-2xl border border-[#3a3255] p-4">
                <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Personal information</h3>
                <div className="mt-3 space-y-3">
                  <Field label="Username">{header.displayName}</Field>
                  <Field label="Member ID">{header.memberId ? <MemberIdChip memberId={header.memberId} size="sm" /> : <span className="opacity-70">Pending sync</span>}</Field>
                  <Field label="Member since">{header.joinDate}</Field>
                  <Field label="Bio">{header.bio || '—'}</Field>
                  {tabs?.guilds?.length ? <Field label="Guilds"><div className="flex flex-wrap gap-1.5">{tabs.guilds.map(g => <span key={g.id} className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700">{g.name}{g.role !== 'Member' ? ` · ${g.role}` : ''}</span>)}</div></Field> : null}
                </div>
              </div>
              <div className="rounded-2xl border border-[#3a3255] p-4">
                <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Activity</h3>
                <div className="mt-3 space-y-3">
                  <Field label="Online status"><PrivacyGate hidden={tabs?.overview?.online === null && !ownerView}>{tabs?.overview?.online === true ? 'Online now' : tabs?.overview?.recentlyActive || 'Offline'}</PrivacyGate></Field>
                  <Field label="Recently active"><PrivacyGate hidden={!tabs?.overview?.recentlyActive && !ownerView}>{tabs?.overview?.recentlyActive || '—'}</PrivacyGate></Field>
                  <Field label="Recent activity"><PrivacyGate hidden={tabs?.overview?.activityVisible === false}>{tabs?.overview?.activityVisible === false ? 'Private' : `${tabs?.reviews?.length ?? 0} reviews · ${tabs?.threads?.length ?? 0} threads · ${tabs?.posts?.length ?? 0} replies`}</PrivacyGate></Field>
                  <Field label="Social">{tabs?.overview?.followers ?? 0} followers · {tabs?.overview?.following ?? 0} following</Field>
                </div>
              </div>
              <div className="rounded-2xl border border-[#3a3255] p-4">
                <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Author information</h3>
                {tabs?.fictionVisible === false ? <p className="mt-3 text-sm opacity-70">This member keeps author details private.</p> : (
                  <div className="mt-3 space-y-3">
                    <Field label="Published stories">{tabs?.fiction?.length ?? 0}</Field>
                    <Field label="Reputation">{tabs?.reputation?.score ?? 0} · ★ {tabs?.reputation?.averageRating ?? 0}</Field>
                    <Field label="Chapter opens">{tabs?.reputation?.totalChapterOpens ?? 0}</Field>
                    <Field label="Followers">{tabs?.reputation?.followers ?? 0}</Field>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'fiction' && (tabs?.fictionVisible === false
            ? <p className="text-sm opacity-70">Fiction is private.</p>
            : tabs?.fiction?.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{tabs.fiction.map(s => (
              <article key={s.id} className="overflow-hidden rounded-xl border border-[#3a3255]">
                <div className="h-28 bg-violet-500/10">{s.cover && <img src={s.cover} alt={`${s.title} cover`} className="h-full w-full object-cover" />}</div>
                <div className="p-3"><h3 className="truncate text-sm font-black">{s.title}</h3><p className="mt-1 line-clamp-2 text-xs opacity-70">{s.synopsis || 'No synopsis yet.'}</p><p className="mt-2 text-xs font-bold opacity-70">{s.chapterCount} chapters · ★ {s.rating} · {s.opens} opens</p></div>
              </article>
            ))}</div> : <p className="text-sm opacity-70">No published stories yet.</p>)}

          {tab === 'reviews' && (tabs?.reviews?.length ? <div className="space-y-3">{tabs.reviews.map(r => (
            <article key={r.id} className="rounded-xl border border-[#3a3255] p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-black">{r.targetTitle}</span><span className="text-xs font-bold text-amber-600">{r.rating ? '★'.repeat(Math.round(r.rating)) : ''}</span></div><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{r.content}</p></article>
          ))}</div> : <p className="text-sm opacity-70">No public reviews yet.</p>)}

          {tab === 'favorites' && (tabs?.favoritesVisible === false ? <p className="text-sm opacity-70">Favorites are private.</p> : tabs?.favorites?.length ? (
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">{tabs.favorites.map(f => <article key={f.id} className="rounded-xl border border-[#3a3255] p-3"><div className="h-24 rounded-lg bg-violet-500/10">{f.cover && <img src={f.cover} alt="" className="h-full w-full rounded-lg object-cover" />}</div><h3 className="mt-2 truncate text-sm font-black">{f.title}</h3><p className="text-xs opacity-70">{f.author}</p></article>)}</div>
          ) : <p className="text-sm opacity-70">No public favorites yet.</p>)}

          {tab === 'collections' && (tabs?.collectionsVisible === false ? <p className="text-sm opacity-70">Collections are private.</p> : tabs?.collections?.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{tabs.collections.map(c => <article key={c.id} className="rounded-xl border border-[#3a3255] p-4"><h3 className="text-sm font-black">{c.title}</h3><p className="mt-1 text-xs opacity-70">{c.description || 'No description.'}</p><span className="mt-2 inline-block rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700">{c.visibility}</span></article>)}</div>
          ) : <p className="text-sm opacity-70">No collections visible.</p>)}

          {tab === 'threads' && (tabs?.threads?.length ? <div className="space-y-3">{tabs.threads.map(t => <article key={t.id} className="rounded-xl border border-[#3a3255] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-black">{t.title}</h3><span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700">{t.guild} · {t.category}</span></div><p className="mt-1 text-xs opacity-70">{new Date(t.createdAt).toLocaleDateString()} · {t.replies} replies</p></article>)}</div> : <p className="text-sm opacity-70">No guild threads yet.</p>)}

          {tab === 'posts' && (tabs?.posts?.length ? <div className="space-y-3">{tabs.posts.map(p => <article key={p.id} className="rounded-xl border border-[#3a3255] p-3"><p className="whitespace-pre-wrap text-sm leading-6">{p.content}</p><p className="mt-1 text-xs opacity-70">{new Date(p.createdAt).toLocaleDateString()}</p></article>)}</div> : <p className="text-sm opacity-70">No public replies yet.</p>)}

          {tab === 'achievements' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{achievements.map(a => (
              <article key={a.key} className={`rounded-xl border p-4 ${a.earned ? 'border-violet-500 bg-violet-500/10' : 'border-[#3a3255] opacity-60'}`}><div className="flex items-center justify-between"><h3 className="text-sm font-black">{a.label}</h3><span className={`h-2.5 w-2.5 rounded-full ${a.earned ? 'bg-violet-600' : 'bg-gray-400'}`} /></div><p className="mt-1 text-xs font-semibold opacity-75">{a.detail}</p></article>
            ))}</div>
          )}

          {tab === 'reputation' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-[#3a3255] p-4"><div className="text-xs font-black uppercase opacity-60">Score</div><div className="mt-1 text-3xl font-black">{reputation?.score ?? 0}</div></div>
              <div className="rounded-xl border border-[#3a3255] p-4"><div className="text-xs font-black uppercase opacity-60">Avg rating</div><div className="mt-1 text-3xl font-black">{reputation?.averageRating ?? 0}</div></div>
              <div className="rounded-xl border border-[#3a3255] p-4"><div className="text-xs font-black uppercase opacity-60">Chapter opens</div><div className="mt-1 text-3xl font-black">{reputation?.totalChapterOpens ?? 0}</div></div>
              <div className="rounded-xl border border-[#3a3255] p-4"><div className="text-xs font-black uppercase opacity-60">Followers</div><div className="mt-1 text-3xl font-black">{reputation?.followers ?? 0}</div></div>
              <div className="rounded-xl border border-[#3a3255] p-4"><div className="text-xs font-black uppercase opacity-60">Stories</div><div className="mt-1 text-3xl font-black">{reputation?.publishedStories ?? 0}</div></div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
