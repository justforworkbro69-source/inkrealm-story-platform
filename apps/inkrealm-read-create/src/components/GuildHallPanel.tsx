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

// INKREALM Taverns — the community rebuilt around the tavern metaphor for
// novel culture: a warm common room with a chat bar, notice boards, table
// talk and regulars. NOT a social-group feed. Server contracts (guild
// tables, role values, post categories) are untouched for zite sync safety;
// only the experience changes.

type GuildList = Awaited<ReturnType<typeof listGuildHallGuilds>>;
type GuildDetail = Awaited<ReturnType<typeof getGuildHall>>;

const CATEGORIES = ['Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts', 'General'] as const;
const INTEREST_QUESTIONS: Record<string, string[]> = {
  Fantasy: ['Which fantasy subgenres do you read most?', 'Do you write fantasy?', 'What brings you to the tavern?'],
  'Science Fiction': ['Which sci-fi subgenres interest you?', 'Hard or soft science fiction?', 'What draws you here?'],
  Romance: ['Which romance subgenres do you love?', 'Slow burn or fast burn?', 'What are you hoping to find?'],
  'Mystery & Detective': ['Cozy mysteries or dark thrillers?', 'Reader or writer?', 'Favourite mystery trope?'],
  Horror: ['What kind of horror unsettles you most?', 'Do you write horror?', 'Content preferences?'],
  'Action & Adventure': ['What adventure excites you most?', 'Survival or espionage?', 'What will you contribute?'],
  'Historical Fiction': ['Which eras fascinate you?', 'How strict on accuracy?', 'Do you write historical fiction?'],
  'Cultivation & Martial Arts': ['Cultivation or wuxia?', 'Favourite power systems?', 'Reading, writing or both?'],
  General: ['What genres do you read most?', 'Do you write?', 'What brings you to this tavern?'],
};

// Server-side post categories keep their exact stored values; only the labels
// become tavern language.
const POST_CATEGORY_LABELS: Record<string, string> = {
  'Guild Discussion': 'Chatter',
  'Guild Question': 'Ask the room',
  'Guild Announcement': 'Innkeeper notice',
  'Guild Event': 'Tavern event',
  'Featured Story': 'Story on the table',
};
const CHAT_CATEGORY = 'Guild Discussion';

const woodBg = 'bg-gradient-to-br from-[#2b1a0e] via-[#3a2413] to-[#241407]';
const goldRing = 'border-[#d9a34c]/60';

type TavernCardGuild = { id: string; name: string; category: string; description?: string; rules?: string; banner?: string; emblem?: string; official?: boolean; status?: string; memberCount: number; membership?: { role: string; status: string } | null; placeholder?: boolean };

