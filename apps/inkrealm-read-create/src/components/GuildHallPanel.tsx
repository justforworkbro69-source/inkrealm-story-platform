import { useEffect, useMemo, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { useUpload } from 'zitejs/upload';
import { ArrowLeft, Coins, Flag, Loader2, Lock, Megaphone, Pin, PinOff, Plus, Search, ShieldAlert, Trash2, UserCog, Users } from 'lucide-react';
import {
  createGuildFeedPost,
  createGuildFeedReply,
  createMemberGuild,
  deleteGuildFeedPost,
  getGuildCreationQuote,
  getGuildHall,
  joinGuild,
  leaveGuild,
  listGuildFeedReplies,
  listGuildHallGuilds,
  manageGuildMember,
  reactToGuildContent,
  reportGuildContent,
  updateGuildFeedPost,
  updateGuildPreferences,
  updateGuildSettings,
  adminResolveGuildReport,
} from '../lib/guild.functions';
import { MemberIdChip } from './MemberProfilePanel';

type GuildList = Awaited<ReturnType<typeof listGuildHallGuilds>>;
type Guild = GuildList['guilds'][number];
type GuildDetail = Awaited<ReturnType<typeof getGuildHall>>;

const CATEGORIES = ['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General'] as const;
const INTEREST_QUESTIONS: Record<string, string[]> = {
  Fantasy: ['Which fantasy subgenres do you read most?', 'Do you write fantasy?', 'What brings you to the guild?'],
  'Science Fiction': ['Which sci-fi subgenres interest you?', 'Hard or soft science fiction?', 'What draws you here?'],
  Romance: ['Which romance subgenres do you love?', 'Slow burn or fast burn?', 'What are you hoping to find?'],
  'Mystery & Detective': ['Cozy mysteries or dark thrillers?', 'Reader or writer?', 'Favourite mystery trope?'],
  Horror: ['What kind of horror unsettles you most?', 'Do you write horror?', 'Content preferences?'],
  'Action & Adventure': ['What adventure excites you most?', 'Survival or espionage?', 'What will you contribute?'],
  'Historical Fiction': ['Which eras fascinate you?', 'How strict on accuracy?', 'Do you write historical fiction?'],
  'Cultivation & Martial Arts': ['Cultivation or wuxia?', 'Favourite power systems?', 'Reading, writing or both?'],
  General: ['What genres do you read most?', 'Do you write?', 'What brings you to this guild?'],
};

type GuildCardGuild = { id: string; name: string; category: string; description?: string; rules?: string; banner?: string; emblem?: string; official?: boolean; status?: string; memberCount: number; membership?: { role: string; status: string } | null; placeholder?: boolean };
function GuildCard({ guild, onOpen }: { guild: GuildCardGuild; onOpen: (id: string) => void }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)]">
      <div className="relative h-28 w-full bg-gradient-to-br from-[#2a1f52] via-[#5D3FD3] to-[#9b7bff]">
        {guild.banner && <img src={guild.banner} alt={`${guild.name} banner`} className="h-full w-full object-cover" />}
        <div className="absolute -bottom-5 left-4 grid h-14 w-14 place-items-center overflow-hidden rounded-xl border-2 border-[var(--panel,#fff)] bg-violet-600 text-lg font-black text-white shadow-lg">
          {guild.emblem ? <img src={guild.emblem} alt={`${guild.name} emblem`} className="h-full w-full object-cover" /> : guild.name.slice(0, 1).toUpperCase()}
        </div>
        {guild.official && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Official</span>}
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-7">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-black leading-tight">{guild.name}</h3>
          <span className="shrink-0 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700">{guild.category}</span>
        </div>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 opacity-80">{guild.description || guild.rules || 'A new INKREALM guild.'}</p>
        <div className="mt-3 flex items-center justify-between gap-2 text-xs font-bold opacity-75">
          <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {guild.memberCount} member{guild.memberCount === 1 ? '' : 's'}</span>
          {guild.membership?.status === 'Active' && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700">Joined</span>}
          {guild.status && guild.status !== 'Active' && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-700">{guild.status}</span>}
        </div>
        <button type="button" onClick={() => onOpen(guild.id)} className="mt-3 w-full rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-extrabold text-white">
          {guild.membership?.status === 'Active' ? 'View guild' : 'View & Join'}
        </button>
      </div>
    </article>
  );
}

