import { createFileRoute, Link, useNavigate, useRouteContext } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Markdown } from '@project/components/markdown';
import { ArrowLeft, SlidersHorizontal, Volume2 } from 'lucide-react';
import ChapterPoll from '../components/ChapterPoll';
import { getPublishedChapterPage, listPublishedChapters, listMyReadingHistory, recordPublishedChapterOpen, saveReaderProgress, getMyReaderPreferences, saveMyReaderPreferences } from '../lib/stories.functions';
import { READER_PALETTES, DEFAULT_READER_SETTINGS, SPEECH_TONES, type ReaderSettings, type ReaderTheme, type ReaderTypeface, loadLocalReaderSettings, saveLocalReaderSettings, readerFontFamily } from '../lib/reader-preferences';
import { speakWithTone, stripMarkdownForSpeech } from '../lib/speech';

export const Route = createFileRoute('/chapter/$chapterId')({
  loader: async ({ params }) => {
    const chapter = await getPublishedChapterPage({ data: { chapterId: params.chapterId } });
    const chapters = await listPublishedChapters({ data: { storyId: chapter.storyId } });
    return { chapter, chapters };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? loaderData.chapter.title + ' — ' + loaderData.chapter.storyTitle + ' | INKREALM' : 'Chapter | INKREALM' },
      { name: 'description', content: loaderData ? 'Read chapter ' + loaderData.chapter.number + ' of ' + loaderData.chapter.storyTitle + ' on INKREALM.' : 'Read original fiction on INKREALM.' },
      { property: 'og:type', content: 'article' },
      { property: 'og:site_name', content: 'INKREALM' },
      { property: 'og:title', content: loaderData ? loaderData.chapter.title + ' — ' + loaderData.chapter.storyTitle : 'INKREALM chapter' },
      { property: 'og:description', content: loaderData ? 'Read chapter ' + loaderData.chapter.number + ' of ' + loaderData.chapter.storyTitle + ' on INKREALM.' : 'Discover original fiction on INKREALM.' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: PublicChapterPage,
});

function PublicChapterPage() {
  const { chapter, chapters } = Route.useLoaderData();
  const user = useRouteContext({ from: '__root__' }).user;
  // One random key per page mount keeps the open beacon idempotent: the server
  // records each chapter at most once per view even if the effect double-fires.
  const mountKey = useRef<string>('');
  if (!mountKey.current) mountKey.current = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 12);
  useEffect(() => { recordPublishedChapterOpen({ data: { chapterId: chapter.id, openKey: mountKey.current } }).catch(() => {}); }, [chapter.id]);

  // Reader appearance: local settings first, then cross-device preferences from
  // the account when signed in (same shape and ranges as the in-app reader).
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  useEffect(() => { setSettings(loadLocalReaderSettings()); }, []);
  const [showSettings,setShowSettings]=useState(false);
  const [speechActive,setSpeechActive]=useState(false);
  const [speechPaused,setSpeechPaused]=useState(false);
  const [speechNotice,setSpeechNotice]=useState('');
  const speechCancelRef=useRef<null|(()=>void)>(null);
  const speechVoice=()=>{const voices=typeof window!=='undefined'&&'speechSynthesis' in window?window.speechSynthesis.getVoices():[];return voices.find(v=>v.voiceURI===settings.speechVoice)??voices.find(v=>String(v.lang||'').toLowerCase().startsWith('en'))??voices[0];};
  const startSpeech=()=>{
    if(typeof window==='undefined'||!('speechSynthesis' in window)){setSpeechNotice('Text-to-speech is not supported in this browser.');return;}
    const text=stripMarkdownForSpeech(chapter.body);if(!text)return;
    const tone=SPEECH_TONES.find(t=>t.id===settings.speechTone)??SPEECH_TONES[0];
    setSpeechNotice('');
    speechCancelRef.current=speakWithTone({text,rate:tone.rate,pitch:tone.pitch,volume:tone.volume,voiceFamily:tone.family,voice:settings.speechVoice?speechVoice():null,onEnd:()=>{setSpeechActive(false);setSpeechPaused(false);},onError:()=>{setSpeechActive(false);setSpeechPaused(false);}});
    setSpeechActive(true);setSpeechPaused(false);
  };
  const toggleSpeech=()=>{if(typeof window==='undefined'||!('speechSynthesis' in window))return;if(speechPaused){window.speechSynthesis.resume();setSpeechPaused(false);}else{window.speechSynthesis.pause();setSpeechPaused(true);}};
  const stopSpeech=()=>{speechCancelRef.current?.();speechCancelRef.current=null;if(typeof window!=='undefined'&&'speechSynthesis' in window)window.speechSynthesis.cancel();setSpeechActive(false);setSpeechPaused(false);};
  useEffect(()=>{return()=>{speechCancelRef.current?.();speechCancelRef.current=null;if(typeof window!=='undefined'&&'speechSynthesis' in window)window.speechSynthesis.cancel();};},[]);
  useEffect(() => {
    if (!user) return;
    getMyReaderPreferences().then((prefs: any) => {
      if (!prefs) return;
      setSettings(prev => ({
        ...prev,
        fontSize: Number(prefs.fontSize) || DEFAULT_READER_SETTINGS.fontSize,
        typeface: (prefs.typeface ?? DEFAULT_READER_SETTINGS.typeface) as ReaderTypeface,
        lineSpacing: Number(prefs.lineSpacing) || DEFAULT_READER_SETTINGS.lineSpacing,
        width: Number(prefs.width) || DEFAULT_READER_SETTINGS.width,
        widePage: Boolean(prefs.widePage),
        scrollSpeed: Math.min(5, Math.max(1, Math.round(Number(prefs.scrollSpeed) || DEFAULT_READER_SETTINGS.scrollSpeed))),
        theme: (prefs.theme ?? DEFAULT_READER_SETTINGS.theme) as ReaderTheme,
      }));
    }).catch(() => {});
  }, [user?.id]);
  const prefsSaveTimer = useRef<number | null>(null);
  useEffect(() => () => { if (prefsSaveTimer.current) window.clearTimeout(prefsSaveTimer.current); }, []);
  const updateSettings = (patch: Partial<ReaderSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveLocalReaderSettings(next);
    if (user) {
      if (prefsSaveTimer.current) window.clearTimeout(prefsSaveTimer.current);
      prefsSaveTimer.current = window.setTimeout(() => {
        saveMyReaderPreferences({ data: { theme: next.theme, typeface: next.typeface, fontSize: next.fontSize, lineSpacing: next.lineSpacing, width: next.width, widePage: next.widePage, scrollSpeed: next.scrollSpeed } }).catch(() => {});
      }, 900);
    }
  };

  // Reading progress: saves the page scroll offset (the unit Continue Reading
  // restores), progress 0..100, and cumulative session seconds (server keeps
  // the maximum). Best-effort for signed-in readers only.
  useEffect(() => {
    if (!user) return;
    const startedAt = Date.now();
    const savePosition = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      return saveReaderProgress({
        data: {
          chapterId: chapter.id,
          position: Math.max(0, Math.round(window.scrollY)),
          progressPercent: Math.max(0, Math.min(100, Math.round((window.scrollY / max) * 100))),
          durationSeconds: Math.max(0, Math.round((Date.now() - startedAt) / 1000)),
        },
      }).catch(() => {});
    };
    // Restore the saved reading position once, after the first content paint.
    listMyReadingHistory().then(rows => {
      const saved = rows.find(r => r.chapterId === chapter.id);
      window.scrollTo({ top: saved?.position ?? 0, behavior: 'auto' });
    }).catch(() => { window.scrollTo({ top: 0, behavior: 'auto' }); });
    const timer = window.setInterval(savePosition, 5000);
    const saveOnHide = () => { if (document.visibilityState === 'hidden') void savePosition(); };
    window.addEventListener('pagehide', savePosition);
    document.addEventListener('visibilitychange', saveOnHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', savePosition);
      document.removeEventListener('visibilitychange', saveOnHide);
      void savePosition();
    };
  }, [chapter.id, user?.id]);

  // Auto-scroll honours the saved scrollSpeed preference (1..5 → px per 50ms
  // tick) and stops itself at the end of the chapter.
  const [autoScroll, setAutoScroll] = useState(false);
  useEffect(() => {
    if (!autoScroll) return;
    const speed = Math.min(5, Math.max(1, settings.scrollSpeed));
    const timer = window.setInterval(() => {
      window.scrollBy({ top: speed, behavior: 'auto' });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) setAutoScroll(false);
    }, 50);
    return () => window.clearInterval(timer);
  }, [autoScroll, settings.scrollSpeed]);

  const palette = READER_PALETTES[settings.theme] ?? READER_PALETTES.parchment;
  const index = chapters.findIndex(item=>item.id===chapter.id);
  const previous = index>0 ? chapters[index-1] : null;
  const next = index>=0 && index<chapters.length-1 ? chapters[index+1] : null;
  const navigate = useNavigate();
  // Arrow keys move between chapters (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || !target || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName) || target.isContentEditable) return;
      if (e.key === 'ArrowLeft' && previous?.id) { e.preventDefault(); void navigate({ to: '/chapter/$chapterId', params: { chapterId: previous.id } }); }
      if (e.key === 'ArrowRight' && next?.id) { e.preventDefault(); void navigate({ to: '/chapter/$chapterId', params: { chapterId: next.id } }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previous?.id, next?.id, navigate]);
  return <main className="min-h-screen px-3 py-6 sm:px-6 sm:py-10" style={{background:'linear-gradient(180deg,'+palette.shell+' 0%,'+palette.panel+' 100%)',color:palette.ink}}>
    <article className="inkrealm-reader-shell mx-auto max-w-5xl rounded-3xl border p-5 sm:p-8 lg:p-10" style={{background:palette.shell,borderColor:palette.border}}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5" style={{borderColor:palette.border}}>
        <Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="inkrealm-reader-control inline-flex items-center gap-2 rounded-xl border px-4 text-sm font-extrabold shadow-sm" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}><ArrowLeft size={18}/> <span className="max-w-[240px] truncate">{chapter.storyTitle}</span></Link>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={()=>setShowSettings(v=>!v)} aria-expanded={showSettings} className="inkrealm-reader-control inline-flex items-center gap-2 rounded-xl border px-4 text-sm font-extrabold shadow-sm" style={{borderColor:palette.accent,background:palette.panel,color:palette.accent}}><SlidersHorizontal size={16}/> Aa Reading Settings</button>
          {!speechActive?<button onClick={startSpeech} className="inkrealm-reader-control inline-flex items-center gap-2 rounded-xl border px-4 text-sm font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}><Volume2 size={16}/> Listen to Chapter</button>:<><button onClick={toggleSpeech} className="inkrealm-reader-control rounded-xl border px-4 text-sm font-extrabold" style={{borderColor:palette.accent,background:palette.panel,color:palette.accent}}>{speechPaused?'Resume Audio':'Pause Audio'}</button><button onClick={stopSpeech} className="inkrealm-reader-control rounded-xl border px-4 text-sm font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}>Stop Audio</button></>}
          <button onClick={()=>updateSettings({widePage:!settings.widePage})} aria-pressed={settings.widePage} className="inkrealm-reader-control rounded-xl border px-4 text-sm font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}>{settings.widePage?'Standard margins':'Wider page'}</button>
          <button onClick={()=>setAutoScroll(v=>!v)} aria-pressed={autoScroll} className="inkrealm-reader-control rounded-xl border px-4 text-sm font-extrabold" style={{borderColor:autoScroll?palette.accent:palette.border,background:autoScroll?palette.panel:'transparent',color:autoScroll?palette.accent:palette.ink}}>{autoScroll?'Stop auto-scroll':'Auto-scroll'}</button>
        </div>
      </div>
      {showSettings&&<div aria-label="Reading settings" className="mt-5 rounded-2xl border p-5 sm:p-6" style={{background:palette.panel,borderColor:palette.border}}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Make this chapter comfortable to read</h2><span className="text-sm font-bold opacity-70">Saved automatically</span></div>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div><p className="text-sm font-extrabold">Reading theme</p><div className="mt-2 grid grid-cols-2 gap-2">{(Object.keys(READER_PALETTES) as ReaderTheme[]).map(key=><button key={key} onClick={()=>updateSettings({theme:key})} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${settings.theme===key?'ring-2':'opacity-80'}`} style={{borderColor:settings.theme===key?palette.accent:palette.border,color:palette.ink}}><span className="h-4 w-4 shrink-0 rounded-full border" style={{background:READER_PALETTES[key].background,borderColor:READER_PALETTES[key].border}}/>{key==='warm-gray'?'Warm Grey':key==='soft-green'?'Soft Green':key.charAt(0).toUpperCase()+key.slice(1)}</button>)}</div></div>
          <div className="space-y-3">
            <label className="block text-sm font-extrabold">Text style<select value={settings.typeface} onChange={e=>updateSettings({typeface:e.target.value as ReaderTypeface})} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-bold" style={{borderColor:palette.border,background:palette.background,color:palette.ink}}><option value="serif">Serif · classic book</option><option value="atkinson">Atkinson Hyperlegible · accessibility</option><option value="sans">Sans · clean modern</option></select></label>
            <label className="block text-sm font-extrabold">Text size · {settings.fontSize}px<input type="range" min={15} max={30} value={settings.fontSize} onChange={e=>updateSettings({fontSize:Number(e.target.value)})} className="mt-1 w-full" aria-label="Font size"/></label>
            <label className="block text-sm font-extrabold">Line spacing · {settings.lineSpacing.toFixed(1)}×<input type="range" min={13} max={26} value={Math.round(settings.lineSpacing*10)} onChange={e=>updateSettings({lineSpacing:Number(e.target.value)/10})} className="mt-1 w-full" aria-label="Line spacing"/></label>
            <label className="block text-sm font-extrabold">Reading width · {settings.width}px<input type="range" min={480} max={1100} step={20} value={settings.width} onChange={e=>updateSettings({width:Number(e.target.value)})} className="mt-1 w-full" aria-label="Reading width"/></label>
            <label className="block text-sm font-extrabold">Auto-scroll speed · {settings.scrollSpeed}/5<input type="range" min={1} max={5} value={settings.scrollSpeed} onChange={e=>updateSettings({scrollSpeed:Number(e.target.value)})} className="mt-1 w-full" aria-label="Auto-scroll speed"/></label>
          </div>
        </div>
      </div>}
      {speechNotice&&<p role="status" className="mt-4 rounded-xl border p-4 text-base font-bold" style={{borderColor:palette.border,background:palette.panel,color:palette.accent}}>{speechNotice}</p>}
      <header className="mx-auto max-w-4xl pb-6 pt-8 text-center">
        <p className="text-sm font-black uppercase tracking-[.22em]" style={{color:palette.accent}}>{chapter.storyTitle}</p>
        <p className="mt-4 text-sm font-extrabold uppercase tracking-[.22em] opacity-65">Chapter {chapter.number} of {chapters.length}</p>
        <h1 className="mt-3 font-serif text-4xl font-black leading-tight tracking-tight sm:text-5xl">{chapter.title}</h1>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <span className="rounded-full border px-4 py-1.5 text-sm font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.accent}}>{chapter.audienceRating}</span>
          {chapter.contentWarnings.map(w=><span key={w} className="rounded-full border border-amber-500/50 bg-amber-500/10 px-3.5 py-1.5 text-sm font-bold text-amber-700">{w}</span>)}
        </div>
        <div className="mx-auto mt-7 h-px w-24" style={{background:palette.accent,opacity:.45}}/>
      </header>
      {chapter.preNote&&<aside className="mx-auto mt-6 max-w-3xl rounded-2xl border p-5 text-base leading-8" style={{background:palette.panel,borderColor:palette.border}}><b className="mb-2 block text-sm font-black uppercase tracking-widest" style={{color:palette.accent}}>Author note</b>{chapter.preNote}</aside>}
      {chapter.pollPosition==='Above chapter'&&<ChapterPoll chapterId={chapter.id} user={user}/>}
      <div className="reader-copy inkrealm-reader-paper mx-auto mt-6 rounded-[1.25rem] border p-[clamp(1.5rem,5vw,3rem)]" style={{fontSize:settings.fontSize,fontFamily:readerFontFamily(settings.typeface),lineHeight:settings.lineSpacing,maxWidth:settings.widePage?Math.min(1300,settings.width+260):settings.width,width:'100%',background:palette.background,color:palette.ink,borderColor:palette.border}}><Markdown>{chapter.body || 'This chapter has no manuscript text yet.'}</Markdown></div>
      {chapter.postNote&&<aside className="mx-auto mt-6 max-w-3xl rounded-2xl border p-5 text-base leading-8" style={{background:palette.panel,borderColor:palette.border}}><b className="mb-2 block text-sm font-black uppercase tracking-widest" style={{color:palette.accent}}>Author note</b>{chapter.postNote}</aside>}
      {chapter.pollPosition!=='Above chapter'&&<ChapterPoll chapterId={chapter.id} user={user}/>}
      <nav aria-label="Chapter navigation" className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-between gap-3 border-t pt-6" style={{borderColor:palette.border}}>
        {previous?<Link to="/chapter/$chapterId" params={{chapterId:previous.id}} title="Previous chapter (← arrow key)" className="inkrealm-reader-control rounded-xl border px-6 text-base font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}>← Previous Chapter</Link>:<span/>}
        {next?<Link to="/chapter/$chapterId" params={{chapterId:next.id}} title="Next chapter (→ arrow key)" className="inkrealm-reader-control rounded-xl bg-[#5D3FD3] px-6 text-base font-extrabold text-white">Next Chapter →</Link>:<Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="inkrealm-reader-control rounded-xl border px-6 text-base font-extrabold" style={{borderColor:palette.border,background:palette.panel,color:palette.ink}}>Story details →</Link>}
      </nav>
    </article>
  </main>;
}
