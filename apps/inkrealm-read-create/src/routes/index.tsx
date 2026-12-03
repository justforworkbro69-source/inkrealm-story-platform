import { createFileRoute, useRouteContext } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { useUpload } from 'zitejs/upload';
import InvitePanel from '../components/InvitePanel';
import { NotificationsPanel, AuthorAnalyticsPanel, ContinueReadingPanel } from '../components/AccountFeatures';
import GuildHallPanel from '../components/GuildHallPanel';
import HelpSupportPanel from '../components/HelpSupportPanel';
import SupportQueuePanel from '../components/SupportQueuePanel';
import { listMyReadingHistory, recordPublishedChapterOpen } from '../lib/stories.functions';
import { ArrowLeft, ArrowRight, BookOpen, Bookmark, Crown, Flame, Search, Sparkles, Star, UserRound, X, Library, PenLine, Users, ShieldCheck, Coins, Bell, Compass, TrendingUp, CircleHelp, Home, ChevronRight, ListTodo, Target } from 'lucide-react';
import { listPublishedChapters, listPublishedStories, createStorySubmission, listMyStories, listMyChapters, saveChapterDraft, submitChapterForReview, addStoryToLibrary, listMyLibrary, saveReaderProgress, saveMyProfile, getMyPlatformRole, claimPlatformOwner, listModerationQueue, reviewSubmission, publishApprovedStory, publishApprovedChapter, listMyStoryKnowledge, createStoryKnowledge, updateStoryKnowledge, listChapterDraftVersions, createChapterDraftVersion, restoreChapterDraftVersion, listMyAuthorTasks, createMyAuthorTask, updateMyAuthorTask, listMyWritingGoals, createMyWritingGoal, updateMyWritingGoal, listPublicStoryReviews, submitStoryReview, createPlatformInvite, listMyPlatformInvites, revokePlatformInvite, acceptPlatformInvite } from '../lib/stories.functions';

export const Route = createFileRoute('/')({
  loader: () => listPublishedStories(),
  component: InkRealmHome,
});

type Story = Awaited<ReturnType<typeof listPublishedStories>>[number];
type Chapter = Awaited<ReturnType<typeof listPublishedChapters>>[number];

const primaryLinks = [
  { label: 'Home / The Forge', icon: Home, key: 'home' },
  { label: 'Discover Stories', icon: Compass, key: 'discover' },
  { label: 'Trending Now', icon: Flame, key: 'trending' },
  { label: 'Top Rated', icon: Star, key: 'rated' },
  { label: 'Fantasy Zone', icon: Sparkles, key: 'fantasy' },
  { label: 'Genres & Tags', icon: BookOpen, key: 'genres' },
  { label: 'My Library', icon: Library, key: 'library' },
  { label: 'Continue Reading', icon: ArrowRight, key: 'continue' },
  { label: 'Guild Hall', icon: Users, key: 'guild' },
  { label: 'Rankings', icon: TrendingUp, key: 'rankings' },
];
const creatorLinks = [
  { label: 'Creator Mode', icon: PenLine, key: 'creator' },
  { label: 'Writer Studio', icon: BookOpen, key: 'studio' },
  { label: 'StoryVault', icon: Sparkles, key: 'storyvault' },
  { label: 'Submit a Story', icon: ArrowRight, key: 'submit' },
  { label: 'Author Analytics', icon: TrendingUp, key: 'analytics' },
  { label: 'Tasks & Goals', icon: ListTodo, key: 'tasks' },
];
const accountLinks = [
  { label: 'My Profile', icon: UserRound, key: 'profile' },
  { label: 'Invite People', icon: Users, key: 'invites' },
  { label: 'Ink Drops', icon: Coins, key: 'drops' },
  { label: 'Crowns', icon: Crown, key: 'crowns' },
  { label: 'Notifications', icon: Bell, key: 'notifications' },
  { label: 'Help & Support', icon: CircleHelp, key: 'help' },
  { label: 'Admin & Moderation', icon: ShieldCheck, key: 'admin' },
];

