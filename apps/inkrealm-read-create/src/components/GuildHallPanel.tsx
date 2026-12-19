import { useEffect, useMemo, useRef, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { useUpload } from 'zitejs/upload';
import { ArrowLeft, Flag, Flame, Loader2, Lock, Megaphone, MessageCircle, Pin, PinOff, Plus, ScrollText, Search, Send, ShieldAlert, Trash2, UserCog, Users } from 'lucide-react';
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
  updateGuildSettings,
  adminResolveGuildReport,
} from '../lib/guild.functions';
import { MemberIdChip } from './MemberProfilePanel';

// INKREALM Inkwells — the community rebuilt around the inkwell metaphor for
// novel culture: the Margin where readers talk, flyleaf notices and
// marginalia threads. NOT a social-group feed. Server contracts (guild
// tables, role values, post categories) are untouched for zite sync safety;
// only the experience changes.

type GuildList = Awaited<ReturnType<typeof listGuildHallGuilds>>;
type GuildDetail = Awaited<ReturnType<typeof getGuildHall>>;

const CATEGORIES = ['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General'] as const;
const INTEREST_QUESTIONS: Record<string, string[]> = {
  Fantasy: ['Which fantasy subgenres do you read most?', 'Do you write fantasy?', 'What brings you to this Inkwell?'],
  'Science Fiction': ['Which sci-fi subgenres interest you?', 'Hard or soft science fiction?', 'What draws you here?'],
  Romance: ['Which romance subgenres do you love?', 'Slow burn or fast burn?', 'What are you hoping to find?'],
  'Mystery & Detective': ['Cozy mysteries or dark thrillers?', 'Reader or writer?', 'Favourite mystery trope?'],
  Horror: ['What kind of horror unsettles you most?', 'Do you write horror?', 'Content preferences?'],
  'Action & Adventure': ['What adventure excites you most?', 'Survival or espionage?', 'What will you contribute?'],
  'Historical Fiction': ['Which eras fascinate you?', 'How strict on accuracy?', 'Do you write historical fiction?'],
  'Cultivation & Martial Arts': ['Cultivation or wuxia?', 'Favourite power systems?', 'Reading, writing or both?'],
  General: ['What genres do you read most?', 'Do you write?', 'What brings you to this Inkwell?'],
};

// Server-side post categories keep their exact stored values; only the labels
// become Inkwell language.
const POST_CATEGORY_LABELS: Record<string, string> = {
  'Guild Discussion': 'Quick note',
  'Guild Question': 'Ask the Inkfolk',
  'Guild Announcement': 'Inkkeeper note',
  'Guild Event': 'Inkwell gathering',
  'Featured Story': 'Story in focus',
};
const CHAT_CATEGORY = 'Guild Discussion';

const woodBg = 'bg-gradient-to-br from-[#2b1a0e] via-[#3a2413] to-[#241407]';
const goldRing = 'border-[#d9a34c]/60';

function InkwellGlyph({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden fill="none">
      <path d="M16 36 h32 l-3.5 16 a6 6 0 0 1 -5.9 5 h-13.2 a6 6 0 0 1 -5.9 -5 z" fill="#57381d" stroke="#d9a34c" strokeWidth="1.6" />
      <ellipse cx="32" cy="36" rx="16" ry="4.4" fill="#2e2a66" stroke="#d9a34c" strokeWidth="1.4" />
      <ellipse cx="32" cy="36" rx="10" ry="2.4" fill="none" stroke="#8f86d8" strokeWidth="0.9" opacity="0.7" />
      <path d="M40 8 L28.5 32.5" stroke="#f2cf87" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M40 8 c7 1 11.5 6 11 12.5 c-4.2 -1.4 -7.6 -3.2 -10 -6.5 c1.8 4.8 2.1 8.6 1 12.6 c-3.2 -3.3 -5 -7.2 -6.2 -11.6 c0.5 -3.2 2 -5.7 4.2 -7z" fill="#f2cf87" stroke="#b3802f" strokeWidth="0.9" />
      <path d="M28.5 32.5 l2 2.8 l-3.8 1.1 z" fill="#f2cf87" stroke="#b3802f" strokeWidth="0.7" />
      <circle cx="24" cy="30.5" r="1.5" fill="#2e2a66" />
    </svg>
  );
}

