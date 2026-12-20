import { createFileRoute, Link, useNavigate, useRouteContext } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Markdown } from '@project/components/markdown';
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
  return <main className="min-h-screen bg-[#100e22] px-4 py-8 text-[#f4eee3]">
    <article className="mx-auto max-w-4xl rounded-2xl border border-[#49356f] bg-[#17132e] p-5 md:p-9">
      <Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="text-sm font-bold text-[#e8c879]">← {chapter.storyTitle}</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#b9adcf]">Chapter {chapter.number} of {chapters.length}</p>
      <h1 className="mt-2 text-3xl font-black">{chapter.title}</h1>
      <p className="mt-3 text-xs font-bold text-[#e8c879]">{chapter.audienceRating}{chapter.contentWarnings.length ? ' · Content notices: ' + chapter.contentWarnings.join(', ') : ''}</p>
      <div aria-label="Reading settings" className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-[#49356f] bg-[#211b3b] p-3 text-xs font-bold text-[#b9adcf]">
        <span className="uppercase tracking-wider">Aa Reading settings</span>
        <label className="ml-2 flex items-center gap-1">Theme
          <select value={settings.theme} onChange={e=>updateSettings({theme:e.target.value as ReaderTheme})} className="rounded-lg border border-[#6b51b7] bg-[#17132e] px-2 py-1.5 text-[#f4eee3]">
            {Object.keys(READER_PALETTES).map(key => <option key={key} value={key}>{key}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Text
          <select value={settings.typeface} onChange={e=>updateSettings({typeface:e.target.value as ReaderTypeface})} className="rounded-lg border border-[#6b51b7] bg-[#17132e] px-2 py-1.5 text-[#f4eee3]">
            <option value="sans">Sans</option><option value="serif">Serif</option><option value="atkinson">Atkinson</option>
          </select>
        </label>
        <label className="flex items-center gap-1">Size
          <input type="range" min={15} max={30} value={settings.fontSize} onChange={e=>updateSettings({fontSize:Number(e.target.value)})} className="w-24" aria-label="Font size" />
        </label>
        <label className="flex items-center gap-1">Spacing
          <input type="range" min={13} max={26} value={Math.round(settings.lineSpacing*10)} onChange={e=>updateSettings({lineSpacing:Number(e.target.value)/10})} className="w-24" aria-label="Line spacing" />
        </label>
        <label className="flex items-center gap-1">Width
          <input type="range" min={480} max={1100} step={20} value={settings.width} onChange={e=>updateSettings({width:Number(e.target.value)})} className="w-24" aria-label="Reading width" />
        </label>
        <label className="flex items-center gap-1">Scroll speed
          <input type="range" min={1} max={5} value={settings.scrollSpeed} onChange={e=>updateSettings({scrollSpeed:Number(e.target.value)})} className="w-20" aria-label="Auto-scroll speed" />
        </label>
        {!speechActive?<button onClick={startSpeech} className="rounded-lg border border-[#d4af37] px-2.5 py-1.5 text-[#f5e4b4]">Listen to Chapter</button>:<><button onClick={toggleSpeech} className="rounded-lg border border-[#6b51b7] px-2.5 py-1.5">{speechPaused?'Resume Audio':'Pause Audio'}</button><button onClick={stopSpeech} className="rounded-lg border border-[#6b51b7] px-2.5 py-1.5">Stop Audio</button></>}
        <button onClick={()=>updateSettings({widePage:!settings.widePage})} aria-pressed={settings.widePage} className="rounded-lg border border-[#6b51b7] px-2.5 py-1.5">{settings.widePage?'Standard margins':'Wider page'}</button>
        <button onClick={()=>setAutoScroll(v=>!v)} aria-pressed={autoScroll} className={`rounded-lg border px-2.5 py-1.5 ${autoScroll?'border-[#d4af37] bg-[#2b2052] text-[#f5e4b4]':'border-[#6b51b7]'}`}>{autoScroll?'Stop auto-scroll':'Auto-scroll'}</button>
      </div>
      {speechNotice&&<p role="status" className="mt-3 rounded-xl bg-[#2b2052] p-3 text-sm font-bold text-[#f5e4b4]">{speechNotice}</p>}
      {chapter.preNote&&<aside className="mx-auto mt-7 max-w-3xl rounded-xl border border-[#49356f] bg-[#211b3b] p-4 text-sm leading-7"><b className="mb-2 block text-xs uppercase tracking-wider text-[#e8c879]">Author note</b>{chapter.preNote}</aside>}
      {chapter.pollPosition==='Above chapter'&&<ChapterPoll chapterId={chapter.id} user={user}/>}
      <div
        className="reader-copy mx-auto mt-8 rounded-xl border p-[clamp(1.25rem,4vw,2.25rem)]"
        style={{
          fontSize: settings.fontSize,
          fontFamily: readerFontFamily(settings.typeface),
          lineHeight: settings.lineSpacing,
          maxWidth: settings.widePage ? Math.min(1300, settings.width + 260) : settings.width,
          width: '100%',
          background: palette.background,
          color: palette.ink,
          borderColor: palette.border,
        }}
      ><Markdown>{chapter.body || 'This chapter has no manuscript text yet.'}</Markdown></div>
      {chapter.postNote&&<aside className="mx-auto mt-7 max-w-3xl rounded-xl border border-[#49356f] bg-[#211b3b] p-4 text-sm leading-7"><b className="mb-2 block text-xs uppercase tracking-wider text-[#e8c879]">Author note</b>{chapter.postNote}</aside>}
      {chapter.pollPosition!=='Above chapter'&&<ChapterPoll chapterId={chapter.id} user={user}/>}
      <nav aria-label="Chapter navigation" className="mt-10 flex items-center justify-between gap-3 border-t border-[#49356f] pt-5">
        {previous?<Link to="/chapter/$chapterId" params={{chapterId:previous.id}} title="Previous chapter (← arrow key)" className="rounded-xl border border-[#6b51b7] px-4 py-3 text-sm font-bold">← Previous</Link>:<span/>}
        {next?<Link to="/chapter/$chapterId" params={{chapterId:next.id}} title="Next chapter (→ arrow key)" className="rounded-xl bg-[#5D3FD3] px-4 py-3 text-sm font-bold text-white">Next chapter →</Link>:<Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="rounded-xl border border-[#6b51b7] px-4 py-3 text-sm font-bold">Story details</Link>}
      </nav>
    </article>
  </main>;
}