function InkRealmHome() {
  const stories = Route.useLoaderData();
  const user = useRouteContext({ from: '__root__' }).user;
  const [page, setPage] = useState('home');
  const [query, setQuery] = useState('');
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [authorWorkId, setAuthorWorkId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  const [dialog, setDialog] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [readerFontSize,setReaderFontSize]=useState(18);
  const [readerTheme,setReaderTheme]=useState<'parchment'|'white'|'night'>('parchment');

  useEffect(()=>{
    if(!selectedChapter||!user)return;
    let active=true;
    listMyReadingHistory().then(rows=>{if(active){const saved=rows.find(r=>r.chapterId===selectedChapter.id);window.scrollTo({top:saved?.position??0,behavior:'auto'});}}).catch(()=>{});
    const timer=window.setInterval(()=>{saveReaderProgress({data:{chapterId:selectedChapter.id,position:Math.max(0,Math.round(window.scrollY))}}).catch(()=>{});},5000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[selectedChapter?.id,user?.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...stories];
    if (page === 'rated') list = list.filter(s => s.rating >= 4.5).sort((a,b) => b.rating-a.rating);
    if (page === 'trending' || page === 'rankings') list.sort((a,b) => b.opens-a.opens);
    if (page === 'fantasy') list = list.filter(s => s.genres.some(g => /fantasy|lord|cultivation|system/i.test(g)));
    if (!q) return list;
    return list.filter(s => [s.title,s.author,s.synopsis,...s.genres,...s.tags].join(' ').toLowerCase().includes(q));
  }, [stories, query, page]);

  const pageTitle = [...primaryLinks,...creatorLinks,...accountLinks].find(x => x.key === page)?.label
    ?? (page === 'story' ? selectedStory?.title : page === 'reader' ? selectedChapter?.title : 'INKREALM');
  const back = () => {
    if (dialog) { setDialog(null); return; }
    if (profileOpen) { setProfileOpen(false); return; }
    if (selectedChapter) { setSelectedChapter(null); setPage('story'); return; }
    if (selectedStory) { setSelectedStory(null); setChapters([]); setPage('home'); return; }
    if (page !== 'home') { setPage('home'); return; }
    if (typeof window !== 'undefined' && window.history.length > 1) window.history.back();
  };
  const startReading = (chapter: Chapter) => { setSelectedChapter(chapter); recordPublishedChapterOpen({data:{chapterId:chapter.id}}).catch(()=>{}); };
  const handleFollow = async () => { if(!user){setDialog('sign-in-to-follow');return;} try{await addStoryToLibrary({data:{storyId:selectedStory!.id,category:'Following'}});setDialog('story-followed');}catch{setDialog('sign-in-to-follow');} };
  const openStory = async (story: Story) => {
    setSelectedStory(story); setPage('story'); setLoadingChapters(true);
    try { setChapters(await listPublishedChapters({ data: { storyId: story.id } })); }
    catch { setChapters([]); }
    finally { setLoadingChapters(false); }
  };

  const allLinks = [...primaryLinks,...creatorLinks,...accountLinks];
  const sectionMessage: Record<string,string> = {
    library:'Your personal shelves, followed novels and saved stories are available in My Library.',
    continue:'Resume the latest chapter you read, with your saved reading position.',
    guild:'Join reader clubs, author Q&A, story discussions and community events.',
    creator:'Switch into the creator experience. Your reader account and author tools share one profile.',
    studio:'Create stories, manage drafts, chapters, series, releases and readers.',
    storyvault:'Your private Story Bible, Character Atlas, worldbuilding, timeline, Author Rules and writing goals.',
    submit:'Submit a story for review. Stories are checked before public publication.',
    analytics:'Author dashboard for real reads, chapter retention, followers and engagement.',
    profile:'Manage your display name, profile picture, bio and account preferences.',
    invites:'Invite readers and authors by email or share a secure single-use invitation link.',
    drops:'Ink Drops economy and rewards are being prepared. Purchases are not active in this core release.',
    crowns:'Crowns are planned as reader-to-author support. Crown earning and spending rules are awaiting final confirmation.',
    notifications:'Your chapter updates, replies, announcements and account alerts.',
    help:'Find platform guidance, report a problem or contact support.',
    admin:'Protected tools for moderation, submissions, reports, user safety and platform operations.',
    genres:'Browse genres, themes and detailed story tags.',
  };

  return <div className="min-h-screen bg-[#F5F1E8] text-[#292533]">
    <header className="sticky top-0 z-40 border-b border-[#e4dccd] bg-[#fffdf8]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 lg:px-7">
        <button onClick={back} className="flex min-h-11 items-center gap-2 rounded-xl border border-[#ded4c4] bg-white px-3 font-bold text-sm hover:bg-[#f2ebdf]" aria-label="Go back to previous page">
          <ArrowLeft size={18}/> <span className="hidden sm:inline">Back</span>
        </button>
        <a href="/" className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#5D3FD3] text-white shadow-md"><BookOpen size={24}/></div>
          <div className="leading-tight"><div className="text-xl font-black tracking-tight text-[#4c30b6]">INKREALM</div><div className="hidden text-[10px] font-bold uppercase tracking-[.2em] text-[#8a785f] sm:block">Where Stories Come Alive</div></div>
        </a>
        <div className="relative ml-auto hidden max-w-md flex-1 md:block">
          <Search className="absolute left-3 top-3.5 text-[#8c8196]" size={18}/>
          <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search stories, authors, genres…" className="h-11 w-full rounded-xl border border-[#ded4c4] bg-white pl-10 pr-4 outline-none focus:border-[#5D3FD3] focus:ring-2 focus:ring-[#5D3FD3]/15"/>
        </div>
        <button onClick={()=>setPage('notifications')} className="relative grid h-11 w-11 place-items-center rounded-xl border border-[#ded4c4] bg-white hover:border-[#5D3FD3]" aria-label="Notifications"><Bell size={19}/><span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#D4AF37]"/></button>
        <div className="relative">
          <button onClick={()=>setProfileOpen(v=>!v)} className="flex min-h-11 items-center gap-2 rounded-xl border border-[#ded4c4] bg-white p-1.5 pr-3 hover:border-[#5D3FD3]" aria-label="Open profile">
            {user?.image ? <img src={user.image} alt="Profile" className="h-8 w-8 rounded-full object-cover"/> : <span className="grid h-8 w-8 place-items-center rounded-full bg-[#e9e1f8] text-[#5D3FD3]"><UserRound size={18}/></span>}
            <span className="hidden max-w-24 truncate text-sm font-bold sm:block">{user?.name ?? 'My Profile'}</span>
          </button>
          {profileOpen && <div className="absolute right-0 top-14 z-50 w-64 rounded-2xl border border-[#e3d9ca] bg-white p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between"><span className="font-extrabold">Your Account</span><button onClick={()=>setProfileOpen(false)} className="rounded-lg p-1 hover:bg-stone-100" aria-label="Close profile menu"><X size={18}/></button></div>
            <button onClick={()=>{setPage('profile');setProfileOpen(false)}} className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-[#f5f1e8]"><UserRound size={18}/> Profile & picture</button>
            <button onClick={()=>{setPage('invites');setProfileOpen(false)}} className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-[#f5f1e8]"><Users size={18}/> Invite readers & authors</button>
            {!user && <button onClick={()=>loginWithRedirect()} className="mt-1 w-full rounded-xl bg-[#5D3FD3] p-3 font-bold text-white">Sign in / Join INKREALM</button>}
          </div>}
        </div>
      </div>
      <div className="mx-auto max-w-[1440px] px-4 pb-3 md:hidden"><div className="relative"><Search className="absolute left-3 top-3 text-[#8c8196]" size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search stories, authors, genres…" className="h-10 w-full rounded-xl border border-[#ded4c4] bg-white pl-10 pr-3"/></div></div>
    </header>

    <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-5 lg:grid-cols-[250px_minmax(0,1fr)] lg:px-7">
      <aside className="space-y-4">
        <section className="rounded-2xl border border-[#e4dacb] bg-white p-3 shadow-sm">
          <div className="mb-2 px-2 text-xs font-black uppercase tracking-widest text-[#8b7c69]">Explore INKREALM</div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">{primaryLinks.map(item=><NavButton key={item.key} item={item} active={page===item.key} onClick={()=>{setPage(item.key);setSelectedStory(null);setSelectedChapter(null)}}/>)}</div>
        </section>
        <section className="rounded-2xl border border-[#e4dacb] bg-white p-3 shadow-sm">
          <div className="mb-2 px-2 text-xs font-black uppercase tracking-widest text-[#8b7c69]">For Authors</div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">{creatorLinks.map(item=><NavButton key={item.key} item={item} active={page===item.key} onClick={()=>setPage(item.key==='creator'?'studio':item.key)}/>)}</div>
        </section>
        <section className="rounded-2xl border border-[#e4dacb] bg-white p-3 shadow-sm">
          <div className="mb-2 px-2 text-xs font-black uppercase tracking-widest text-[#8b7c69]">Your Realm</div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">{accountLinks.map(item=><NavButton key={item.key} item={item} active={page===item.key} onClick={()=>setPage(item.key)}/>)}</div>
        </section>
      </aside>

      <main className="min-w-0 space-y-5">
        {page==='home' && !selectedStory && !selectedChapter ? <>
          <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#34206f] via-[#5D3FD3] to-[#8e6ce7] p-6 text-white shadow-lg md:p-9">
            <div className="absolute -right-10 -top-16 h-64 w-64 rounded-full border-[30px] border-white/10"/><div className="absolute right-16 top-20 h-24 w-24 rounded-full bg-[#D4AF37]/20 blur-xl"/>
            <div className="relative max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider"><Sparkles size={14}/> Your next world awaits</span><h1 className="mt-4 text-4xl font-black leading-tight md:text-5xl">Step into a story.<br/><span className="text-[#f5d986]">Stay for the realm.</span></h1><p className="mt-3 max-w-xl text-base text-white/85 md:text-lg">Discover unforgettable novels, follow your favorite authors, and build worlds of your own.</p>
              <div className="mt-6 flex flex-wrap gap-3"><button onClick={()=>setPage('discover')} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#D4AF37] px-5 font-extrabold text-[#342515] hover:bg-[#e7c95d]">Explore Stories <ArrowRight size={18}/></button><button onClick={()=>setPage('studio')} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/40 bg-white/10 px-5 font-bold hover:bg-white/20"><PenLine size={18}/> Become an Author</button></div>
            </div>
          </section>
          <div className="grid gap-3 sm:grid-cols-3"><QuickCard icon={Flame} title="Trending" subtitle="Stories readers love" onClick={()=>setPage('trending')}/><QuickCard icon={Star} title="Top Rated" subtitle="4.5 stars and above" onClick={()=>setPage('rated')}/><QuickCard icon={Crown} title="Support Authors" subtitle="Crowns are in the roadmap" onClick={()=>setPage('crowns')}/></div>
          <StoryShelf title="Trending this hour" subtitle="Discover stories finding their readers" list={[...stories].sort((a,b)=>b.opens-a.opens).slice(0,6)} onOpen={openStory}/>
          <StoryShelf title="Top rated" subtitle="Community favorites" list={[...stories].filter(s=>s.rating>=4.5).sort((a,b)=>b.rating-a.rating).slice(0,6)} onOpen={openStory}/>
          <StoryShelf title="Fresh from the Forge" subtitle="Recently published in INKREALM" list={stories.slice(0,6)} onOpen={openStory}/>
          <section className="rounded-2xl border border-[#e4dacb] bg-white p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-black">Daily Reading Missions</h2><p className="text-sm text-[#7c7185]">Read, discover and keep your streak alive.</p></div><button onClick={()=>setPage('drops')} className="rounded-xl bg-[#f4e7bd] px-4 py-2 font-bold text-[#705414]">Rewards</button></div><div className="mt-4 rounded-xl bg-[#f8f5ee] p-4 text-sm">Mission cards and reward tracking will activate with the reader rewards phase. No rewards are simulated in this core release.</div></section>
        </> : selectedChapter ? <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><button onClick={()=>setSelectedChapter(null)} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-bold"><ArrowLeft size={17}/> Chapter list</button><button onClick={()=>setDialog('reader-settings')} className="rounded-xl border px-3 py-2 font-bold">Reader Settings</button></div><p className="text-sm font-bold uppercase tracking-widest text-[#8a785f]">{selectedStory?.title}</p><h1 className="mt-2 text-3xl font-black">{selectedChapter.title}</h1><div style={{fontSize:readerFontSize,background:readerTheme==='night'?'#211d2b':readerTheme==='white'?'#ffffff':'#faf6ec',color:readerTheme==='night'?'#f5f1e8':'#292533',padding:'1.25rem',borderRadius:'1rem'}} className="reader-copy mx-auto mt-8 max-w-3xl whitespace-pre-wrap leading-[1.95]">{selectedChapter.body || 'This chapter has no manuscript text yet. Its author can add or revise it in Writer Studio.'}</div><div className="mt-10 flex justify-between border-t pt-5"><button disabled={chapters.findIndex(c=>c.id===selectedChapter.id)<=0} onClick={()=>{const i=chapters.findIndex(c=>c.id===selectedChapter.id);if(i>0)startReading(chapters[i-1])}} className="rounded-xl border px-4 py-3 font-bold disabled:cursor-not-allowed disabled:opacity-40">← Previous</button><button disabled={chapters.findIndex(c=>c.id===selectedChapter.id)>=chapters.length-1} onClick={()=>{const i=chapters.findIndex(c=>c.id===selectedChapter.id);if(i<chapters.length-1)startReading(chapters[i+1])}} className="rounded-xl bg-[#5D3FD3] px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">Next Chapter →</button></div></section> : selectedStory ? <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><button onClick={()=>{setSelectedStory(null);setPage('home')}} className="mb-5 inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-bold"><ArrowLeft size={17}/> All Stories</button><div className="grid gap-5 md:grid-cols-[190px_1fr]"><div className="grid min-h-[230px] place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#5D3FD3] to-[#d5b96b] text-white">{selectedStory.cover?<img src={selectedStory.cover} alt={selectedStory.title+' cover'} className="h-full w-full object-cover"/>:<BookOpen size={60}/>}</div><div><div className="flex flex-wrap gap-2">{selectedStory.genres.map(g=><span key={g} className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-bold text-[#5D3FD3]">{g}</span>)}</div><h1 className="mt-3 text-3xl font-black">{selectedStory.title}</h1><p className="mt-1 text-[#796d83]">By {selectedStory.author}</p><div className="mt-3 flex flex-wrap gap-4 text-sm font-bold"><span>★ {selectedStory.rating.toFixed(1)}</span><span>{selectedStory.chapterCount} chapters</span><span>{selectedStory.opens.toLocaleString()} chapter opens</span></div><p className="mt-4 leading-7">{selectedStory.synopsis||'A new story waiting to be explored.'}</p><div className="mt-5 flex flex-wrap gap-3"><button onClick={()=>chapters[0]&&startReading(chapters[0])} disabled={!chapters.length} className="rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">Start Reading <ArrowRight size={17} className="inline"/></button><button onClick={handleFollow} className="rounded-xl border px-5 py-3 font-bold"><Bookmark size={17} className="inline"/> Follow / Save</button></div></div></div><div className="mt-8 border-t pt-5"><h2 className="text-xl font-black">Chapter List</h2>{loadingChapters?<p className="py-5">Loading chapters…</p>:chapters.length?<div className="mt-3 space-y-2">{chapters.map(ch=><button key={ch.id} onClick={()=>startReading(ch)} className="flex w-full items-center justify-between rounded-xl border border-[#e7dfd2] p-4 text-left hover:border-[#5D3FD3] hover:bg-[#faf7ff]"><span className="font-bold">Chapter {ch.number}: {ch.title}</span><ChevronRight size={18}/></button>)}</div>:<p className="mt-3 rounded-xl bg-[#f8f5ee] p-4 text-sm">No approved public chapters yet. Chapters appear here after their author submits them and moderation approves publication.</p>}</div><StoryReviews storyId={selectedStory.id} user={user}/></section> : page==='library' ? <ReaderLibrary user={user} onOpen={openStory}/> : page==='profile' ? <ProfilePanel user={user}/> : page==='invites' ? <InvitePanel user={user}/> : page==='notifications' ? <NotificationsPanel user={user}/> : page==='tasks' ? <AuthorPlanningPanel user={user}/> : page==='guild' ? <GuildHallPanel user={user}/> : page==='help' ? <HelpSupportPanel user={user}/> : page==='analytics' ? <AuthorAnalyticsPanel user={user}/> : page==='continue' ? <ContinueReadingPanel user={user} onContinue={async(storyId,chapterId)=>{const story=stories.find(s=>s.id===storyId);if(!story)return;setSelectedStory(story);setPage('story');setLoadingChapters(true);try{const list=await listPublishedChapters({data:{storyId}});setChapters(list);const ch=list.find(c=>c.id===chapterId);if(ch)setSelectedChapter(ch);}finally{setLoadingChapters(false);}}}/> : page==='admin' ? <><AdminPanel user={user}/><SupportQueuePanel user={user}/></> : page==='submit' ? <StorySubmitPanel user={user} onComplete={()=>setPage('studio')}/> : page==='studio' ? <AuthorDashboard user={user} onSubmit={()=>setPage('submit')} onManage={(id)=>{setAuthorWorkId(id);setPage('chapter-studio')}}/> : page==='chapter-studio' ? <ChapterStudio user={user} storyId={authorWorkId} onBack={()=>setPage('studio')}/> : page==='storyvault' ? <StoryVaultPanel user={user}/> : <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><div className="mb-5 flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#eee7fb] text-[#5D3FD3]"><Sparkles size={24}/></div><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">INKREALM Workspace</p><h1 className="text-2xl font-black">{pageTitle}</h1></div></div><p className="max-w-2xl leading-7 text-[#665b70]">{sectionMessage[page]||'This platform section is part of the INKREALM feature plan.'}</p><div className="mt-5 rounded-2xl border border-[#e6dccd] bg-[#faf7f1] p-5"><h2 className="font-extrabold">This feature is visible in the platform outline</h2><p className="mt-2 text-sm leading-6 text-[#786d80]">The core shell is live first. This area will become fully functional as the implementation phases are published. We will not display fake activity, fake balances, or pretend integrations.</p><button onClick={()=>setDialog('feature-roadmap')} className="mt-4 rounded-xl bg-[#5D3FD3] px-4 py-3 font-bold text-white">View Build Roadmap</button></div></section>}

        {page!=='home'&&!selectedStory&&!selectedChapter&&['discover','trending','rated','fantasy','rankings','genres'].includes(page)&&<StoryShelf title={pageTitle ?? "Browse Stories"} subtitle="Stories are loaded from the published INKREALM catalogue" list={filtered} onOpen={openStory}/>}
        {page==='home'&&!selectedStory&&!selectedChapter&&stories.length===0&&<div className="rounded-2xl border border-dashed border-[#cfc2b0] bg-white p-8 text-center"><BookOpen className="mx-auto text-[#5D3FD3]" size={38}/><h3 className="mt-3 text-xl font-black">The first stories are on their way</h3><p className="mt-2 text-sm text-[#796d83]">Once approved stories are published, they will appear here automatically.</p></div>}
      </main>
    </div>
    {dialog && <div className="fixed inset-0 z-[60] grid place-items-center bg-[#211a32]/55 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">INKREALM</p><h2 className="mt-1 text-xl font-black">{dialog==='reader-settings'?'Reader Settings':dialog==='feature-roadmap'?'Build Roadmap':dialog==='notifications'?'Notifications':dialog==='story-followed'?'Story Followed':'Sign in required'}</h2></div><button onClick={()=>setDialog(null)} aria-label="Close dialog" className="rounded-xl border p-2 hover:bg-stone-100"><X size={19}/></button></div>{dialog==='reader-settings'?<div className="mt-4 space-y-4"><div><label className="flex items-center justify-between text-sm font-extrabold">Text Size <span>{readerFontSize}px</span></label><input type="range" min={15} max={30} value={readerFontSize} onChange={e=>setReaderFontSize(Number(e.target.value))} className="mt-2 w-full"/></div><div><p className="text-sm font-extrabold">Reading Theme</p><div className="mt-2 grid grid-cols-3 gap-2">{(['parchment','white','night'] as const).map(theme=><button key={theme} onClick={()=>setReaderTheme(theme)} className={`rounded-xl border p-3 text-sm font-bold ${readerTheme===theme?'border-[#5D3FD3] bg-[#f0e9fb] text-[#5D3FD3]':'bg-white'}`}>{theme==='parchment'?'Parchment':theme==='white'?'White':'Night'}</button>)}</div></div><p className="text-xs text-[#81758a]">Settings apply to the current reading session.</p></div>:<p className="mt-4 text-sm leading-6 text-[#6d6278]">{dialog==='feature-roadmap'?'Core shell and shared data engine → reader/publishing → moderation → StoryVault → AI intelligence → community and analytics.':dialog==='story-followed'?'This story has been added to your Following shelf. Open My Library to find it again.':'Sign in to use your personal library, follow stories, profile settings, and account features.'}</p>}<button onClick={()=>{setDialog(null);if(!user)loginWithRedirect()}} className="mt-5 w-full rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white">Okay, got it</button></div></div>}
    <footer className="border-t border-[#e4dacb] bg-white/70 px-4 py-6 text-center text-xs text-[#81758a]"><div className="font-black tracking-widest text-[#5D3FD3]">INKREALM</div><p className="mt-1">Join the Story · Where Stories Come Alive</p><p className="mt-2">A reader-first home for stories and the creators who craft them.</p></footer>
  </div>;
}

function NavButton({item,active,onClick}:{item:{label:string;icon:any;key:string};active:boolean;onClick:()=>void}) {
  const Icon=item.icon;
  return <button onClick={onClick} className={`flex min-h-[46px] items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-extrabold transition ${active?'bg-[#5D3FD3] text-white shadow':'bg-[#faf8f3] text-[#554966] hover:bg-[#eee7fb] hover:text-[#4c30b6]'}`}><Icon size={17} className="shrink-0"/><span>{item.label}</span></button>;
}
function QuickCard({icon:Icon,title,subtitle,onClick}:{icon:any;title:string;subtitle:string;onClick:()=>void}) {
 return <button onClick={onClick} className="flex min-h-[88px] items-center gap-3 rounded-2xl border border-[#e4dacb] bg-white p-4 text-left shadow-sm hover:-translate-y-0.5 hover:border-[#5D3FD3]"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#f0e9fb] text-[#5D3FD3]"><Icon size={21}/></span><span><span className="block font-black">{title}</span><span className="mt-1 block text-xs text-[#81758a]">{subtitle}</span></span></button>;
}
function StoryShelf({title,subtitle,list,onOpen}:{title:string;subtitle:string;list:Story[];onOpen:(story:Story)=>void}) {
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-4 md:p-5"><div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-xl font-black">{title}</h2><p className="mt-1 text-xs text-[#81758a]">{subtitle}</p></div><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-bold text-[#5D3FD3]">{list.length} stories</span></div>{list.length?<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{list.map(story=><button key={story.id} onClick={()=>onOpen(story)} className="group overflow-hidden rounded-xl border border-[#e8dfd2] text-left hover:border-[#5D3FD3] hover:shadow-md"><div className="relative grid aspect-[3/4] place-items-center overflow-hidden bg-gradient-to-br from-[#4a2d9c] via-[#8060d8] to-[#d6b85c] text-white">{story.cover?<img src={story.cover} alt={story.title+' cover'} className="h-full w-full object-cover transition group-hover:scale-105"/>:<BookOpen size={32}/>}<span className="absolute bottom-2 left-2 rounded-lg bg-black/55 px-2 py-1 text-[10px] font-bold text-white">{story.status}</span></div><div className="p-3"><div className="line-clamp-2 min-h-10 text-sm font-black leading-5">{story.title}</div><div className="mt-1 truncate text-xs text-[#81758a]">{story.author}</div><div className="mt-2 flex items-center justify-between text-[11px] font-bold"><span className="text-[#a17b13]">★ {story.rating.toFixed(1)}</span><span>{story.chapterCount} ch.</span></div></div></button>)}</div>:<div className="rounded-xl bg-[#faf7f1] p-7 text-center"><BookOpen className="mx-auto text-[#9d8ab8]" size={30}/><p className="mt-2 font-bold">No published stories in this section yet</p><p className="mt-1 text-xs text-[#81758a]">Approved stories will appear here. Search the catalogue or return when authors publish.</p></div>}</section>;
}


function StorySubmitPanel({user,onComplete}:{user:any;onComplete:()=>void}) {
  const [title,setTitle]=useState('');
  const [synopsis,setSynopsis]=useState('');
  const [coverUrl,setCoverUrl]=useState('');
  const [genres,setGenres]=useState<string[]>([]);
  const [tags,setTags]=useState('');
  const [rights,setRights]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const choices=['Fantasy','Lord','System','Cultivation','Romance','Fanfiction','Adventure','Mystery','Sci-Fi'];
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();setBusy(true);setMessage('');
    try {
      const result=await createStorySubmission({data:{title,synopsis,coverUrl,genres,tags:tags.split(',').map(t=>t.trim()).filter(Boolean),rightsConfirmed:true}});
      setMessage('Submitted successfully. Your story is now in the review queue. Reference: '+result.id);
      setTitle('');setSynopsis('');setCoverUrl('');setGenres([]);setTags('');setRights(false);
    } catch(err) { setMessage(err instanceof Error?err.message:'Could not submit. Please check the fields and try again.'); }
    finally {setBusy(false);}
  };
  if(!user) return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">Submit a Story</h1><p className="mt-3 text-[#6d6278]">Sign in first to submit a work under your own author account.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in / Create Account</button></section>;
  return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><button onClick={onComplete} className="mb-4 inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-bold"><ArrowLeft size={17}/> Back to Writer Studio</button><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Author Submission</p><h1 className="mt-1 text-3xl font-black">Bring your story into the Realm</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6d6278]">Fill in the story details. Your submission stays private until the review team approves it. Submitting does not publish it immediately.</p>
    <form onSubmit={submit} className="mt-6 space-y-5"><div><label className="mb-1 block font-extrabold">Story title *</label><input required minLength={2} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} className="w-full rounded-xl border p-3 outline-none focus:border-[#5D3FD3]" placeholder="Give your story a memorable title"/></div><div><label className="mb-1 block font-extrabold">Synopsis *</label><textarea required minLength={30} maxLength={6000} rows={6} value={synopsis} onChange={e=>setSynopsis(e.target.value)} className="w-full rounded-xl border p-3 outline-none focus:border-[#5D3FD3]" placeholder="Tell readers what makes this story worth opening…"/></div><div><label className="mb-1 block font-extrabold">Cover image URL (optional)</label><input type="url" value={coverUrl} onChange={e=>setCoverUrl(e.target.value)} className="w-full rounded-xl border p-3 outline-none focus:border-[#5D3FD3]" placeholder="https://…"/></div><div><label className="mb-2 block font-extrabold">Choose genres * (up to 5)</label><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{choices.map(g=><label key={g} className="flex cursor-pointer items-center gap-2 rounded-xl border bg-[#faf8f3] p-3 text-sm font-bold"><input type="checkbox" checked={genres.includes(g)} disabled={!genres.includes(g)&&genres.length>=5} onChange={e=>setGenres(prev=>e.target.checked?[...prev,g]:prev.filter(x=>x!==g))}/>{g}</label>)}</div></div><div><label className="mb-1 block font-extrabold">Story tags (comma-separated)</label><input value={tags} onChange={e=>setTags(e.target.value)} className="w-full rounded-xl border p-3 outline-none focus:border-[#5D3FD3]" placeholder="Kingdom Building, Anti-Hero, Smart MC"/></div><label className="flex items-start gap-3 rounded-xl border border-[#e4dacb] bg-[#faf7f1] p-4 text-sm leading-6"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)} className="mt-1"/><span>I confirm that I own or have permission to publish this work, and that the submission follows INKREALM’s content and rights rules. *</span></label><button disabled={busy||!rights||genres.length===0} className="min-h-12 w-full rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Submitting…':'Submit for Review'}</button>{message&&<div role="status" className="rounded-xl bg-[#f0e9fb] p-4 text-sm font-bold text-[#4c30b6]">{message}</div>}</form></section>;
}

function AuthorDashboard({user,onSubmit,onManage}:{user:any;onSubmit:()=>void;onManage:(id:string)=>void}) {
 const [works,setWorks]=useState<Awaited<ReturnType<typeof listMyStories>>>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const publish=async(id:string)=>{setError('');setNotice('');try{await publishApprovedStory({data:{storyId:id}});setWorks(await listMyStories());setNotice('Story published and is now available in public discovery.');}catch(e){setError(e instanceof Error?e.message:'Could not publish this story.');}};
 useEffect(()=>{if(!user)return;setLoading(true);listMyStories().then(setWorks).catch(e=>setError(e instanceof Error?e.message:'Could not load your works')).finally(()=>setLoading(false));},[user]);
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">Writer Studio</h1><p className="mt-3 text-[#6d6278]">Sign in to create a story, manage drafts and open your author workspace.</p><button onClick={()=>loginWithRedirect()} className="mt-5 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in / Create Account</button></section>;
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Creator Mode</p><h1 className="mt-1 text-3xl font-black">Your Writer Studio</h1><p className="mt-2 text-sm text-[#6d6278]">Welcome, {user.name||'Author'}. Your stories and submissions belong to your account.</p></div><button onClick={onSubmit} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#5D3FD3] px-5 font-extrabold text-white"><PenLine size={18}/> Submit a Story</button></div><div className="mt-6 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#f0e9fb] p-4"><div className="text-xs font-bold text-[#6c55b8]">Your Works</div><div className="mt-1 text-2xl font-black">{works.length}</div></div><div className="rounded-xl bg-[#f5f1e8] p-4"><div className="text-xs font-bold text-[#80705b]">In Review</div><div className="mt-1 text-2xl font-black">{works.filter(w=>w.status==='Submitted'||w.status==='Under Review').length}</div></div><div className="rounded-xl bg-[#f4e7bd] p-4"><div className="text-xs font-bold text-[#80631b]">Published</div><div className="mt-1 text-2xl font-black">{works.filter(w=>w.status==='Published').length}</div></div></div><div className="mt-6"><h2 className="text-xl font-black">My Stories</h2>{loading?<p className="py-6 text-sm">Loading your author shelf…</p>:error?<p className="mt-3 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>:works.length?<div className="mt-3 space-y-3">{works.map(w=><div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e4dacb] p-4"><div><div className="font-extrabold">{w.title}</div><div className="mt-1 text-xs text-[#81758a]">{w.chapters} chapters · {w.id}</div></div><div className="flex items-center gap-2"><span className="rounded-full bg-[#f0e9fb] px-3 py-1.5 text-xs font-extrabold text-[#5D3FD3]">{w.status}</span>{w.status==='Approved'&&<button onClick={()=>publish(w.id)} className="rounded-lg bg-[#256d46] px-3 py-2 text-xs font-extrabold text-white">Publish Story</button>}<button onClick={()=>onManage(w.id)} className="rounded-lg border border-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-[#5D3FD3]">Manage Chapters</button></div></div>)}</div>:<div className="mt-3 rounded-xl border border-dashed p-7 text-center"><BookOpen className="mx-auto text-[#5D3FD3]" size={32}/><h3 className="mt-2 font-black">Your author shelf is ready</h3><p className="mt-1 text-sm text-[#81758a]">Create your first story submission to get started.</p><button onClick={onSubmit} className="mt-4 rounded-xl border border-[#5D3FD3] px-4 py-2 font-bold text-[#5D3FD3]">Create My First Story</button></div>}{notice&&<p role="status" className="mt-4 rounded-xl bg-green-50 p-4 text-sm font-bold text-green-800">{notice}</p>}</div></section>;
}

function ChapterStudio({user,storyId,onBack}:{user:any;storyId:string|null;onBack:()=>void}) {
 const [chapters,setChapters]=useState<Awaited<ReturnType<typeof listMyChapters>>>([]);
 const [active,setActive]=useState<string|null>(null);
 const [title,setTitle]=useState('');
 const [body,setBody]=useState('');
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const [recoveryReady,setRecoveryReady]=useState(false);
 const [versions,setVersions]=useState<Awaited<ReturnType<typeof listChapterDraftVersions>>>([]);
 const [versionLabel,setVersionLabel]=useState('Checkpoint');
 const selected=chapters.find(c=>c.id===active);
 const recoveryKey='inkrealm-draft-recovery:'+user?.id+':'+storyId+':'+(active??'new');
 const recoveryHydrated=useRef('');
 const refreshVersions=async(id=active)=>{if(id)setVersions(await listChapterDraftVersions({data:{chapterId:id}}));else setVersions([]);};
 useEffect(()=>{if(!user||!storyId)return;setLoading(true);listMyChapters({data:{storyId}}).then(setChapters).catch(e=>setMessage(e instanceof Error?e.message:'Unable to load chapters')).finally(()=>setLoading(false));},[user,storyId]);
 useEffect(()=>{if(!user||!storyId)return;setRecoveryReady(false);recoveryHydrated.current='';try{const raw=localStorage.getItem(recoveryKey);if(raw){const saved=JSON.parse(raw) as {title:string;body:string;savedAt:number};const serverBody=selected?.body??'';if((saved.body!==serverBody||saved.title!==(selected?.title??''))&&window.confirm('A browser recovery draft is newer than the saved chapter. Restore it into the editor?')){setTitle(saved.title??'');setBody(saved.body??'');setMessage('Recovered an unsaved browser draft. Save it to keep it in your account.');}}}catch{}recoveryHydrated.current=recoveryKey;setRecoveryReady(true);},[recoveryKey]);
 useEffect(()=>{if(!recoveryReady||recoveryHydrated.current!==recoveryKey)return;const timer=window.setTimeout(()=>{try{localStorage.setItem(recoveryKey,JSON.stringify({title,body,savedAt:Date.now()}));}catch{setMessage('Browser recovery storage is full or unavailable; please use Save Draft.');}},1200);return()=>window.clearTimeout(timer);},[title,body,recoveryReady,recoveryKey]);
 if(!user||!storyId)return <section className="rounded-2xl bg-white p-6"><h1 className="text-2xl font-black">Chapter Workshop</h1><p className="mt-2">Select one of your stories from Writer Studio.</p><button onClick={onBack} className="mt-4 rounded-xl border px-4 py-2 font-bold">Back to Writer Studio</button></section>;
 const openChapter=(chapter:typeof chapters[number])=>{setActive(chapter.id);setTitle(chapter.title);setBody(chapter.body);setMessage('');void refreshVersions(chapter.id).catch(()=>setVersions([]));};
 const save=async(submit=false)=>{
   setSaving(true);setMessage('');
   try {
     let id=active;
     if(!id){const result=await saveChapterDraft({data:{storyId,title,body}});id=result.id;setActive(id);}
     else await saveChapterDraft({data:{storyId,chapterId:id,title,body}});
     const refreshed=await listMyChapters({data:{storyId}});setChapters(refreshed);if(id)await refreshVersions(id);try{localStorage.removeItem(recoveryKey);}catch{}
     if(submit&&id){await submitChapterForReview({data:{chapterId:id}});setChapters(await listMyChapters({data:{storyId}}));setMessage('Chapter sent to moderation. It will appear publicly only after approval and publication.');setActive(null);setTitle('');setBody('');}
     else setMessage('Draft saved. Your original text is stored in your chapter record.');
   } catch(e){setMessage(e instanceof Error?e.message:'Could not save chapter');}
   finally{setSaving(false);}
 };
 const publishChapter=async(id:string)=>{setSaving(true);setMessage('');try{await publishApprovedChapter({data:{chapterId:id}});setChapters(await listMyChapters({data:{storyId}}));setMessage('Chapter published. It is now available to readers.');}catch(e){setMessage(e instanceof Error?e.message:'Chapter could not be published.');}finally{setSaving(false);}};
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><button onClick={onBack} className="mb-4 inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-bold"><ArrowLeft size={17}/> Writer Studio</button><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Manuscript</p><h1 className="mt-1 text-3xl font-black">Chapter Workshop</h1><p className="mt-2 text-sm text-[#6d6278]">Write, save a private draft, then submit it for review.</p></div><button onClick={()=>{setActive(null);setTitle('');setBody('');setMessage('New chapter draft')}} className="rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white">+ New Chapter</button></div>
 <div className="mt-6 grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]"><aside className="rounded-xl border bg-[#faf8f3] p-3"><h2 className="mb-3 font-black">Chapter List</h2>{loading?<p className="p-3 text-sm">Loading…</p>:chapters.length?chapters.map(ch=><div key={ch.id} className="mb-2"><button onClick={()=>openChapter(ch)} className={`block w-full rounded-lg border p-3 text-left ${active===ch.id?'border-[#5D3FD3] bg-[#eee7fb]':'bg-white'}`}><span className="block text-sm font-extrabold">{ch.number}. {ch.title}</span><span className="mt-1 block text-xs text-[#81758a]">{ch.status} · {ch.words} words</span></button>{ch.status==='Approved'&&<button disabled={saving} onClick={()=>publishChapter(ch.id)} className="mt-1 w-full rounded-lg bg-[#256d46] px-3 py-2 text-xs font-extrabold text-white">Publish Chapter</button>}</div>):<p className="rounded-lg bg-white p-3 text-xs text-[#81758a]">No chapters yet. Create your first draft.</p>}</aside>
 <div className="min-w-0"><label className="mb-1 block font-extrabold">Chapter title</label><input value={title} onChange={e=>setTitle(e.target.value)} maxLength={180} className="mb-4 w-full rounded-xl border p-3 outline-none focus:border-[#5D3FD3]" placeholder="Chapter title"/><div className="mb-2 flex flex-wrap gap-2"><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-extrabold">Import .txt / .md<input type="file" accept=".txt,.md,text/plain,text/markdown" className="sr-only" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>2*1024*1024){setMessage('Import is limited to 2 MB per text or Markdown file.');return;}setBody(await file.text());setMessage('Text imported into this draft. Save Draft to persist it to your account.');}catch{setMessage('Could not read this text file.');}finally{e.currentTarget.value='';}}}/></label><button type="button" onClick={()=>{const blob=new Blob([body],{type:'text/markdown;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=(title.trim()||'chapter').replace(/[\\/:*?"<>|]+/g,'_')+'.md';a.click();URL.revokeObjectURL(url);}} className="rounded-lg border px-3 py-2 text-xs font-extrabold">Export .md</button></div><label className="mb-1 block font-extrabold">Manuscript text</label><textarea value={body} onChange={e=>setBody(e.target.value)} rows={22} className="w-full rounded-xl border p-4 font-serif text-base leading-7 outline-none focus:border-[#5D3FD3]" placeholder="Write your chapter here…"/><div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-[#81758a]"><span>{body.trim()?body.trim().split(/\s+/).length:0} words · {selected?.status??'New draft'}</span><span>{saving?'Saving…':'Draft editor'}</span></div><div className="mt-4 flex flex-wrap gap-3"><button disabled={saving||!title.trim()} onClick={()=>save(false)} className="rounded-xl border border-[#5D3FD3] px-5 py-3 font-extrabold text-[#5D3FD3] disabled:opacity-50">{saving?'Saving…':'Save Draft'}</button><button disabled={saving||!title.trim()||!body.trim()||!active&&body.trim().length<1} onClick={()=>save(true)} className="rounded-xl bg-[#5D3FD3] px-5 py-3 font-extrabold text-white disabled:opacity-50">Save & Submit for Review</button></div>
 {active&&selected?.status==='Draft'&&<section className="mt-6 rounded-xl border border-[#e4dacb] bg-[#faf7f1] p-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">Draft Vault · Version History</h2><p className="mt-1 text-xs text-[#81758a]">Saved edits create a safety version automatically. Restore keeps another backup first.</p></div>
  <div className="flex gap-2"><input value={versionLabel} onChange={e=>setVersionLabel(e.target.value)} maxLength={120} className="min-w-0 rounded-lg border bg-white px-3 py-2 text-sm" aria-label="Version name"/><button disabled={saving||!versionLabel.trim()} onClick={async()=>{setSaving(true);try{await createChapterDraftVersion({data:{chapterId:active,label:versionLabel.trim()}});await refreshVersions(active);setMessage('Version checkpoint saved.');}catch(e){setMessage(e instanceof Error?e.message:'Could not save version.');}finally{setSaving(false);}}} className="rounded-lg bg-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-white">Save Version</button></div></div>
  {versions.length?<div className="mt-3 space-y-2">{versions.map(v=><div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-3"><div className="min-w-0"><div className="truncate text-sm font-extrabold">{v.label}</div><div className="mt-1 text-xs text-[#81758a]">{v.words.toLocaleString()} words · {v.reason||'Saved snapshot'} · {v.createdAt?new Date(v.createdAt).toLocaleString():''}</div></div><button disabled={saving} onClick={async()=>{if(!window.confirm('Restore this version? Your current draft will first be saved as a safety version.'))return;setSaving(true);try{await restoreChapterDraftVersion({data:{versionId:v.id,confirmation:true}});const latest=await listMyChapters({data:{storyId}});setChapters(latest);const restored=latest.find(ch=>ch.id===active);if(restored){setTitle(restored.title);setBody(restored.body);}await refreshVersions(active);setMessage('Version restored; a safety copy of the previous draft was preserved.');}catch(e){setMessage(e instanceof Error?e.message:'Restore failed.');}finally{setSaving(false);}}} className="rounded-lg border border-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-[#5D3FD3]">Restore</button></div>)}</div>:<p className="mt-3 rounded-lg bg-white p-3 text-sm text-[#81758a]">No checkpoints yet. Save a version before a major rewrite.</p>}
 </section>}
 {message&&<p role="status" className="mt-4 rounded-xl bg-[#f0e9fb] p-4 text-sm font-bold text-[#4c30b6]">{message}</p>}</div></div></section>;
}

function ReaderLibrary({user,onOpen}:{user:any;onOpen:(story:Story)=>void}) {
 const [items,setItems]=useState<Awaited<ReturnType<typeof listMyLibrary>>>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{if(!user)return;setLoading(true);listMyLibrary().then(setItems).catch(e=>setError(e instanceof Error?e.message:'Could not load library')).finally(()=>setLoading(false));},[user]);
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">My Library</h1><p className="mt-2 text-[#6d6278]">Sign in to save stories and keep your reading shelf across devices.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in / Join</button></section>;
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Reader Shelf</p><h1 className="mt-1 text-3xl font-black">My Library</h1><p className="mt-2 text-sm text-[#6d6278]">Stories you follow and save are gathered here.</p>{loading?<p className="py-8">Loading your shelf…</p>:error?<p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>:items.length?<div className="mt-5"><StoryShelf title="Following & Saved" subtitle="Your personal story shelf" list={items as Story[]} onOpen={onOpen}/></div>:<div className="mt-5 rounded-xl border border-dashed p-8 text-center"><Library className="mx-auto text-[#5D3FD3]" size={34}/><h2 className="mt-3 font-black">Your shelf is waiting</h2><p className="mt-1 text-sm text-[#81758a]">Open a story and press Follow / Save to add it here.</p><button onClick={()=>window.scrollTo({top:0,behavior:'smooth'})} className="mt-4 rounded-xl border px-4 py-2 font-bold">Explore Stories</button></div>}</section>;
}

function ProfilePanel({user}:{user:any}) {
 const {upload,isUploading}=useUpload();
 const [image,setImage]=useState(user?.image??'');
 const [firstName,setFirstName]=useState(user?.firstName??'');
 const [lastName,setLastName]=useState(user?.lastName??'');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const changePhoto=async(file?:File)=>{
   if(!file)return;
   if(!file.type.startsWith('image/')){setMessage('Please choose an image file.');return;}
   if(file.size>5*1024*1024){setMessage('Profile pictures must be 5 MB or smaller.');return;}
   setBusy(true);setMessage('');
   try{const result=await upload(file);await saveMyProfile({data:{firstName,lastName,image:result.url}});setImage(result.url);setMessage('Profile picture updated successfully.');}
   catch(e){setMessage(e instanceof Error?e.message:'Unable to upload this picture.');}
   finally{setBusy(false);}
 };
 const saveName=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{await saveMyProfile({data:{firstName,lastName}});setMessage('Profile updated.');}catch(e){setMessage(e instanceof Error?e.message:'Could not update profile.');}finally{setBusy(false);}};
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">My Profile</h1><p className="mt-2">Sign in to manage your profile picture and account name.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in</button></section>;
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Account Settings</p><h1 className="mt-1 text-3xl font-black">My Profile</h1><div className="mt-6 flex flex-wrap items-center gap-5 rounded-2xl bg-[#faf7f1] p-5"><div className="grid h-24 w-24 place-items-center overflow-hidden rounded-full border-4 border-white bg-[#e9e1f8] text-[#5D3FD3] shadow">{image?<img src={image} alt="Your profile picture" className="h-full w-full object-cover"/>:<UserRound size={38}/>}</div><div><div className="font-extrabold">Profile Picture</div><p className="mt-1 text-sm text-[#81758a]">Choose a photo that represents you. PNG, JPG or WEBP · max 5 MB.</p><label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#5D3FD3] px-4 py-2.5 font-bold text-white">{isUploading||busy?'Uploading…':'Choose Profile Picture'}<input type="file" accept="image/*" disabled={isUploading||busy} className="sr-only" onChange={e=>changePhoto(e.target.files?.[0])}/></label></div></div><form onSubmit={saveName} className="mt-6 max-w-xl space-y-4"><div><label className="mb-1 block font-extrabold">First Name</label><input value={firstName} onChange={e=>setFirstName(e.target.value)} className="w-full rounded-xl border p-3"/></div><div><label className="mb-1 block font-extrabold">Last Name</label><input value={lastName} onChange={e=>setLastName(e.target.value)} className="w-full rounded-xl border p-3"/></div><div><label className="mb-1 block font-extrabold">Account Email</label><input readOnly value={user.email??''} className="w-full rounded-xl border bg-stone-50 p-3 text-[#81758a]"/><p className="mt-1 text-xs text-[#81758a]">Email changes are managed through your sign-in provider.</p></div><button disabled={busy||isUploading} className="rounded-xl border border-[#5D3FD3] px-5 py-3 font-extrabold text-[#5D3FD3]">Save Profile</button>{message&&<p role="status" className="rounded-xl bg-[#f0e9fb] p-3 text-sm font-bold text-[#4c30b6]">{message}</p>}</form></section>;
}

function AdminPanel({user}:{user:any}) {
 const [roles,setRoles]=useState<string[]>([]);
 const [queue,setQueue]=useState<Awaited<ReturnType<typeof listModerationQueue>>>([]);
 const [notes,setNotes]=useState('Reviewed against INKREALM submission and rights rules.');
 const [loading,setLoading]=useState(false);
 const [message,setMessage]=useState('');
 const [busyId,setBusyId]=useState('');
 const refresh=async()=>{
   if(!user)return;
   setLoading(true);setMessage('');
   try{const r=await getMyPlatformRole();setRoles(r);if(r.some(x=>['Owner','Admin','Moderator'].includes(x)))setQueue(await listModerationQueue());else setQueue([]);}
   catch(e){setMessage(e instanceof Error?e.message:'You do not have access to the moderation queue.');}
   finally{setLoading(false);}
 };
 useEffect(()=>{void refresh();},[user]);
 const claim=async()=>{setLoading(true);setMessage('');try{await claimPlatformOwner();setMessage('Protected Owner role activated for this account.');await refresh();}catch(e){setMessage(e instanceof Error?e.message:'Owner setup could not be completed.');}finally{setLoading(false);}};
 const decide=async(caseId:string,decision:'Approve'|'Reject')=>{setBusyId(caseId);setMessage('');try{await reviewSubmission({data:{caseId,decision,notes}});setMessage('Review recorded: '+decision+'.');await refresh();}catch(e){setMessage(e instanceof Error?e.message:'Could not record the review.');}finally{setBusyId('');}};
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">Admin & Moderation</h1><p className="mt-2">Sign in with the configured platform owner or staff account.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in</button></section>;
 const canReview=roles.some(x=>['Owner','Admin','Moderator'].includes(x));
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Protected Platform Operations</p><h1 className="mt-1 text-3xl font-black">Admin & Moderation</h1><div className="mt-5 rounded-2xl border border-[#e4dacb] bg-[#faf7f1] p-5"><h2 className="font-black">Owner Account Setup</h2><p className="mt-2 text-sm leading-6 text-[#6d6278]">The platform owner is protected. Before claiming ownership, configure the secret <code>ZITE_INKREALM_OWNER_EMAIL</code> in your Zite workspace Settings → Secrets with the owner’s sign-in email. This avoids letting the first visitor claim admin access.</p><button disabled={loading} onClick={claim} className="mt-4 rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white disabled:opacity-50">Verify & Claim Owner Role</button></div><div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"><div><div className="font-extrabold">Your Platform Access</div><div className="mt-1 text-sm text-[#81758a]">{roles.length?roles.join(', '):'No platform staff role assigned'}</div></div><button onClick={()=>void refresh()} className="rounded-xl border px-4 py-2 font-bold">Refresh Access</button></div>{message&&<p role="status" className="mt-4 rounded-xl bg-[#f0e9fb] p-4 text-sm font-bold text-[#4c30b6]">{message}</p>}
 <div className="mt-7"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black">Submission Review Queue</h2><span className="rounded-full bg-[#f4e7bd] px-3 py-1 text-xs font-extrabold text-[#80631b]">{queue.length} pending</span></div>{!canReview?<p className="mt-3 rounded-xl bg-[#faf7f1] p-4 text-sm leading-6 text-[#6d6278]">Review tools are locked until a protected Owner, Admin, or Moderator role is assigned. Authors cannot approve their own submissions.</p>:loading?<p className="py-5">Loading moderation queue…</p>:queue.length?<><label className="mt-4 block text-sm font-extrabold">Reviewer notes (required)</label><textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-xl border p-3"/><div className="mt-4 space-y-3">{queue.map(item=><article key={item.caseId} className="rounded-2xl border border-[#e4dacb] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="font-black">{item.targetType}: {item.title}</div><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-bold text-[#5D3FD3]">{item.status}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#6d6278]">{item.content}</p><div className="mt-3 flex flex-wrap gap-2"><button disabled={busyId===item.caseId||notes.trim().length<3} onClick={()=>decide(item.caseId,'Approve')} className="rounded-xl bg-[#256d46] px-4 py-2.5 font-extrabold text-white disabled:opacity-50">Approve</button><button disabled={busyId===item.caseId||notes.trim().length<3} onClick={()=>decide(item.caseId,'Reject')} className="rounded-xl border border-red-300 px-4 py-2.5 font-extrabold text-red-700 disabled:opacity-50">Reject</button></div></article>)}</div></>:<div className="mt-3 rounded-xl border border-dashed p-7 text-center"><ShieldCheck className="mx-auto text-[#5D3FD3]" size={32}/><p className="mt-2 font-black">Review queue is clear</p><p className="mt-1 text-sm text-[#81758a]">New submissions appear here for authorized reviewers.</p></div>}</div></section>;
}

function StoryVaultPanel({user}:{user:any}) {
 const [works,setWorks]=useState<Awaited<ReturnType<typeof listMyStories>>>([]);
 const [storyId,setStoryId]=useState('GLOBAL');
 const [entries,setEntries]=useState<Awaited<ReturnType<typeof listMyStoryKnowledge>>>([]);
 const [type,setType]=useState<'Story Bible'|'Character'|'World Entity'|'Timeline Event'|'Author Rule'|'Task'|'Plot Idea'|'Research Note'>('Story Bible');
 const [title,setTitle]=useState('');
 const [content,setContent]=useState('');
 const [status,setStatus]=useState<'Draft'|'Canon'|'Archived'>('Draft');
 const [editId,setEditId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const types=['Story Bible','Character','World Entity','Timeline Event','Author Rule','Task','Plot Idea','Research Note'] as const;
 useEffect(()=>{if(!user)return;listMyStories().then(setWorks).catch(e=>setMessage(e instanceof Error?e.message:'Unable to load works'));},[user]);
 const refresh=async(id=storyId)=>{setEntries(await listMyStoryKnowledge({data:{storyId:id}}));};
 useEffect(()=>{if(user)refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load StoryVault'));},[user,storyId]);
 const reset=()=>{setEditId(null);setTitle('');setContent('');setStatus('Draft');setType('Story Bible');};
 const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{if(editId)await updateStoryKnowledge({data:{entryId:editId,title,content,status}});else await createStoryKnowledge({data:{storyId,type,title,content}});await refresh();reset();setMessage(editId?'Entry updated.':'Entry saved to your private StoryVault.');}catch(err){setMessage(err instanceof Error?err.message:'Could not save this entry.');}finally{setBusy(false);}};
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">StoryVault</h1><p className="mt-2">Sign in to keep your private story notes and canon safe.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in</button></section>;
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Creator Intelligence · Private Workspace</p><h1 className="mt-1 text-3xl font-black">StoryVault</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6d6278]">Build your story bible, characters, places, timeline notes, plot ideas and persistent Author Rules. Entries stay private to you and the selected work.</p><div className="mt-5"><label className="mb-1 block font-extrabold">Choose a work or account-wide rules</label><select value={storyId} onChange={e=>{setStoryId(e.target.value);reset();}} className="w-full rounded-xl border bg-white p-3"><option value="GLOBAL">Account-wide Author Rules / Private Notes</option>{works.map(w=><option key={w.id} value={w.id}>{w.title} · {w.status}</option>)}</select></div><div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"><form onSubmit={save} className="rounded-2xl border border-[#e4dacb] bg-[#faf7f1] p-4"><div className="flex items-center justify-between gap-2"><h2 className="font-black">{editId?'Edit Entry':'Add Knowledge'}</h2><button type="button" onClick={reset} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-bold">Clear / New</button></div><label className="mt-4 block text-sm font-extrabold">Entry Type</label><select disabled={!!editId} value={type} onChange={e=>setType(e.target.value as typeof type)} className="mt-1 w-full rounded-xl border bg-white p-3">{types.map(t=><option key={t}>{t}</option>)}</select><label className="mt-4 block text-sm font-extrabold">Title</label><input required value={title} onChange={e=>setTitle(e.target.value)} maxLength={180} className="mt-1 w-full rounded-xl border bg-white p-3" placeholder={type==='Author Rule'?'e.g. Always use close third-person POV':'Entry name'}/><label className="mt-4 block text-sm font-extrabold">Notes / Details</label><textarea required value={content} onChange={e=>setContent(e.target.value)} rows={9} className="mt-1 w-full rounded-xl border bg-white p-3 leading-6" placeholder="Write down what must remain consistent…"/>{editId&&<><label className="mt-4 block text-sm font-extrabold">Canon Status</label><select value={status} onChange={e=>setStatus(e.target.value as typeof status)} className="mt-1 w-full rounded-xl border bg-white p-3"><option>Draft</option><option>Canon</option><option>Archived</option></select></>}<button disabled={busy||!title.trim()||!content.trim()} className="mt-4 w-full rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Saving…':editId?'Save Changes':'Add to StoryVault'}</button>{message&&<p role="status" className="mt-3 rounded-xl bg-[#eee7fb] p-3 text-sm font-bold text-[#4c30b6]">{message}</p>}</form><div><div className="flex items-center justify-between gap-2"><h2 className="text-xl font-black">Your Knowledge Pages</h2><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-extrabold text-[#5D3FD3]">{entries.length}</span></div>{entries.length?<div className="mt-3 space-y-3">{entries.map(entry=><article key={entry.id} className="rounded-xl border border-[#e4dacb] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="font-black">{entry.title}</div><span className="rounded-full bg-[#f4e7bd] px-2.5 py-1 text-[10px] font-extrabold text-[#80631b]">{entry.status}</span></div><div className="mt-1 text-xs font-bold text-[#81758a]">{entry.type} · {entry.storyId==='GLOBAL'?'Account-wide':works.find(w=>w.id===entry.storyId)?.title??'Story'}</div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#6d6278]">{entry.content}</p><button onClick={()=>{setEditId(entry.id);setTitle(entry.title);setContent(entry.content);setStatus(entry.status==='Canon'?'Canon':entry.status==='Archived'?'Archived':'Draft');setType(entry.type as typeof type);}} className="mt-3 rounded-lg border border-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-[#5D3FD3]">Edit Entry / Set Canon</button></article>)}</div>:<div className="mt-3 rounded-xl border border-dashed p-7 text-center"><BookOpen className="mx-auto text-[#5D3FD3]" size={32}/><h3 className="mt-2 font-black">Your story knowledge starts here</h3><p className="mt-1 text-sm text-[#81758a]">Create your first entry. Save Author Rules in the account-wide space.</p></div>}</div></div></section>;
}


function AuthorPlanningPanel({user}:{user:any}) {
 const [works,setWorks]=useState<Awaited<ReturnType<typeof listMyStories>>>([]);
 const [project,setProject]=useState('GLOBAL');
 const [tasks,setTasks]=useState<Awaited<ReturnType<typeof listMyAuthorTasks>>>([]);
 const [goals,setGoals]=useState<Awaited<ReturnType<typeof listMyWritingGoals>>>([]);
 const [taskTitle,setTaskTitle]=useState(''),[taskDetails,setTaskDetails]=useState(''),[priority,setPriority]=useState<'Low'|'Normal'|'High'|'Urgent'>('Normal'),[dueDate,setDueDate]=useState('');
 const [goalName,setGoalName]=useState('Writing goal'),[goalTarget,setGoalTarget]=useState('1000'),[period,setPeriod]=useState<'Daily'|'Weekly'|'Monthly'|'Project'>('Daily');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const refresh=async(id=project)=>{const [t,g]=await Promise.all([listMyAuthorTasks({data:{storyId:id}}),listMyWritingGoals({data:{storyId:id}})]);setTasks(t);setGoals(g);};
 useEffect(()=>{if(user){listMyStories().then(setWorks).catch(()=>{});refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load planning workspace'));}},[user]);
 useEffect(()=>{if(user)refresh(project).catch(e=>setMessage(e instanceof Error?e.message:'Unable to refresh tasks'));},[project,user]);
 if(!user)return <section className="rounded-2xl border bg-white p-7"><h1 className="text-2xl font-black">Tasks & Goals</h1><p className="mt-2">Sign in to manage your private author planning workspace.</p><button onClick={()=>loginWithRedirect()} className="mt-4 rounded-xl bg-[#5D3FD3] px-5 py-3 font-bold text-white">Sign in</button></section>;
 const addTask=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{await createMyAuthorTask({data:{title:taskTitle,storyId:project,details:taskDetails,priority,dueDate}});setTaskTitle('');setTaskDetails('');setDueDate('');await refresh();setMessage('Task added to your private plan.');}catch(e){setMessage(e instanceof Error?e.message:'Could not create task.');}finally{setBusy(false);}};
 const addGoal=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setMessage('');try{await createMyWritingGoal({data:{name:goalName,storyId:project,period,target:Number(goalTarget)}});await refresh();setMessage('Writing goal created.');}catch(e){setMessage(e instanceof Error?e.message:'Could not create goal.');}finally{setBusy(false);}};
 return <section className="rounded-2xl border border-[#e4dacb] bg-white p-5 md:p-8"><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Author Planning Workspace</p><h1 className="mt-1 text-3xl font-black">Tasks & Writing Goals</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6d6278]">Organize deadlines, manuscript milestones and measurable writing targets. Every task and goal is private to your account.</p>
 <label className="mt-5 block text-sm font-extrabold">Project scope</label><select value={project} onChange={e=>setProject(e.target.value)} className="mt-1 w-full rounded-xl border bg-white p-3"><option value="GLOBAL">Account-wide</option>{works.map(w=><option key={w.id} value={w.id}>{w.title}</option>)}</select>
 <div className="mt-6 grid gap-5 lg:grid-cols-2"><form onSubmit={addTask} className="rounded-2xl border bg-[#faf7f1] p-4"><h2 className="flex items-center gap-2 font-black"><ListTodo size={19}/> Add Task</h2><label className="mt-3 block text-sm font-bold">Task title</label><input required value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} maxLength={180} className="mt-1 w-full rounded-xl border bg-white p-3"/><label className="mt-3 block text-sm font-bold">Details</label><textarea value={taskDetails} onChange={e=>setTaskDetails(e.target.value)} rows={3} maxLength={4000} className="mt-1 w-full rounded-xl border bg-white p-3"/><div className="mt-3 grid grid-cols-2 gap-3"><div><label className="block text-sm font-bold">Priority</label><select value={priority} onChange={e=>setPriority(e.target.value as typeof priority)} className="mt-1 w-full rounded-xl border bg-white p-3">{['Low','Normal','High','Urgent'].map(x=><option key={x}>{x}</option>)}</select></div><div><label className="block text-sm font-bold">Due date</label><input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} className="mt-1 w-full rounded-xl border bg-white p-3"/></div></div><button disabled={busy||!taskTitle.trim()} className="mt-4 w-full rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Saving…':'Create Task'}</button></form>
 <form onSubmit={addGoal} className="rounded-2xl border bg-[#faf7f1] p-4"><h2 className="flex items-center gap-2 font-black"><Target size={19}/> Set Writing Goal</h2><label className="mt-3 block text-sm font-bold">Goal name</label><input required value={goalName} onChange={e=>setGoalName(e.target.value)} maxLength={180} className="mt-1 w-full rounded-xl border bg-white p-3"/><div className="mt-3 grid grid-cols-2 gap-3"><div><label className="block text-sm font-bold">Period</label><select value={period} onChange={e=>setPeriod(e.target.value as typeof period)} className="mt-1 w-full rounded-xl border bg-white p-3">{['Daily','Weekly','Monthly','Project'].map(x=><option key={x}>{x}</option>)}</select></div><div><label className="block text-sm font-bold">Target words</label><input type="number" min={1} max={10000000} required value={goalTarget} onChange={e=>setGoalTarget(e.target.value)} className="mt-1 w-full rounded-xl border bg-white p-3"/></div></div><button disabled={busy||Number(goalTarget)<1} className="mt-4 w-full rounded-xl bg-[#D4AF37] px-4 py-3 font-extrabold text-[#3d2d12] disabled:opacity-50">Create Writing Goal</button><p className="mt-2 text-xs text-[#81758a]">Progress is tracked here and can be updated as you write.</p></form></div>
 <div className="mt-7 grid gap-5 lg:grid-cols-2"><div><div className="flex items-center justify-between"><h2 className="text-xl font-black">Task Board</h2><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-bold text-[#5D3FD3]">{tasks.length}</span></div>{tasks.length?<div className="mt-3 space-y-3">{tasks.map(t=><article key={t.id} className="rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-extrabold">{t.title}</h3><span className="rounded-full bg-[#f4e7bd] px-2.5 py-1 text-xs font-bold">{t.priority}</span></div>{t.details&&<p className="mt-2 whitespace-pre-wrap text-sm text-[#6d6278]">{t.details}</p>}<div className="mt-3 flex flex-wrap items-center gap-2"><select value={t.status} onChange={async e=>{try{await updateMyAuthorTask({data:{taskId:t.id,status:e.target.value as 'To Do'|'In Progress'|'Done'|'Cancelled'}});await refresh();}catch(err){setMessage(err instanceof Error?err.message:'Task status update failed.');}}} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold">{['To Do','In Progress','Done','Cancelled'].map(s=><option key={s}>{s}</option>)}</select><span className="text-xs text-[#81758a]">{t.dueDate?'Due '+t.dueDate:'No due date'}</span></div></article>)}</div>:<p className="mt-3 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#81758a]">No tasks yet. Add your next writing or publishing action.</p>}</div>
 <div><div className="flex items-center justify-between"><h2 className="text-xl font-black">Writing Goals</h2><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-bold text-[#5D3FD3]">{goals.length}</span></div>{goals.length?<div className="mt-3 space-y-3">{goals.map(g=><article key={g.id} className="rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-extrabold">{g.name}</h3><span className="text-xs font-bold text-[#81758a]">{g.period}</span></div><div className="mt-3 flex items-center justify-between text-xs font-bold"><span>{g.current.toLocaleString()} / {g.target.toLocaleString()} words</span><span>{g.target?Math.min(100,Math.round(g.current/g.target*100)):0}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#eee7fb]"><div className="h-full rounded-full bg-[#5D3FD3]" style={{width:(g.target?Math.min(100,g.current/g.target*100):0)+'%'}}/></div><div className="mt-3 flex flex-wrap gap-2"><input type="number" min={0} max={10000000} defaultValue={g.current} aria-label="Current word progress" className="w-28 rounded-lg border px-3 py-2 text-sm" id={'goal-progress-'+g.id}/><button onClick={async()=>{const el=document.getElementById('goal-progress-'+g.id) as HTMLInputElement|null;if(!el)return;try{await updateMyWritingGoal({data:{goalId:g.id,current:Number(el.value)}});await refresh();setMessage('Writing progress saved.');}catch(e){setMessage(e instanceof Error?e.message:'Could not update goal.');}}} className="rounded-lg border border-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-[#5D3FD3]">Update Progress</button></div></article>)}</div>:<p className="mt-3 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#81758a]">Set a goal to keep your writing momentum measurable.</p>}</div></div>
 {message&&<p role="status" className="mt-4 rounded-xl bg-[#f0e9fb] p-4 text-sm font-bold text-[#4c30b6]">{message}</p>}
 </section>;
}

function StoryReviews({storyId,user}:{storyId:string;user:any}) {
 const [reviews,setReviews]=useState<Awaited<ReturnType<typeof listPublicStoryReviews>>>([]);
 const [rating,setRating]=useState(5);
 const [content,setContent]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const refresh=async()=>setReviews(await listPublicStoryReviews({data:{storyId}}));
 useEffect(()=>{refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load reviews'));},[storyId]);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!user){setMessage('Sign in to rate this story.');return;}setBusy(true);setMessage('');try{const result=await submitStoryReview({data:{storyId,rating,content}});await refresh();setMessage('Your review was saved. Community rating: '+result.average.toFixed(2)+' stars.');setContent('');}catch(e){setMessage(e instanceof Error?e.message:'Could not submit your review.');}finally{setBusy(false);}};
 return <section className="mt-8 border-t pt-6"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">Reader Reviews</h2><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-extrabold text-[#5D3FD3]">{reviews.length} reviews</span></div><form onSubmit={submit} className="mt-4 rounded-2xl bg-[#faf7f1] p-4"><div className="font-extrabold">Rate this story</div><div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating from one to five stars">{[1,2,3,4,5].map(n=><button key={n} type="button" onClick={()=>setRating(n)} aria-label={n+' stars'} aria-pressed={rating===n} className={`rounded-lg p-1.5 text-2xl ${n<=rating?'text-[#d4a51f]':'text-[#c7bdcf'}`}>★</button>)}</div><label className="mt-3 block text-sm font-extrabold">Your review (optional)</label><textarea value={content} onChange={e=>setContent(e.target.value)} maxLength={4000} rows={3} className="mt-1 w-full rounded-xl border bg-white p-3" placeholder="What did you enjoy or think could be improved?"/><button disabled={busy} className="mt-3 rounded-xl bg-[#5D3FD3] px-4 py-3 font-extrabold text-white disabled:opacity-50">{busy?'Saving…':'Submit Rating & Review'}</button>{message&&<p role="status" className="mt-3 rounded-xl bg-[#eee7fb] p-3 text-sm font-bold text-[#4c30b6]">{message}</p>}</form>{reviews.length?<div className="mt-4 space-y-3">{reviews.map(review=><article key={review.id} className="rounded-xl border border-[#e4dacb] p-4"><div className="flex items-center justify-between gap-2"><span className="font-extrabold">INKREALM Reader</span><span className="font-black text-[#a17b13]">{'★'.repeat(review.rating)} <span className="text-xs text-[#81758a]">{review.rating}/5</span></span></div>{review.content&&<p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#6d6278]">{review.content}</p>}</article>)}</div>:<p className="mt-4 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#81758a]">No reviews yet. Be the first reader to rate this story.</p>}</section>;
}