export default function GuildHallPanel({ user, onOpenProfile }: { user: any; onOpenProfile?: (userId: string) => void }) {
  const [list, setList] = useState<GuildList | null>(null);
  const [detail, setDetail] = useState<GuildDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof getGuildCreationQuote>> | null>(null);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<(typeof CATEGORIES)[number]>('General');
  const [newDescription, setNewDescription] = useState('');
  const [newRules, setNewRules] = useState('');
  const [requestKey] = useState(() => `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  // Join flow
  const [joining, setJoining] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Feed
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCategory, setPostCategory] = useState('Guild Discussion');
  const [postImage, setPostImage] = useState('');
  const [replies, setReplies] = useState<Record<string, { id: string; content: string; author: string; createdAt: string; authorId: string }[]>>({});
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'feed' | 'members' | 'about' | 'reports' | 'settings'>('feed');
  const [guildSearch, setGuildSearch] = useState('');
  const { upload, isUploading } = useUpload();

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      setList(await listGuildHallGuilds());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Guild Hall could not load.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (guildId: string, searchTerm = guildSearch) => {
    setLoading(true);
    setError('');
    try {
      const d = await getGuildHall({ data: { guildId, search: searchTerm || undefined } });
      setDetail(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That guild could not load.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadList(); }, [user?.id]);

  useEffect(() => {
    if (!showCreate || !user) return;
    getGuildCreationQuote().then(setQuote).catch(() => setQuote(null));
  }, [showCreate, user?.id]);

  const guilds = list?.guilds ?? [];
  const categories = useMemo(() => ['All', ...new Set(guilds.map(g => g.category))], [guilds]);
  const filtered = guilds.filter(g => (category === 'All' || g.category === category) && (!query.trim() || (g.name + ' ' + g.description + ' ' + g.category).toLowerCase().includes(query.trim().toLowerCase())));

  const openGuild = (id: string) => { setDetail(null); setTab('feed'); setOpenPost(null); void loadDetail(id); };

  const join = async (guild: GuildCardGuild) => {
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const questions = INTEREST_QUESTIONS[guild.category] ?? INTEREST_QUESTIONS.General;
      if (!joining) { setJoining(true); return; }
      const answerList = questions.map(q => ({ question: q, answer: (answers[q] ?? '').trim() })).filter(a => a.answer);
      await joinGuild({ data: { guildId: guild.id, answers: answerList, preferences: { notifications: true, genres: [guild.category] } } });
      setJoining(false); setAnswers({});
      setMessage(`You joined ${guild.name}. Welcome to the guild!`);
      await loadDetail(guild.id);
      await loadList();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not join this guild.');
    } finally { setBusy(false); }
  };

  const leave = async (guildId: string) => {
    if (!window.confirm('Leave this guild? You can rejoin later unless you are its creator.')) return;
    setBusy(true); setMessage('');
    try {
      await leaveGuild({ data: { guildId } });
      setMessage('You left the guild.');
      await loadDetail(guildId);
      await loadList();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not leave this guild.'); }
    finally { setBusy(false); }
  };

  const createGuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const result = await createMemberGuild({ data: { name: newName, category: newCategory, description: newDescription, rules: newRules, requestKey } });
      setShowCreate(false);
      setMessage(result.idempotentReplay ? 'Your guild was already created — no additional InkDrops were charged.' : `Guild created! ${result.charged} InkDrops were deducted. Your balance is now ${result.balance} InkDrops.`);
      setNewName(''); setNewDescription(''); setNewRules('');
      await loadList();
      if (result.guildId) void loadDetail(result.guildId);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not create the guild.'); }
    finally { setBusy(false); }
  };

  const submitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.found) return;
    setBusy(true); setMessage('');
    try {
      await createGuildFeedPost({ data: { guildId: detail.guild.id, title: postTitle, content: postContent, category: postCategory as any, image: postImage || '' } });
      setPostTitle(''); setPostContent(''); setPostImage('');
      await loadDetail(detail.guild.id);
      setMessage('Post published in the guild feed.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not publish this post.'); }
    finally { setBusy(false); }
  };

  const loadReplies = async (postId: string) => {
    if (openPost === postId) { setOpenPost(null); return; }
    setOpenPost(postId);
    try {
      const r = await listGuildFeedReplies({ data: { postId } });
      setReplies(prev => ({ ...prev, [postId]: r.replies }));
    } catch { /* ignore */ }
  };

  const postReply = async (postId: string) => {
    const text = (replyText[postId] ?? '').trim();
    if (!text) return;
    setBusy(true);
    try {
      await createGuildFeedReply({ data: { postId, content: text } });
      setReplyText(prev => ({ ...prev, [postId]: '' }));
      const r = await listGuildFeedReplies({ data: { postId } });
      setReplies(prev => ({ ...prev, [postId]: r.replies }));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Reply could not be saved.'); }
    finally { setBusy(false); }
  };

  const react = async (postId: string) => {
    if (!user) { loginWithRedirect(); return; }
    try { await reactToGuildContent({ data: { targetId: postId, targetType: 'Post', reaction: 'Like' } }); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Reaction needs the schema sync.'); }
  };

  const pin = async (postId: string, pinned: boolean) => {
    if (!detail?.found) return;
    try { await updateGuildFeedPost({ data: { postId, pinned: !pinned } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update pin.'); }
  };

  const removePost = async (postId: string) => {
    if (!window.confirm('Delete this post permanently?')) return;
    if (!detail?.found) return;
    try { await deleteGuildFeedPost({ data: { postId } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not delete the post.'); }
  };

  const report = async (targetId: string, targetType: 'Guild' | 'Guild Post' | 'Guild Reply') => {
    if (!user) { loginWithRedirect(); return; }
    const description = window.prompt('Describe the problem for moderators:');
    if (!description || description.trim().length < 5) return;
    if (!detail?.found) return;
    try { await reportGuildContent({ data: { guildId: detail.guild.id, targetId, targetType, category: 'Other', description } }); setMessage('Report submitted to moderators.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not submit report.'); }
  };

  const saveGuildSettings = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detail?.found) return;
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await updateGuildSettings({ data: {
        guildId: detail.guild.id,
        name: String(fd.get('name') ?? ''),
        category: String(fd.get('category') ?? 'General') as any,
        description: String(fd.get('description') ?? ''),
        rules: String(fd.get('rules') ?? ''),
      } });
      setMessage('Guild settings saved.');
      await loadDetail(detail.guild.id);
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  };

  const manageMember = async (membershipId: string, action: 'Suspend' | 'Restore' | 'Remove' | 'MakeModerator' | 'RemoveModerator' | 'MakeLeader') => {
    if (!detail?.found) return;
    setBusy(true);
    try { await manageGuildMember({ data: { guildId: detail.guild.id, membershipId, action } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update member.'); }
    finally { setBusy(false); }
  };

  const resolveReport = async (reportId: string, action: 'Resolve' | 'Dismiss', hideTarget: boolean) => {
    if (!detail?.found) return;
    setBusy(true);
    try { await adminResolveGuildReport({ data: { guildId: detail.guild.id, reportId, action, hideTarget } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update report.'); }
    finally { setBusy(false); }
  };

  // ---- detail view ----
  if (detail) {
    if (!detail.found) {
      return (
        <section className="rounded-2xl border border-[var(--line,#d8cbb6)] p-6">
          <button onClick={() => { setDetail(null); void loadList(); }} className="text-sm font-bold text-violet-700">← Back to Guild Hall</button>
          <p className="mt-4 text-sm opacity-80">{detail.message || 'This guild is not available yet.'}</p>
        </section>
      );
    }
    const g = detail.guild;
    const isMember = detail.viewer.membership?.status === 'Active';
    const canPost = detail.viewer.canPost;
    return (
      <section className="space-y-5">
        <div className="overflow-hidden rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)]">
          <div className="relative h-36 bg-gradient-to-r from-[#2a1f52] via-[#5D3FD3] to-[#9b7bff] sm:h-48">
            {g.banner && <img src={g.banner} alt={`${g.name} banner`} className="h-full w-full object-cover" />}
            <button onClick={() => { setDetail(null); void loadList(); }} className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-white"><ArrowLeft size={14} aria-hidden /> All guilds</button>
          </div>
          <div className="px-4 pb-5 sm:px-6">
            <div className="-mt-8 flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-end gap-3">
                <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-2xl border-4 border-[var(--panel,#fff)] bg-violet-600 text-2xl font-black text-white shadow-lg">
                  {g.emblem ? <img src={g.emblem} alt={`${g.name} emblem`} className="h-full w-full object-cover" /> : g.name.slice(0, 1)}
                </div>
                <div className="pb-1">
                  <h1 className="text-2xl font-black sm:text-3xl">{g.name}</h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold opacity-80">
                    <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-violet-700">{g.category}</span>
                    <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden /> {g.memberCount} members</span>
                    {g.status !== 'Active' && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-700">{g.status}</span>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!isMember ? (
                  <button disabled={busy || !detail.canJoin} onClick={() => void join(g)} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{joining ? 'Answer interest questions below' : 'Join guild'}</button>
                ) : (
                  <button disabled={busy} onClick={() => void leave(g.id)} className="rounded-xl border px-4 py-2.5 text-sm font-extrabold disabled:opacity-50">Leave guild</button>
                )}
                {user && <button onClick={() => void report(g.id, 'Guild')} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-bold"><Flag size={13} aria-hidden /> Report</button>}
              </div>
            </div>

            <p className="mt-4 whitespace-pre-wrap text-sm leading-6">{g.description}</p>
            {g.rules && <details className="mt-3 rounded-xl border border-[var(--line,#d8cbb6)] p-3"><summary className="cursor-pointer text-sm font-black">Guild rules</summary><p className="mt-2 whitespace-pre-wrap text-sm leading-6 opacity-85">{g.rules}</p></details>}

            {message && <p role="status" className="mt-3 rounded-xl bg-violet-500/10 px-3 py-2 text-sm font-bold text-violet-700">{message}</p>}

            {joining && !isMember && (
              <form onSubmit={e => { e.preventDefault(); void join(g); }} className="mt-4 space-y-3 rounded-2xl border border-violet-400 p-4">
                <h3 className="text-sm font-black">Tell the guild a bit about your interests</h3>
                {(INTEREST_QUESTIONS[g.category] ?? INTEREST_QUESTIONS.General).map(q => (
                  <label key={q} className="block text-sm font-semibold">{q}
                    <input value={answers[q] ?? ''} onChange={e => setAnswers(a => ({ ...a, [q]: e.target.value }))} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" placeholder="Your answer (optional)" />
                  </label>
                ))}
                <div className="flex gap-2">
                  <button disabled={busy || !user} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Joining…' : 'Join and enter guild'}</button>
                  <button type="button" onClick={() => setJoining(false)} className="rounded-xl border px-4 py-2.5 text-sm font-bold">Cancel</button>
                </div>
              </form>
            )}

            <div className="mt-5 flex gap-1 overflow-x-auto border-b border-[var(--line,#d8cbb6)] pb-px">
              {([['feed', 'Feed'], ['members', `Members (${detail.members.length})`], ['about', 'About & Featured'], ...(detail.viewer.isModerator || detail.viewer.isSupervisor ? [['reports', `Reports (${detail.reports.length})`] as [string, string]] : []), ...(detail.viewer.isAdmin ? [['settings', 'Guild admin'] as [string, string]] : [])] as [string, string][]).map(([key, label]) => (
                <button key={key} onClick={() => setTab(key as any)} className={`shrink-0 rounded-t-lg px-3 py-2 text-xs font-extrabold sm:text-sm ${tab === key ? 'border-b-2 border-violet-600 text-violet-700' : 'opacity-70'}`}>{label}</button>
              ))}
            </div>
          </div>
        </div>

        {tab === 'feed' && (
          <div className="space-y-4">
            {canPost && (
              <form onSubmit={submitPost} className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
                <h3 className="text-sm font-black">Share with the guild</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_190px]">
                  <input required minLength={2} maxLength={180} value={postTitle} onChange={e => setPostTitle(e.target.value)} placeholder="Post title" className="rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2.5 text-sm" />
                  <select value={postCategory} onChange={e => setPostCategory(e.target.value)} className="rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2.5 text-sm" disabled={!detail.viewer.isModerator}>
                    {['Guild Discussion', 'Guild Question', ...(detail.viewer.isModerator ? ['Guild Announcement', 'Guild Event', 'Featured Story'] : [])].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <textarea required minLength={1} maxLength={8000} rows={3} value={postContent} onChange={e => setPostContent(e.target.value)} placeholder="Write your post…" className="mt-2 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2.5 text-sm" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold">
                    {isUploading ? 'Uploading…' : postImage ? 'Image attached' : 'Attach image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={isUploading} onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { setMessage('Images must be 5 MB or smaller.'); return; } try { const r = await upload(f); setPostImage(r.url); } catch { setMessage('Could not upload the image.'); } }} />
                  </label>
                  {postImage && <button type="button" onClick={() => setPostImage('')} className="text-xs font-bold underline">Remove image</button>}
                  <button disabled={busy || isUploading || !postTitle.trim() || !postContent.trim()} className="ml-auto rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Publishing…' : 'Publish post'}</button>
                </div>
              </form>
            )}
            {!canPost && !isMember && <p className="rounded-xl border border-dashed p-4 text-sm opacity-80">Join this guild to post, reply and react in its feed.</p>}
            {detail.feed.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-8 text-center"><h3 className="font-black">No posts yet</h3><p className="mt-1 text-sm opacity-70">{canPost ? 'Be the first to publish in this guild.' : 'Join the guild to start the conversation.'}</p></div>
            ) : detail.feed.map(p => (
              <article key={p.id} className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {p.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-700"><Pin size={11} aria-hidden /> Pinned</span>}
                      <h3 className="text-base font-black">{p.title}</h3>
                      <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700">{p.category}</span>
                    </div>
                    <p className="mt-1 text-xs opacity-70">
                      By {p.author} {p.authorMemberId ? <button onClick={() => onOpenProfile?.(p.authorId)} className="align-middle"><MemberIdChip memberId={p.authorMemberId} size="sm" /></button> : null} · {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.canModerate && <button onClick={() => void pin(p.id, p.pinned)} title={p.pinned ? 'Unpin post' : 'Pin post'} className="rounded-lg border p-1.5">{p.pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}</button>}
                    {(p.canEdit || p.canModerate) && <button onClick={() => void removePost(p.id)} title="Delete post" className="rounded-lg border p-1.5 text-rose-600"><Trash2 size={14} aria-hidden /></button>}
                  </div>
                </div>
                {p.image && <img src={p.image} alt="" className="mt-3 max-h-80 w-full rounded-xl object-cover" />}
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{p.content}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button onClick={() => void react(p.id)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold">♥ React</button>
                  <button onClick={() => void loadReplies(p.id)} className="rounded-lg border px-3 py-1.5 text-xs font-bold">{openPost === p.id ? 'Hide replies' : 'Comment / reply'}</button>
                  {user && (isMember || detail.viewer.isModerator) && <button onClick={() => void report(p.id, 'Guild Post')} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold"><Flag size={12} aria-hidden /> Report</button>}
                </div>
                {openPost === p.id && (
                  <div className="mt-3 border-t border-[var(--line,#d8cbb6)] pt-3">
                    <div className="space-y-2">
                      {(replies[p.id] ?? []).map(r => (
                        <div key={r.id} className="rounded-xl bg-black/5 p-3">
                          <div className="text-xs font-bold opacity-75">{r.author}</div>
                          <p className="mt-1 whitespace-pre-wrap text-sm">{r.content}</p>
                        </div>
                      ))}
                      {!(replies[p.id]?.length) && <p className="text-sm opacity-70">No replies yet. Start the conversation.</p>}
                    </div>
                    {isMember && (
                      <>
                        <textarea rows={2} maxLength={4000} value={replyText[p.id] ?? ''} onChange={e => setReplyText(prev => ({ ...prev, [p.id]: e.target.value }))} placeholder="Write a reply…" className="mt-2 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" />
                        <button disabled={busy || !(replyText[p.id] ?? '').trim()} onClick={() => void postReply(p.id)} className="mt-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50">Post reply</button>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {tab === 'members' && (
          <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
            <div className="flex gap-2">
              <input value={guildSearch} onChange={e => setGuildSearch(e.target.value)} placeholder="Search posts in this guild…" className="flex-1 rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" />
              <button onClick={() => void loadDetail(g.id, guildSearch)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-bold"><Search size={14} aria-hidden /> Search</button>
            </div>
            <h3 className="mt-4 text-sm font-black uppercase tracking-wider opacity-70">Member directory</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {detail.members.map(m => (
                <div key={m.id} className="flex items-center gap-3 rounded-xl border border-[var(--line,#d8cbb6)] p-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-violet-100 text-sm font-black text-violet-700">{m.image ? <img src={m.image} alt="" className="h-full w-full object-cover" /> : m.name.slice(0, 1)}</div>
                  <div className="min-w-0 flex-1">
                    <button onClick={() => onOpenProfile?.(m.userId)} className="block truncate text-sm font-black hover:underline">{m.name}</button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">{m.memberId && <MemberIdChip memberId={m.memberId} size="sm" />}{m.role !== 'Member' && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold text-violet-700">{m.isModerator ? 'Moderator' : m.role}</span>}</div>
                  </div>
                  {detail.viewer.isAdmin && m.userId !== g.creatorUserId && (
                    <div className="flex flex-col gap-1">
                      {m.role === 'Moderator' ? <button onClick={() => void manageMember(m.id, 'RemoveModerator')} className="rounded border px-2 py-1 text-[10px] font-bold">Dismiss mod</button> : <button onClick={() => void manageMember(m.id, 'MakeModerator')} className="rounded border px-2 py-1 text-[10px] font-bold">Make mod</button>}
                      <button onClick={() => void manageMember(m.id, 'Remove')} className="rounded border px-2 py-1 text-[10px] font-bold text-rose-600">Remove</button>
                    </div>
                  )}
                </div>
              ))}
              {!detail.members.length && <p className="text-sm opacity-70">No members yet.</p>}
            </div>
          </div>
        )}

        {tab === 'about' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
              <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Guild moderators</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {g.moderators.length ? g.moderators.map(m => <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold"><UserCog size={12} aria-hidden /> {m.name} {m.memberId && <span className="font-mono opacity-70">{m.memberId}</span>}</span>) : <p className="text-sm opacity-70">No moderators assigned yet.</p>}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border p-3"><div className="text-[11px] font-black uppercase opacity-60">Members</div><div className="text-2xl font-black">{g.stats.members}</div></div>
                <div className="rounded-xl border p-3"><div className="text-[11px] font-black uppercase opacity-60">Posts</div><div className="text-2xl font-black">{g.stats.posts}</div></div>
                <div className="rounded-xl border p-3"><div className="text-[11px] font-black uppercase opacity-60">Events</div><div className="text-2xl font-black">{g.stats.events}</div></div>
                <div className="rounded-xl border p-3"><div className="text-[11px] font-black uppercase opacity-60">Active 7 days</div><div className="text-2xl font-black">{g.stats.activeLast7Days}</div></div>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
              <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Featured stories from this guild’s genre</h3>
              {detail.featuredStories.length ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {detail.featuredStories.map(s => (
                    <article key={s.id} className="rounded-xl border border-[var(--line,#d8cbb6)] p-3">
                      <div className="h-24 rounded-lg bg-violet-500/10">{s.cover && <img src={s.cover} alt="" className="h-full w-full rounded-lg object-cover" />}</div>
                      <h4 className="mt-2 truncate text-sm font-black">{s.title}</h4>
                      <p className="text-xs opacity-70">{s.author} · {s.opens} opens</p>
                    </article>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm opacity-70">No featured stories yet.</p>}
            </div>
            {detail.sections.announcements.length > 0 && (
              <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-black uppercase tracking-wider opacity-70"><Megaphone size={14} aria-hidden /> Guild announcements</h3>
                <div className="mt-2 space-y-2">{detail.sections.announcements.map(p => <article key={p.id} className="rounded-xl border p-3"><h4 className="text-sm font-black">{p.title}</h4><p className="mt-1 whitespace-pre-wrap text-sm opacity-85">{p.content}</p></article>)}</div>
              </div>
            )}
          </div>
        )}

        {tab === 'reports' && (detail.viewer.isModerator || detail.viewer.isSupervisor) && (
          <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-black uppercase tracking-wider opacity-70"><ShieldAlert size={14} aria-hidden /> Reported content</h3>
            {detail.reports.length ? <div className="mt-3 space-y-2">{detail.reports.map(r => (
              <article key={r.id} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-black">{r.reference} · {r.category}</span><span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700">{r.status}</span></div>
                <p className="mt-1 whitespace-pre-wrap text-sm opacity-85">{r.description}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button disabled={busy} onClick={() => void resolveReport(r.id, 'Resolve', true)} className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-extrabold text-white">Resolve & hide content</button>
                  <button disabled={busy} onClick={() => void resolveReport(r.id, 'Resolve', false)} className="rounded-lg border px-3 py-1.5 text-xs font-bold">Resolve</button>
                  <button disabled={busy} onClick={() => void resolveReport(r.id, 'Dismiss', false)} className="rounded-lg border px-3 py-1.5 text-xs font-bold">Dismiss</button>
                </div>
              </article>
            ))}</div> : <p className="mt-2 text-sm opacity-70">No open reports for this guild.</p>}
          </div>
        )}

        {tab === 'settings' && detail.viewer.isAdmin && (
          <form onSubmit={saveGuildSettings} className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-4">
            <h3 className="text-sm font-black uppercase tracking-wider opacity-70">Guild admin</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Guild name<input name="name" defaultValue={g.name} minLength={3} maxLength={80} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" /></label>
              <label className="block text-sm font-semibold">Category<select name="category" defaultValue={g.category} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm">{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            </div>
            <label className="mt-3 block text-sm font-semibold">Description<textarea name="description" defaultValue={g.description} rows={3} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" /></label>
            <label className="mt-3 block text-sm font-semibold">Rules<textarea name="rules" defaultValue={g.rules} rows={3} className="mt-3 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" /></label>
            <button disabled={busy} className="mt-3 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save guild settings'}</button>
          </form>
        )}
      </section>
    );
  }

  // ---- landing view ----
  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-[var(--line,#d8cbb6)] bg-[var(--panel,#fff)] p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-widest opacity-60">Community · Guild Hall</p>
            <h1 className="mt-1 text-3xl font-black">Guild Hall</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 opacity-80">Join guilds that match your favourite genres. Meet readers, share theories, join events and discover stories together. You can join as many guilds as you like.</p>
          </div>
          <button onClick={() => { if (!user) loginWithRedirect(); else setShowCreate(v => !v); }} className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-extrabold text-white"><Plus size={16} aria-hidden /> Create your guild</button>
        </div>
        {message && <p role="status" className="mt-3 rounded-xl bg-violet-500/10 px-3 py-2 text-sm font-bold text-violet-700">{message}</p>}

        {showCreate && (
          <form onSubmit={createGuild} className="mt-4 space-y-3 rounded-2xl border border-violet-400 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black">Create your guild</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-xs font-bold underline">Close</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-800">
              <Coins size={14} aria-hidden />
              <span>Costs {quote?.cost ?? 10} InkDrops</span>
              <span>·</span>
              <span>Your balance: {quote ? `${quote.balance} InkDrops` : 'checking…'}</span>
            </div>
            {quote && !quote.canAfford && <p role="alert" className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-bold text-amber-800">{quote.message}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Guild name<input value={newName} onChange={e => setNewName(e.target.value)} minLength={3} maxLength={80} required className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" placeholder="e.g. Cozy Fantasy Corner" /></label>
              <label className="block text-sm font-semibold">Category<select value={newCategory} onChange={e => setNewCategory(e.target.value as any)} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm">{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            </div>
            <label className="block text-sm font-semibold">Description<textarea value={newDescription} onChange={e => setNewDescription(e.target.value)} minLength={10} maxLength={2000} rows={3} required className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" /></label>
            <label className="block text-sm font-semibold">Rules (optional)<textarea value={newRules} onChange={e => setNewRules(e.target.value)} maxLength={4000} rows={2} className="mt-1 w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent px-3 py-2 text-sm" /></label>
            <button disabled={busy || !quote?.canAfford || !newName.trim() || newDescription.trim().length < 10} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-40">{busy ? 'Creating…' : `Create guild · ${quote?.cost ?? 10} InkDrops`}</button>
            <p className="text-xs opacity-70">The cost is verified and deducted once on the server, never below zero, and recorded in your InkDrops ledger. Joining existing guilds is always free.</p>
          </form>
        )}
      </div>

      {list && !list.synced && (
        <div className="rounded-2xl border border-amber-400 bg-amber-500/10 p-4 text-sm font-semibold text-amber-900">
          <p className="font-black">Guild Hall tables need the schema sync</p>
          <p className="mt-1">{list.message}</p>
          <p className="mt-1">The eight official guilds are listed below as a preview. Joining, posting and creating guilds unlock the moment the schema is synced.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-50" aria-hidden />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search guilds…" className="w-full rounded-xl border border-[var(--line,#d8cbb6)] bg-transparent py-2.5 pl-9 pr-3 text-sm" />
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {categories.map(c => <button key={c} onClick={() => setCategory(c)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${category === c ? 'bg-violet-600 text-white' : 'border border-[var(--line,#d8cbb6)]'}`}>{c}</button>)}
        </div>
      </div>

      {loading ? <div className="p-8 text-center"><Loader2 className="mx-auto animate-spin" aria-label="Loading guilds" /></div>
        : error ? <p role="alert" className="rounded-xl bg-rose-500/10 p-4 text-sm font-bold text-rose-700">{error}</p>
        : filtered.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{filtered.map(g => <GuildCard key={g.id} guild={g} onOpen={openGuild} />)}</div>
        : <div className="rounded-2xl border border-dashed p-8 text-center"><h3 className="font-black">No guilds match</h3><p className="mt-1 text-sm opacity-70">Try another search or create the first guild for this category.</p></div>}
    </section>
  );
}