type InkwellCardGuild = { id: string; name: string; category: string; description?: string; rules?: string; banner?: string; emblem?: string; official?: boolean; status?: string; memberCount: number; membership?: { role: string; status: string } | null; placeholder?: boolean };

function InkwellCard({ guild, onOpen }: { guild: InkwellCardGuild; onOpen: (id: string) => void }) {
  const joined = guild.membership?.status === 'Active';
  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl border ${goldRing} shadow-[0_10px_30px_rgba(30,16,5,0.35)]`}>
      <div className={`relative h-28 w-full ${woodBg}`}>
        {guild.banner && <img src={guild.banner} alt={`${guild.name} banner`} className="h-full w-full object-cover opacity-80" />}
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#1c0f05] to-transparent" />
        <div className={`absolute -bottom-5 left-4 grid h-14 w-14 place-items-center overflow-hidden rounded-xl border-2 border-[#f7ecd7] bg-[#57381d] text-lg font-black text-[#f7ecd7] shadow-lg`}>
          {guild.emblem ? <img src={guild.emblem} alt={`${guild.name} emblem`} className="h-full w-full object-cover" /> : guild.name.slice(0, 1).toUpperCase()}
        </div>
        {guild.official && <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#d9a34c] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#241407]"><Flame size={10} aria-hidden /> Chartered</span>}
        {guild.placeholder && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#f7ecd7]">Opening soon</span>}
      </div>
      <div className={`flex flex-1 flex-col bg-[#f7ecd7] px-4 pb-4 pt-7 text-[#2c1a0b]`}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-black leading-tight">{guild.name}</h3>
          <span className="shrink-0 rounded-full bg-[#d9a34c]/25 px-2 py-0.5 text-[11px] font-bold text-[#6b4312]">{guild.category}</span>
        </div>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-[#4b331c]">{guild.description || guild.rules || 'A new Inkwell waiting to be discovered.'}</p>
        <div className="mt-3 flex items-center justify-between gap-2 text-xs font-bold text-[#6b4312]">
          <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {guild.memberCount} inkfolk</span>
          {joined && <span className="rounded-full bg-[#5e7248]/20 px-2 py-0.5 text-[#3f5230]">You are in</span>}
          {guild.status && guild.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[#a3442c]">{guild.status}</span>}
        </div>
        <button type="button" onClick={() => onOpen(guild.id)} className="mt-3 w-full rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7] transition hover:bg-[#57381d]">
          {guild.placeholder ? 'View circle' : joined ? 'Enter the Inkwell' : 'View & dip in'}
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
  // The Bar (chat) and table talk
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCategory, setPostCategory] = useState('Guild Discussion');
  const [postImage, setPostImage] = useState('');
  const [showTableTalk, setShowTableTalk] = useState(false);
  const [replies, setReplies] = useState<Record<string, { id: string; content: string; author: string; createdAt: string; authorId: string }[]>>({});
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'bar' | 'regulars' | 'rules' | 'backroom' | 'cellar'>('bar');
  const [guildSearch, setGuildSearch] = useState('');
  const { upload, isUploading } = useUpload();
  const chatterEndRef = useRef<HTMLDivElement>(null);

  const loadList = async () => {
    setLoading(true);
    setError('');
    try {
      setList(await listGuildHallGuilds());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The Inkwells could not load.');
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
      setError(e instanceof Error ? e.message : 'That Inkwell could not load.');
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

  // Chat flow: oldest first, newest near the composer.
  const chatter = useMemo(() => {
    const feed = detail?.found ? detail.feed : [];
    return [...feed].sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));
  }, [detail]);

  useEffect(() => {
    if (tab === 'bar') chatterEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatter.length, tab]);

  const openGuild = (id: string) => { setDetail(null); setTab('bar'); setOpenPost(null); void loadDetail(id); };

  const join = async (guild: InkwellCardGuild) => {
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const questions = INTEREST_QUESTIONS[guild.category] ?? INTEREST_QUESTIONS.General;
      if (!joining) { setJoining(true); return; }
      const answerList = questions.map(q => ({ question: q, answer: (answers[q] ?? '').trim() })).filter(a => a.answer);
      await joinGuild({ data: { guildId: guild.id, answers: answerList, preferences: { notifications: true, genres: [guild.category] } } });
      setJoining(false); setAnswers({});
      setMessage(`You dipped into ${guild.name}. Welcome, Inkfolk!`);
      await loadDetail(guild.id);
      await loadList();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not dip in here.');
    } finally { setBusy(false); }
  };

  const leave = async (guildId: string) => {
    if (!window.confirm('Step out of this Inkwell? You can dip in again later unless you are its Inkkeeper.')) return;
    setBusy(true); setMessage('');
    try {
      await leaveGuild({ data: { guildId } });
      setMessage('You stepped out of the Inkwell.');
      await loadDetail(guildId);
      await loadList();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not leave the Inkwell.'); }
    finally { setBusy(false); }
  };

  const createGuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const result = await createMemberGuild({ data: { name: newName, category: newCategory, description: newDescription, rules: newRules, requestKey } });
      setShowCreate(false);
      setMessage(result.idempotentReplay ? 'Your Inkwell was already opened — no additional InkDrops were charged.' : `Inkwell opened! ${result.charged} InkDrops were deducted. Your balance is now ${result.balance} InkDrops.`);
      setNewName(''); setNewDescription(''); setNewRules('');
      await loadList();
      if (result.guildId) void loadDetail(result.guildId);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not open the Inkwell.'); }
    finally { setBusy(false); }
  };

  const submitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.found) return;
    setBusy(true); setMessage('');
    try {
      // Quick chatter keeps a derived title (the server requires one); table
      // talk uses the author's own title.
      const content = postContent.trim();
      const derived = (postTitle.trim() || content.slice(0, 60) || 'Chatter').slice(0, 180);
      await createGuildFeedPost({ data: { guildId: detail.guild.id, title: derived.length >= 2 ? derived : 'Chatter', content, category: postCategory as any, image: postImage || '' } });
      setPostTitle(''); setPostContent(''); setPostImage(''); setShowTableTalk(false);
      await loadDetail(detail.guild.id);
      setMessage('Your words are in the margin.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not write that in the margin.'); }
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
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Your answer could not be saved.'); }
    finally { setBusy(false); }
  };

  const react = async (postId: string) => {
    if (!user) { loginWithRedirect(); return; }
    try { await reactToGuildContent({ data: { targetId: postId, targetType: 'Post', reaction: 'Like' } }); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Reactions need the schema sync.'); }
  };

  const pin = async (postId: string, pinned: boolean) => {
    if (!detail?.found) return;
    try { await updateGuildFeedPost({ data: { postId, pinned: !pinned } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update the notice board.'); }
  };

  const removePost = async (postId: string) => {
    if (!window.confirm('Clear these words from the Inkwell permanently?')) return;
    if (!detail?.found) return;
    try { await deleteGuildFeedPost({ data: { postId } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not clear that.'); }
  };

  const report = async (targetId: string, targetType: 'Guild' | 'Guild Post' | 'Guild Reply') => {
    if (!user) { loginWithRedirect(); return; }
    const description = window.prompt('Tell a Scribe what went wrong:');
    if (!description || description.trim().length < 5) return;
    if (!detail?.found) return;
    try { await reportGuildContent({ data: { guildId: detail.guild.id, targetId, targetType, category: 'Other', description } }); setMessage('A Scribe has been called.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not call a Scribe.'); }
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
      setMessage('Inkwell settings saved.');
      await loadDetail(detail.guild.id);
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not save the Inkwell settings.'); }
    finally { setBusy(false); }
  };

  const manageMember = async (membershipId: string, action: 'Suspend' | 'Restore' | 'Remove' | 'MakeModerator' | 'RemoveModerator' | 'MakeLeader') => {
    if (!detail?.found) return;
    setBusy(true);
    try { await manageGuildMember({ data: { guildId: detail.guild.id, membershipId, action } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update that Inkfolk.'); }
    finally { setBusy(false); }
  };

  const resolveReport = async (reportId: string, action: 'Resolve' | 'Dismiss', hideTarget: boolean) => {
    if (!detail?.found) return;
    setBusy(true);
    try { await adminResolveGuildReport({ data: { guildId: detail.guild.id, reportId, action, hideTarget } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not settle that report.'); }
    finally { setBusy(false); }
  };

  // ---- inside the Inkwell ----
  if (detail) {
    if (!detail.found) {
      return (
        <section className="rounded-2xl border border-[#d9a34c]/50 bg-[#f7ecd7] p-6 text-[#2c1a0b]">
          <button onClick={() => { setDetail(null); void loadList(); }} className="text-sm font-bold text-[#6b4312]">← Back to the Inkwells</button>
          <p className="mt-4 text-sm opacity-80">{detail.message || 'This Inkwell is not open yet.'}</p>
        </section>
      );
    }
    const g = detail.guild;
    const isMember = detail.viewer.membership?.status === 'Active';
    const canPost = detail.viewer.canPost;
    const notices = chatter.filter(p => p.pinned);
    return (
      <section className="space-y-5">
        <div className={`overflow-hidden rounded-2xl border ${goldRing} shadow-[0_14px_40px_rgba(30,16,5,0.35)]`}>
          <div className={`relative h-36 ${woodBg} sm:h-48`}>
            {g.banner && <img src={g.banner} alt={`${g.name} banner`} className="h-full w-full object-cover opacity-80" />}
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1c0f05] to-transparent" />
            <button onClick={() => { setDetail(null); void loadList(); }} className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-[#f7ecd7]"><ArrowLeft size={14} aria-hidden /> All Inkwells</button>
            <p className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#d9a34c] px-3 py-1 text-[10px] font-black uppercase tracking-[.18em] text-[#241407]"><Flame size={11} aria-hidden /> {g.official ? 'Chartered Inkwell' : 'Inkwell'}</p>
          </div>
          <div className="bg-[#f7ecd7] px-4 pb-5 text-[#2c1a0b] sm:px-6">
            <div className="-mt-8 flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-end gap-3">
                <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-2xl border-4 border-[#f7ecd7] bg-[#57381d] text-2xl font-black text-[#f7ecd7] shadow-lg">
                  {g.emblem ? <img src={g.emblem} alt={`${g.name} emblem`} className="h-full w-full object-cover" /> : g.name.slice(0, 1)}
                </div>
                <div className="pb-1">
                  <h1 className="text-2xl font-black sm:text-3xl">{g.name}</h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-[#6b4312]">
                    <span className="rounded-full bg-[#d9a34c]/25 px-2 py-0.5">{g.category}</span>
                    <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden /> {g.memberCount} inkfolk</span>
                    {g.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[#a3442c]">{g.status}</span>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isMember && <button onClick={() => join(g)} disabled={busy} className="rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Working…' : 'Dip in'}</button>}
                {isMember && <button onClick={() => leave(g.id)} disabled={busy} className="rounded-xl border border-[#8a6a3d] px-4 py-2.5 text-sm font-bold text-[#6b4312] disabled:opacity-50">Step out</button>}
              </div>
            </div>

            {joining && !isMember && (
              <div className="mt-4 rounded-xl border border-[#d9a34c]/60 bg-[#efe0c1] p-4">
                <h2 className="text-sm font-black">A few questions from the Inkkeeper</h2>
                {(INTEREST_QUESTIONS[g.category] ?? INTEREST_QUESTIONS.General).map(q => (
                  <label key={q} className="mt-2 block text-xs font-bold text-[#4b331c]">{q}
                    <input value={answers[q] ?? ''} onChange={e => setAnswers(a => ({ ...a, [q]: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2 text-sm" maxLength={400} />
                  </label>
                ))}
                <button onClick={() => join(g)} disabled={busy} className="mt-3 rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Dipping in…' : 'Dip in'}</button>
              </div>
            )}

            <nav aria-label="Inkwell rooms" className="mt-5 flex flex-wrap gap-2 border-b border-[#d9a34c]/40 pb-2">
              {([['bar', 'The Margin'], ['regulars', 'Inkfolk'], ['rules', 'House Rules'], ...((detail.viewer.isModerator || detail.viewer.isSupervisor) ? [['backroom', 'Back Room']] : []), ...(detail.viewer.isAdmin ? [['cellar', 'The Desk']] : [])] as const).map(([key, label]) => (
                <button key={key} onClick={() => setTab(key as any)} aria-current={tab === key ? 'page' : undefined} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${tab === key ? 'bg-[#3a2413] text-[#f7ecd7]' : 'bg-[#e5d2ac] text-[#6b4312] hover:bg-[#d9c193]'}`}>{label}</button>
              ))}
            </nav>
          </div>
        </div>

        {tab === 'bar' && (
          <div className="space-y-4">
            {notices.length > 0 && (
              <div className={`rounded-2xl border ${goldRing} bg-[#efe0c1] p-4`}>
                <h2 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[.18em] text-[#6b4312]"><Megaphone size={13} aria-hidden /> On the flyleaf</h2>
                {notices.map(p => (
                  <div key={p.id} className="mt-2 rounded-xl border border-[#d9a34c]/50 bg-[#f7ecd7] p-3">
                    <p className="text-sm font-black text-[#2c1a0b]">{p.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#4b331c]">{p.content}</p>
                  </div>
                ))}
              </div>
            )}

            {detail.feed.length === 0 ? (
              <div className={`rounded-2xl border border-dashed border-[#c8a86e] bg-[#f7ecd7]/70 p-8 text-center text-[#4b331c]`}>
                <InkwellGlyph className="mx-auto" size={44} />
                <h3 className="mt-2 font-black">The margin is quiet</h3>
                <p className="mt-1 text-sm opacity-75">{canPost ? 'Be the first to write in the margin.' : 'Dip in to join the conversation.'}</p>
              </div>
            ) : (
              <div className={`space-y-3 rounded-2xl border ${goldRing} bg-[#f7ecd7] p-4`}>
                {chatter.map(p => {
                  const meaningfulTitle = p.title && p.title !== p.content.slice(0, 60);
                  return (
                    <article key={p.id} className={meaningfulTitle || p.content.length > 280 || p.image ? 'rounded-xl border border-[#d9a34c]/50 bg-[#efe0c1] p-4' : 'rounded-xl bg-[#e5d2ac]/50 p-3'}>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#6b4312]">
                        <button onClick={() => onOpenProfile?.(p.authorId)} className="font-black text-[#2c1a0b] underline-offset-2 hover:underline">{p.author}</button>
                        {p.authorMemberId ? <MemberIdChip memberId={p.authorMemberId} size="sm" /> : null}
                        <span className="opacity-70">{p.createdAt ? new Date(p.createdAt).toLocaleString() : ''}</span>
                        <span className="rounded-full bg-[#d9a34c]/25 px-2 py-0.5">{POST_CATEGORY_LABELS[p.category] ?? p.category}</span>
                        {p.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-[#d9a34c]/40 px-2 py-0.5 text-[10px] font-black text-[#6b4312]"><Pin size={10} aria-hidden /> Notice</span>}
                      </div>
                      {meaningfulTitle && <h3 className="mt-1.5 text-base font-black text-[#2c1a0b]">{p.title}</h3>}
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-[#3a2413]">{p.content}</p>
                      {p.image && <img src={p.image} alt="" className="mt-2 max-h-80 rounded-lg border border-[#c8a86e]" loading="lazy" decoding="async" />}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <button onClick={() => react(p.id)} className="rounded-full border border-[#c8a86e] px-2.5 py-1 text-[#6b4312] hover:bg-[#d9c193]">👍 Like</button>
                        <button onClick={() => loadReplies(p.id)} className="inline-flex items-center gap-1 rounded-full border border-[#c8a86e] px-2.5 py-1 text-[#6b4312] hover:bg-[#d9c193]"><MessageCircle size={11} aria-hidden /> {openPost === p.id ? `Hide answers${(replies[p.id]?.length ?? 0) ? ` · ${replies[p.id]!.length}` : ''}` : 'Answer'}</button>
                        <button onClick={() => report(p.id, 'Guild Post')} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[#a3442c] hover:underline"><Flag size={11} aria-hidden /> Call a Scribe</button>
                        {(detail.viewer.isModerator || p.authorId === user?.id) && <button onClick={() => pin(p.id, !!p.pinned)} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[#6b4312] hover:underline">{p.pinned ? <PinOff size={11} aria-hidden /> : <Pin size={11} aria-hidden />} {p.pinned ? 'Unpin' : 'Pin to board'}</button>}
                        {(detail.viewer.isModerator || p.authorId === user?.id) && <button onClick={() => removePost(p.id)} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[#a3442c] hover:underline"><Trash2 size={11} aria-hidden /> Clear</button>}
                      </div>
                      {openPost === p.id && (
                        <div className="mt-3 space-y-2 border-l-2 border-[#d9a34c]/60 pl-3">
                          {(replies[p.id] ?? []).map(r => (
                            <div key={r.id} className="rounded-lg bg-[#f7ecd7] p-2.5">
                              <p className="text-[11px] font-bold text-[#6b4312]">{r.author} · {r.createdAt ? new Date(r.createdAt).toLocaleString() : ''}</p>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#3a2413]">{r.content}</p>
                            </div>
                          ))}
                          {(replies[p.id] ?? []).length === 0 && <p className="text-xs opacity-70">No answers yet.</p>}
                          {canPost && (
                            <div className="flex gap-2">
                              <textarea rows={2} maxLength={4000} value={replyText[p.id] ?? ''} onChange={e => setReplyText(prev => ({ ...prev, [p.id]: e.target.value }))} placeholder="Add to the thread…" className="flex-1 rounded-lg border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2 text-sm" />
                              <button onClick={() => postReply(p.id)} disabled={busy || !(replyText[p.id] ?? '').trim()} className="rounded-lg bg-[#3a2413] px-3 py-2 text-xs font-extrabold text-[#f7ecd7] disabled:opacity-50">Send</button>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                <div ref={chatterEndRef} />
              </div>
            )}

            {canPost && (
              <form onSubmit={submitPost} className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Send size={15} className="text-[#6b4312]" aria-hidden />
                  <h3 className="text-sm font-black text-[#2c1a0b]">Write in the margin</h3>
                  <button type="button" onClick={() => setShowTableTalk(v => !v)} className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#c8a86e] px-2.5 py-1 text-[11px] font-bold text-[#6b4312]"><ScrollText size={11} aria-hidden /> {showTableTalk ? 'Quick chatter' : 'Marginalia (title, topic, image)'}</button>
                </div>
                {showTableTalk && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_190px]">
                    <input maxLength={180} value={postTitle} onChange={e => setPostTitle(e.target.value)} placeholder="Marginalia title" className="rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" />
                    <select value={postCategory} onChange={e => setPostCategory(e.target.value)} className="rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" disabled={!detail.viewer.isModerator}>
                      {['Guild Discussion', 'Guild Question', ...(detail.viewer.isModerator ? ['Guild Announcement', 'Guild Event', 'Featured Story'] : [])].map(c => <option key={c} value={c}>{POST_CATEGORY_LABELS[c] ?? c}</option>)}
                    </select>
                  </div>
                )}
                <textarea required minLength={1} maxLength={8000} rows={showTableTalk ? 5 : 2} value={postContent} onChange={e => setPostContent(e.target.value)} placeholder={showTableTalk ? 'Start a thread of marginalia…' : 'A word, a thought, a cheer for tonight’s chapter…'} className="mt-2 w-full rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c8a86e] px-3 py-2 text-xs font-bold text-[#6b4312]">
                    {isUploading ? 'Uploading…' : postImage ? 'Image attached' : 'Attach image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={isUploading} onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { setMessage('Images must be 5 MB or smaller.'); return; } try { const r = await upload(f); setPostImage(r.url); } catch { setMessage('Could not upload the image.'); } }} />
                  </label>
                  {postImage && <button type="button" onClick={() => setPostImage('')} className="text-xs font-bold underline text-[#6b4312]">Remove image</button>}
                  <button disabled={busy || isUploading || !postContent.trim()} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50"><Send size={14} aria-hidden /> {busy ? 'Sending…' : 'Write'}</button>
                </div>
              </form>
            )}
            {!canPost && !isMember && <p className="rounded-xl border border-dashed border-[#c8a86e] bg-[#f7ecd7]/70 p-4 text-sm text-[#4b331c]">Dip in to write, answer and react in the margin.</p>}
            {message && <p role="status" className="rounded-xl border border-[#d9a34c]/60 bg-[#efe0c1] p-3 text-sm font-bold text-[#6b4312]">{message}</p>}
          </div>
        )}

        {tab === 'regulars' && (
          <div className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-4 text-[#2c1a0b]`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-black"><Users size={15} aria-hidden /> The Inkfolk</h2>
              <input value={guildSearch} onChange={e => setGuildSearch(e.target.value)} placeholder="Find a reader…" className="rounded-lg border border-[#c8a86e] bg-transparent px-3 py-1.5 text-xs" />
            </div>
            <div className="mt-3 space-y-2">
              {(detail.members ?? []).filter(m => !guildSearch.trim() || (m.name ?? '').toLowerCase().includes(guildSearch.trim().toLowerCase())).map(m => (
                <div key={m.membershipId ?? m.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d9a34c]/40 bg-[#efe0c1] p-3">
                  <div className="min-w-0">
                    <button onClick={() => onOpenProfile?.(m.userId)} className="truncate text-sm font-black underline-offset-2 hover:underline">{m.name}</button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      {m.memberId && <MemberIdChip memberId={m.memberId} size="sm" />}
                      <span className="rounded-full bg-[#d9a34c]/25 px-2 py-0.5 text-[10px] font-bold text-[#6b4312]">{m.role === 'Owner' ? 'Inkkeeper' : m.role === 'Admin' ? 'Scribe' : m.role === 'Moderator' ? 'Scribe' : 'Inkfolk'}</span>
                      {m.status && m.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[10px] font-bold text-[#a3442c]">{m.status}</span>}
                    </div>
                  </div>
                  {detail.viewer.isAdmin && m.role !== 'Owner' && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                      {m.status === 'Active' ? <button onClick={() => manageMember(m.membershipId!, 'Suspend')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">Suspend for now</button> : <button onClick={() => manageMember(m.membershipId!, 'Restore')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">Welcome back</button>}
                      <button onClick={() => manageMember(m.membershipId!, m.role === 'Moderator' ? 'RemoveModerator' : 'MakeModerator')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">{m.role === 'Moderator' ? 'Scribe no more' : 'Make a Scribe'}</button>
                      <button onClick={() => manageMember(m.membershipId!, 'Remove')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#a3442c]">Ask to leave</button>
                      <button onClick={() => manageMember(m.membershipId!, 'MakeLeader')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">Hand over the quill</button>
                    </div>
                  )}
                </div>
              ))}
              {(detail.members ?? []).length === 0 && <p className="py-4 text-sm opacity-70">No inkfolk found.</p>}
            </div>
          </div>
        )}

        {tab === 'rules' && (
          <div className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-5 text-[#2c1a0b]`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black"><ScrollText size={15} aria-hidden /> House rules</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#3a2413]">{g.description || 'This Inkwell has no description yet.'}</p>
            {g.rules && <>
              <h3 className="mt-5 text-xs font-black uppercase tracking-[.18em] text-[#6b4312]">Pinned on the flyleaf</h3>
              <p className="mt-2 whitespace-pre-wrap rounded-xl border border-[#d9a34c]/50 bg-[#efe0c1] p-4 text-sm leading-7 text-[#3a2413]">{g.rules}</p>
            </>}
          </div>
        )}

        {tab === 'backroom' && (detail.viewer.isModerator || detail.viewer.isSupervisor) && (
          <div className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-4 text-[#2c1a0b]`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black"><ShieldAlert size={15} aria-hidden /> The back room · reports</h2>
            <div className="mt-3 space-y-2">
              {(detail.reports ?? []).map(r => (
                <div key={r.id} className="rounded-xl border border-[#d9a34c]/40 bg-[#efe0c1] p-3">
                  <p className="text-xs font-bold text-[#6b4312]">{r.category} · {r.targetType} · {r.status}</p>
                  <p className="mt-1 text-sm leading-6 text-[#3a2413]">{r.description}</p>
                  {r.status === 'Open' && <div className="mt-2 flex gap-2">
                    <button onClick={() => resolveReport(r.id, 'Resolve', true)} className="rounded-lg bg-[#3a2413] px-3 py-1.5 text-xs font-bold text-[#f7ecd7]">Settle & hide</button>
                    <button onClick={() => resolveReport(r.id, 'Dismiss', false)} className="rounded-lg border border-[#c8a86e] px-3 py-1.5 text-xs font-bold text-[#6b4312]">Dismiss</button>
                  </div>}
                </div>
              ))}
              {(detail.reports ?? []).length === 0 && <p className="py-4 text-sm opacity-70">Nothing on the blotter. All calm.</p>}
            </div>
          </div>
        )}

        {tab === 'cellar' && detail.viewer.isAdmin && (
          <form onSubmit={saveGuildSettings} className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-5 text-[#2c1a0b]`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black"><Lock size={15} aria-hidden /> The desk · Inkwell settings</h2>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-bold text-[#6b4312]">Inkwell name
                <input name="name" defaultValue={g.name} required maxLength={80} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <label className="text-xs font-bold text-[#6b4312]">What flows here
                <select name="category" defaultValue={g.category} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-[#6b4312]">About the Inkwell
                <textarea name="description" defaultValue={g.description ?? ''} rows={3} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <label className="text-xs font-bold text-[#6b4312]">House rules
                <textarea name="rules" defaultValue={g.rules ?? ''} rows={3} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <button disabled={busy} className="justify-self-start rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Saving…' : 'Save Inkwell settings'}</button>
            </div>
          </form>
        )}
      </section>
    );
  }

  // ---- the Inkwell shelf (hub) ----
  return (
    <section className="space-y-5">
      <div className={`relative overflow-hidden rounded-2xl border ${goldRing} ${woodBg} p-6 text-[#f7ecd7] shadow-[0_14px_40px_rgba(30,16,5,0.35)]`}>
        <InkwellGlyph className="absolute -right-2 -top-2 opacity-25" size={140} />
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-[#d9a34c]">INKREALM · Inkwells</p>
        <h1 className="mt-1 text-3xl font-black">The Inkwells</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#e8d5b0]">Story circles for novel culture. No group walls, no feeds — just good company, sharp marginalia and better books.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button onClick={() => setShowCreate(v => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#d9a34c] px-4 py-2.5 text-sm font-extrabold text-[#241407]"><Plus size={15} aria-hidden /> Open an Inkwell</button>
          {quote && <span className="text-xs font-bold text-[#e8d5b0]">Opening an Inkwell costs {quote.cost} InkDrops · your balance: {quote.hasBalance ? quote.balance : '—'}{quote.canAfford ? '' : ' · not enough yet'}</span>}
        </div>
        {showCreate && (
          <form onSubmit={createGuild} className="mt-4 rounded-xl border border-[#d9a34c]/50 bg-[#241407]/80 p-4">
            <h2 className="text-sm font-black">Open an Inkwell of your own</h2>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-bold text-[#e8d5b0]">Inkwell name
                <input required minLength={2} maxLength={80} value={newName} onChange={e => setNewName(e.target.value)} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" placeholder="The Gilded Quill" />
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">What flows here
                <select value={newCategory} onChange={e => setNewCategory(e.target.value as any)} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">What’s your Inkwell about?
                <textarea value={newDescription} onChange={e => setNewDescription(e.target.value)} rows={2} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" />
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">House rules
                <textarea value={newRules} onChange={e => setNewRules(e.target.value)} rows={2} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" />
              </label>
              <div className="flex gap-2">
                <button disabled={busy} className="rounded-xl bg-[#d9a34c] px-4 py-2.5 text-sm font-extrabold text-[#241407] disabled:opacity-50">{busy ? 'Opening…' : 'Uncap it'}</button>
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-[#8a6a3d] px-4 py-2.5 text-sm font-bold text-[#e8d5b0]">Never mind</button>
              </div>
            </div>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2">
          <Search size={15} className="text-[#6b4312]" aria-hidden />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search Inkwells…" aria-label="Search Inkwells" className="w-full bg-transparent text-sm text-[#2c1a0b] outline-none" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map(c => (
            <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c} className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold transition ${category === c ? 'bg-[#3a2413] text-[#f7ecd7]' : 'bg-[#e5d2ac] text-[#6b4312] hover:bg-[#d9c193]'}`}>{c}</button>
          ))}
        </div>
      </div>

      {message && <p role="status" className="rounded-xl border border-[#d9a34c]/60 bg-[#efe0c1] p-3 text-sm font-bold text-[#6b4312]">{message}</p>}
      {error && <p role="alert" className="rounded-xl border border-[#a3442c]/50 bg-[#a3442c]/10 p-3 text-sm font-bold text-[#a3442c]">{error}</p>}

      {loading ? (
        <p className="flex items-center gap-2 py-8 text-sm font-bold text-[#6b4312]"><Loader2 size={16} className="animate-spin" aria-hidden /> Uncapping the ink…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c8a86e] bg-[#f7ecd7]/70 p-10 text-center text-[#4b331c]">
          <InkwellGlyph className="mx-auto" size={46} />
          <h3 className="mt-3 text-lg font-black">No Inkwells yet</h3>
          <p className="mt-1 text-sm opacity-75">{query || category !== 'All' ? 'No Inkwells match that. Try another search.' : 'Be the first to open an Inkwell.'}</p>
          {!query && category === 'All' && <button onClick={() => setShowCreate(true)} className="mt-4 rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7]">Open an Inkwell</button>}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(g => <InkwellCard key={g.id} guild={g} onOpen={openGuild} />)}
        </div>
      )}
    </section>
  );
}
