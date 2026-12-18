import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Markdown } from '@project/components/markdown';
import { getPublishedChapterPage, listPublishedChapters, recordPublishedChapterOpen, getMyReaderPreferences, saveReaderProgress } from '../lib/stories.functions';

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
  const [readerSettings,setReaderSettings]=useState({typeface:'atkinson',fontSize:18,lineSpacing:1.9,width:980,widePage:true});
  const [canSaveProgress,setCanSaveProgress]=useState(false);
  useEffect(()=>{
    let active=true;
    try { const saved=JSON.parse(localStorage.getItem('inkrealm-reader-settings')||'{}'); if(active)setReaderSettings(current=>({...current,...saved})); } catch {}
    getMyReaderPreferences().then(prefs=>{
      if(!active)return;
      setReaderSettings(current=>({...current,typeface:prefs.typeface,fontSize:prefs.fontSize,lineSpacing:prefs.lineSpacing,width:prefs.width,widePage:prefs.widePage}));
      setCanSaveProgress(true);
    }).catch(()=>{});
    return()=>{active=false;};
  },[]);
  useEffect(() => { recordPublishedChapterOpen({ data: { chapterId: chapter.id } }).catch(() => {}); }, [chapter.id]);
  useEffect(()=>{
    if(!canSaveProgress)return;
    const startedAt=Date.now();
    const savePosition=()=>{
      const text=document.getElementById('reader-chapter-text');
      const top=text?text.getBoundingClientRect().top+window.scrollY:0;
      const maxScroll=Math.max(1,(text?.scrollHeight??document.documentElement.scrollHeight)-window.innerHeight);
      const progressPercent=Math.max(0,Math.min(100,Math.round(((window.scrollY-top)/maxScroll)*100)));
      return saveReaderProgress({data:{chapterId:chapter.id,position:Math.max(0,Math.round(window.scrollY)),progressPercent,durationSeconds:Math.max(0,Math.round((Date.now()-startedAt)/1000))}}).catch(()=>{});
    };
    const timer=window.setInterval(savePosition,5000);
    const saveOnHide=()=>{if(document.visibilityState==='hidden')void savePosition();};
    window.addEventListener('pagehide',savePosition);
    document.addEventListener('visibilitychange',saveOnHide);
    return()=>{window.clearInterval(timer);window.removeEventListener('pagehide',savePosition);document.removeEventListener('visibilitychange',saveOnHide);void savePosition();};
  },[chapter.id,canSaveProgress]);
  const readerFont=readerSettings.typeface==='serif'?'Georgia,serif':readerSettings.typeface==='sans'?'Arial,sans-serif':"'Atkinson Hyperlegible',Arial,sans-serif";
  const readerWidth=readerSettings.widePage?readerSettings.width:Math.min(readerSettings.width,760);
  const index = chapters.findIndex(item=>item.id===chapter.id);
  const previous = index>0 ? chapters[index-1] : null;
  const next = index>=0 && index<chapters.length-1 ? chapters[index+1] : null;
  return <main className="min-h-screen bg-[#100e22] px-4 py-8 text-[#f4eee3]">
    <article className="mx-auto max-w-4xl rounded-2xl border border-[#49356f] bg-[#17132e] p-5 md:p-9">
      <Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="text-sm font-bold text-[#e8c879]">← {chapter.storyTitle}</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#b9adcf]">Chapter {chapter.number} of {chapters.length}</p>
      <h1 className="mt-2 text-3xl font-black">{chapter.title}</h1>
      <p className="mt-3 text-xs font-bold text-[#e8c879]">{chapter.audienceRating}{chapter.contentWarnings.length ? ' · Content notices: ' + chapter.contentWarnings.join(', ') : ''}</p>
      {chapter.preNote&&<aside className="mx-auto mt-7 max-w-3xl rounded-xl border border-[#49356f] bg-[#211b3b] p-4 text-sm leading-7"><b className="mb-2 block text-xs uppercase tracking-wider text-[#e8c879]">Author note</b>{chapter.preNote}</aside>}
      <div id="reader-chapter-text" className="reader-copy mx-auto mt-8 text-[18px]" style={{maxWidth:readerWidth,fontSize:readerSettings.fontSize,lineHeight:readerSettings.lineSpacing,fontFamily:readerFont}}><Markdown>{chapter.body || 'This chapter has no manuscript text yet.'}</Markdown></div>
      {chapter.postNote&&<aside className="mx-auto mt-7 max-w-3xl rounded-xl border border-[#49356f] bg-[#211b3b] p-4 text-sm leading-7"><b className="mb-2 block text-xs uppercase tracking-wider text-[#e8c879]">Author note</b>{chapter.postNote}</aside>}
      <nav aria-label="Chapter navigation" className="mt-10 flex items-center justify-between gap-3 border-t border-[#49356f] pt-5">
        {previous?<Link to="/chapter/$chapterId" params={{chapterId:previous.id}} className="rounded-xl border border-[#6b51b7] px-4 py-3 text-sm font-bold">← Previous</Link>:<span/>}
        {next?<Link to="/chapter/$chapterId" params={{chapterId:next.id}} className="rounded-xl bg-[#5D3FD3] px-4 py-3 text-sm font-bold text-white">Next chapter →</Link>:<Link to="/story/$storyId" params={{storyId:chapter.storyId}} className="rounded-xl border border-[#6b51b7] px-4 py-3 text-sm font-bold">Story details</Link>}
      </nav>
    </article>
  </main>;
}