function TavernCard({ guild, onOpen }: { guild: TavernCardGuild; onOpen: (id: string) => void }) {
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
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-[#4b331c]">{guild.description || guild.rules || 'A new tavern on the INKREALM street.'}</p>
        <div className="mt-3 flex items-center justify-between gap-2 text-xs font-bold text-[#6b4312]">
          <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {guild.memberCount} regular{guild.memberCount === 1 ? '' : 's'}</span>
          {joined && <span className="rounded-full bg-[#5e7248]/20 px-2 py-0.5 text-[#3f5230]">You have a seat</span>}
          {guild.status && guild.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[#a3442c]">{guild.status}</span>}
        </div>
        <button type="button" onClick={() => onOpen(guild.id)} className="mt-3 w-full rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7] transition hover:bg-[#57381d]">
          {guild.placeholder ? 'View circle' : joined ? 'Enter the tavern' : 'View & pull up a chair'}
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
      setError(e instanceof Error ? e.message : 'The tavern street could not load.');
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
      setError(e instanceof Error ? e.message : 'That tavern could not load.');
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

  const join = async (guild: TavernCardGuild) => {
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const questions = INTEREST_QUESTIONS[guild.category] ?? INTEREST_QUESTIONS.General;
      if (!joining) { setJoining(true); return; }
      const answerList = questions.map(q => ({ question: q, answer: (answers[q] ?? '').trim() })).filter(a => a.answer);
      await joinGuild({ data: { guildId: guild.id, answers: answerList, preferences: { notifications: true, genres: [guild.category] } } });
      setJoining(false); setAnswers({});
      setMessage(`You pulled up a chair at ${guild.name}. Welcome, regular!`);
      await loadDetail(guild.id);
      await loadList();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not take a seat here.');
    } finally { setBusy(false); }
  };

  const leave = async (guildId: string) => {
    if (!window.confirm('Slip out of this tavern? You can take a seat again later unless you are its innkeeper.')) return;
    setBusy(true); setMessage('');
    try {
      await leaveGuild({ data: { guildId } });
      setMessage('You slipped out of the tavern.');
      await loadDetail(guildId);
      await loadList();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not leave the tavern.'); }
    finally { setBusy(false); }
  };

  const createGuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try {
      const result = await createMemberGuild({ data: { name: newName, category: newCategory, description: newDescription, rules: newRules, requestKey } });
      setShowCreate(false);
      setMessage(result.idempotentReplay ? 'Your tavern was already opened — no additional InkDrops were charged.' : `Tavern opened! ${result.charged} InkDrops were deducted. Your balance is now ${result.balance} InkDrops.`);
      setNewName(''); setNewDescription(''); setNewRules('');
      await loadList();
      if (result.guildId) void loadDetail(result.guildId);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not open the tavern.'); }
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
      setMessage('Your words are on the bar.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not share that at the bar.'); }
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
    if (!window.confirm('Clear these words from the tavern permanently?')) return;
    if (!detail?.found) return;
    try { await deleteGuildFeedPost({ data: { postId } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not clear that.'); }
  };

  const report = async (targetId: string, targetType: 'Guild' | 'Guild Post' | 'Guild Reply') => {
    if (!user) { loginWithRedirect(); return; }
    const description = window.prompt('Tell the barkeep what went wrong:');
    if (!description || description.trim().length < 5) return;
    if (!detail?.found) return;
    try { await reportGuildContent({ data: { guildId: detail.guild.id, targetId, targetType, category: 'Other', description } }); setMessage('The barkeep has been called.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not call the barkeep.'); }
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
      setMessage('Tavern settings saved.');
      await loadDetail(detail.guild.id);
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not save the tavern settings.'); }
    finally { setBusy(false); }
  };

  const manageMember = async (membershipId: string, action: 'Suspend' | 'Restore' | 'Remove' | 'MakeModerator' | 'RemoveModerator' | 'MakeLeader') => {
    if (!detail?.found) return;
    setBusy(true);
    try { await manageGuildMember({ data: { guildId: detail.guild.id, membershipId, action } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not update that regular.'); }
    finally { setBusy(false); }
  };

  const resolveReport = async (reportId: string, action: 'Resolve' | 'Dismiss', hideTarget: boolean) => {
    if (!detail?.found) return;
    setBusy(true);
    try { await adminResolveGuildReport({ data: { guildId: detail.guild.id, reportId, action, hideTarget } }); await loadDetail(detail.guild.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not settle that report.'); }
    finally { setBusy(false); }
  };

  // ---- inside the tavern ----
  if (detail) {
    if (!detail.found) {
      return (
        <section className="rounded-2xl border border-[#d9a34c]/50 bg-[#f7ecd7] p-6 text-[#2c1a0b]">
          <button onClick={() => { setDetail(null); void loadList(); }} className="text-sm font-bold text-[#6b4312]">← Back to the tavern street</button>
          <p className="mt-4 text-sm opacity-80">{detail.message || 'This tavern is not open yet.'}</p>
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
            <button onClick={() => { setDetail(null); void loadList(); }} className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-black/50 px-3 py-1.5 text-xs font-bold text-[#f7ecd7]"><ArrowLeft size={14} aria-hidden /> All taverns</button>
            <p className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#d9a34c] px-3 py-1 text-[10px] font-black uppercase tracking-[.18em] text-[#241407]"><Flame size={11} aria-hidden /> {g.official ? 'Chartered tavern' : 'Tavern'}</p>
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
                    <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden /> {g.memberCount} regular{g.memberCount === 1 ? '' : 's'}</span>
                    {g.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[#a3442c]">{g.status}</span>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isMember && <button onClick={() => join(g)} disabled={busy} className="rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Working…' : 'Pull up a chair'}</button>}
                {isMember && <button onClick={() => leave(g.id)} disabled={busy} className="rounded-xl border border-[#8a6a3d] px-4 py-2.5 text-sm font-bold text-[#6b4312] disabled:opacity-50">Slip out</button>}
              </div>
            </div>

            {joining && !isMember && (
              <div className="mt-4 rounded-xl border border-[#d9a34c]/60 bg-[#efe0c1] p-4">
                <h2 className="text-sm font-black">A few questions from the innkeeper</h2>
                {(INTEREST_QUESTIONS[g.category] ?? INTEREST_QUESTIONS.General).map(q => (
                  <label key={q} className="mt-2 block text-xs font-bold text-[#4b331c]">{q}
                    <input value={answers[q] ?? ''} onChange={e => setAnswers(a => ({ ...a, [q]: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2 text-sm" maxLength={400} />
                  </label>
                ))}
                <button onClick={() => join(g)} disabled={busy} className="mt-3 rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Taking your seat…' : 'Take my seat'}</button>
              </div>
            )}

            <nav aria-label="Tavern rooms" className="mt-5 flex flex-wrap gap-2 border-b border-[#d9a34c]/40 pb-2">
              {([['bar', 'The Bar'], ['regulars', 'Regulars'], ['rules', 'House Rules'], ...((detail.viewer.isModerator || detail.viewer.isSupervisor) ? [['backroom', 'Back Room']] : []), ...(detail.viewer.isAdmin ? [['cellar', 'Cellar']] : [])] as const).map(([key, label]) => (
                <button key={key} onClick={() => setTab(key as any)} aria-current={tab === key ? 'page' : undefined} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${tab === key ? 'bg-[#3a2413] text-[#f7ecd7]' : 'bg-[#e5d2ac] text-[#6b4312] hover:bg-[#d9c193]'}`}>{label}</button>
              ))}
            </nav>
          </div>
        </div>

        {tab === 'bar' && (
          <div className="space-y-4">
            {notices.length > 0 && (
              <div className={`rounded-2xl border ${goldRing} bg-[#efe0c1] p-4`}>
                <h2 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[.18em] text-[#6b4312]"><Megaphone size={13} aria-hidden /> On the notice board</h2>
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
                <Flame className="mx-auto text-[#d9a34c]" size={30} />
                <h3 className="mt-2 font-black">The room is quiet</h3>
                <p className="mt-1 text-sm opacity-75">{canPost ? 'Say the first word at the bar.' : 'Pull up a chair to join the conversation.'}</p>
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
                        <button onClick={() => report(p.id, 'Guild Post')} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[#a3442c] hover:underline"><Flag size={11} aria-hidden /> Call the barkeep</button>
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
                              <textarea rows={2} maxLength={4000} value={replyText[p.id] ?? ''} onChange={e => setReplyText(prev => ({ ...prev, [p.id]: e.target.value }))} placeholder="Answer at the table…" className="flex-1 rounded-lg border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2 text-sm" />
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
                  <h3 className="text-sm font-black text-[#2c1a0b]">Say something at the bar</h3>
                  <button type="button" onClick={() => setShowTableTalk(v => !v)} className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#c8a86e] px-2.5 py-1 text-[11px] font-bold text-[#6b4312]"><ScrollText size={11} aria-hidden /> {showTableTalk ? 'Quick chatter' : 'Table talk (title, topic, image)'}</button>
                </div>
                {showTableTalk && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_190px]">
                    <input maxLength={180} value={postTitle} onChange={e => setPostTitle(e.target.value)} placeholder="Table talk title" className="rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" />
                    <select value={postCategory} onChange={e => setPostCategory(e.target.value)} className="rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" disabled={!detail.viewer.isModerator}>
                      {['Guild Discussion', 'Guild Question', ...(detail.viewer.isModerator ? ['Guild Announcement', 'Guild Event', 'Featured Story'] : [])].map(c => <option key={c} value={c}>{POST_CATEGORY_LABELS[c] ?? c}</option>)}
                    </select>
                  </div>
                )}
                <textarea required minLength={1} maxLength={8000} rows={showTableTalk ? 5 : 2} value={postContent} onChange={e => setPostContent(e.target.value)} placeholder={showTableTalk ? 'Pull a chair to the table and talk…' : 'A word, a thought, a cheer for tonight’s chapter…'} className="mt-2 w-full rounded-xl border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c8a86e] px-3 py-2 text-xs font-bold text-[#6b4312]">
                    {isUploading ? 'Uploading…' : postImage ? 'Image attached' : 'Attach image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={isUploading} onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { setMessage('Images must be 5 MB or smaller.'); return; } try { const r = await upload(f); setPostImage(r.url); } catch { setMessage('Could not upload the image.'); } }} />
                  </label>
                  {postImage && <button type="button" onClick={() => setPostImage('')} className="text-xs font-bold underline text-[#6b4312]">Remove image</button>}
                  <button disabled={busy || isUploading || !postContent.trim()} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50"><Send size={14} aria-hidden /> {busy ? 'Sending…' : 'Speak'}</button>
                </div>
              </form>
            )}
            {!canPost && !isMember && <p className="rounded-xl border border-dashed border-[#c8a86e] bg-[#f7ecd7]/70 p-4 text-sm text-[#4b331c]">Pull up a chair to speak, answer and react at the bar.</p>}
            {message && <p role="status" className="rounded-xl border border-[#d9a34c]/60 bg-[#efe0c1] p-3 text-sm font-bold text-[#6b4312]">{message}</p>}
          </div>
        )}

        {tab === 'regulars' && (
          <div className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-4 text-[#2c1a0b]`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-black"><Users size={15} aria-hidden /> The regulars</h2>
              <input value={guildSearch} onChange={e => setGuildSearch(e.target.value)} placeholder="Find a regular…" className="rounded-lg border border-[#c8a86e] bg-transparent px-3 py-1.5 text-xs" />
            </div>
            <div className="mt-3 space-y-2">
              {(detail.members ?? []).filter(m => !guildSearch.trim() || (m.name ?? '').toLowerCase().includes(guildSearch.trim().toLowerCase())).map(m => (
                <div key={m.membershipId ?? m.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d9a34c]/40 bg-[#efe0c1] p-3">
                  <div className="min-w-0">
                    <button onClick={() => onOpenProfile?.(m.userId)} className="truncate text-sm font-black underline-offset-2 hover:underline">{m.name}</button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      {m.memberId && <MemberIdChip memberId={m.memberId} size="sm" />}
                      <span className="rounded-full bg-[#d9a34c]/25 px-2 py-0.5 text-[10px] font-bold text-[#6b4312]">{m.role === 'Owner' ? 'Innkeeper' : m.role === 'Admin' ? 'Barkeep' : m.role === 'Moderator' ? 'Barkeep' : 'Regular'}</span>
                      {m.status && m.status !== 'Active' && <span className="rounded-full bg-[#a3442c]/15 px-2 py-0.5 text-[10px] font-bold text-[#a3442c]">{m.status}</span>}
                    </div>
                  </div>
                  {detail.viewer.isAdmin && m.role !== 'Owner' && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                      {m.status === 'Active' ? <button onClick={() => manageMember(m.membershipId!, 'Suspend')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">86 for now</button> : <button onClick={() => manageMember(m.membershipId!, 'Restore')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">Welcome back</button>}
                      <button onClick={() => manageMember(m.membershipId!, m.role === 'Moderator' ? 'RemoveModerator' : 'MakeModerator')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">{m.role === 'Moderator' ? 'Barkeep no more' : 'Make a barkeep'}</button>
                      <button onClick={() => manageMember(m.membershipId!, 'Remove')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#a3442c]">Ask to leave</button>
                      <button onClick={() => manageMember(m.membershipId!, 'MakeLeader')} className="rounded-lg border border-[#c8a86e] px-2.5 py-1 text-[#6b4312]">Hand over the keys</button>
                    </div>
                  )}
                </div>
              ))}
              {(detail.members ?? []).length === 0 && <p className="py-4 text-sm opacity-70">No regulars found.</p>}
            </div>
          </div>
        )}

        {tab === 'rules' && (
          <div className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-5 text-[#2c1a0b]`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black"><ScrollText size={15} aria-hidden /> House rules</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#3a2413]">{g.description || 'This tavern has no description yet.'}</p>
            {g.rules && <>
              <h3 className="mt-5 text-xs font-black uppercase tracking-[.18em] text-[#6b4312]">Pinned above the bar</h3>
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
              {(detail.reports ?? []).length === 0 && <p className="py-4 text-sm opacity-70">Nothing on the slate. All calm tonight.</p>}
            </div>
          </div>
        )}

        {tab === 'cellar' && detail.viewer.isAdmin && (
          <form onSubmit={saveGuildSettings} className={`rounded-2xl border ${goldRing} bg-[#f7ecd7] p-5 text-[#2c1a0b]`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black"><Lock size={15} aria-hidden /> The cellar · tavern settings</h2>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-bold text-[#6b4312]">Tavern name
                <input name="name" defaultValue={g.name} required maxLength={80} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <label className="text-xs font-bold text-[#6b4312]">What pours here
                <select name="category" defaultValue={g.category} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-[#6b4312]">About the tavern
                <textarea name="description" defaultValue={g.description ?? ''} rows={3} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <label className="text-xs font-bold text-[#6b4312]">House rules
                <textarea name="rules" defaultValue={g.rules ?? ''} rows={3} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#c8a86e] bg-transparent px-3 py-2.5 text-sm text-[#2c1a0b]" />
              </label>
              <button disabled={busy} className="justify-self-start rounded-xl bg-[#3a2413] px-5 py-2.5 text-sm font-extrabold text-[#f7ecd7] disabled:opacity-50">{busy ? 'Saving…' : 'Save tavern settings'}</button>
            </div>
          </form>
        )}
      </section>
    );
  }

  // ---- the tavern street (hub) ----
  return (
    <section className="space-y-5">
      <div className={`relative overflow-hidden rounded-2xl border ${goldRing} ${woodBg} p-6 text-[#f7ecd7] shadow-[0_14px_40px_rgba(30,16,5,0.35)]`}>
        <Flame className="absolute -right-4 -top-4 text-[#d9a34c]/30" size={120} aria-hidden />
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-[#d9a34c]">INKREALM · The Taverns</p>
        <h1 className="mt-1 text-3xl font-black">Pull up a chair</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#e8d5b0]">Reader circles, author salons and story talk around the hearth. No group walls, no feeds — just good company and better books.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button onClick={() => setShowCreate(v => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#d9a34c] px-4 py-2.5 text-sm font-extrabold text-[#241407]"><Plus size={15} aria-hidden /> Open a Tavern</button>
          {quote && <span className="text-xs font-bold text-[#e8d5b0]">Opening a tavern costs {quote.cost} InkDrops · your balance: {quote.hasBalance ? quote.balance : '—'}{quote.canAfford ? '' : ' · not enough yet'}</span>}
        </div>
        {showCreate && (
          <form onSubmit={createGuild} className="mt-4 rounded-xl border border-[#d9a34c]/50 bg-[#241407]/80 p-4">
            <h2 className="text-sm font-black">Open a tavern of your own</h2>
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-bold text-[#e8d5b0]">Tavern name
                <input required minLength={2} maxLength={80} value={newName} onChange={e => setNewName(e.target.value)} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" placeholder="The Gilded Quill" />
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">What pours here
                <select value={newCategory} onChange={e => setNewCategory(e.target.value as any)} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">What’s your tavern about?
                <textarea value={newDescription} onChange={e => setNewDescription(e.target.value)} rows={2} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" />
              </label>
              <label className="text-xs font-bold text-[#e8d5b0]">House rules
                <textarea value={newRules} onChange={e => setNewRules(e.target.value)} rows={2} maxLength={2000} className="mt-1 w-full rounded-lg border border-[#8a6a3d] bg-transparent px-3 py-2.5 text-sm text-[#f7ecd7]" />
              </label>
              <div className="flex gap-2">
                <button disabled={busy} className="rounded-xl bg-[#d9a34c] px-4 py-2.5 text-sm font-extrabold text-[#241407] disabled:opacity-50">{busy ? 'Opening…' : 'Open the doors'}</button>
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-[#8a6a3d] px-4 py-2.5 text-sm font-bold text-[#e8d5b0]">Never mind</button>
              </div>
            </div>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-52 flex-1 items-center gap-2 rounded-xl border border-[#c8a86e] bg-[#f7ecd7] px-3 py-2">
          <Search size={15} className="text-[#6b4312]" aria-hidden />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search taverns…" aria-label="Search taverns" className="w-full bg-transparent text-sm text-[#2c1a0b] outline-none" />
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
        <p className="flex items-center gap-2 py-8 text-sm font-bold text-[#6b4312]"><Loader2 size={16} className="animate-spin" aria-hidden /> Lighting the lanterns…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c8a86e] bg-[#f7ecd7]/70 p-10 text-center text-[#4b331c]">
          <Flame className="mx-auto text-[#d9a34c]" size={32} />
          <h3 className="mt-3 text-lg font-black">The street is quiet</h3>
          <p className="mt-1 text-sm opacity-75">{query || category !== 'All' ? 'No taverns match that. Try another lantern.' : 'Be the first to open a tavern on this street.'}</p>
          {!query && category === 'All' && <button onClick={() => setShowCreate(true)} className="mt-4 rounded-xl bg-[#3a2413] px-4 py-2.5 text-sm font-extrabold text-[#f7ecd7]">Open a Tavern</button>}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(g => <TavernCard key={g.id} guild={g} onOpen={openGuild} />)}
        </div>
      )}
    </section>
  );
}
