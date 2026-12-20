import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

type StoryCardData = {
  id: string;
  cover?: string | null;
  title: string;
  author: string;
  rating: number;
  chapterCount: number;
  opens: number;
  synopsis?: string | null;
  status: string;
};

type StoryShelfProps<T extends StoryCardData> = {
  title: string;
  subtitle: string;
  list: T[];
  onOpen: (story: T) => void;
  onSeeAll?: () => void;
};

/** A horizontally browsable row of published stories, shared by discovery surfaces. */
export default function StoryShelf<T extends StoryCardData>({ title, subtitle, list, onOpen, onSeeAll }: StoryShelfProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const syncScroll = () => {
    const node = scrollerRef.current;
    if (!node) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(node.scrollLeft > 4);
    setCanScrollRight(node.scrollLeft + node.clientWidth < node.scrollWidth - 4);
  };

  useEffect(() => {
    syncScroll();
    const node = scrollerRef.current;
    if (!node) return;
    node.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('resize', syncScroll);
    return () => {
      node.removeEventListener('scroll', syncScroll);
      window.removeEventListener('resize', syncScroll);
    };
  }, [list.length]);

  const move = (direction: -1 | 1) => {
    const node = scrollerRef.current;
    if (node) node.scrollBy({ left: direction * Math.max(280, node.clientWidth * 0.82), behavior: 'smooth' });
  };

  return (
    <section className="overflow-hidden border-b border-[#34275d] bg-gradient-to-r from-[#0b0c22] via-[#12102b] to-[#17102f] px-3 py-4 sm:px-5 md:px-7">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="h-5 w-1 rounded-full bg-gradient-to-b from-[#e8cb78] to-[#7049e8]" />
          <div><h2 className="text-lg font-black tracking-tight text-[#f8f0ff] sm:text-xl">{title}</h2><p className="text-[13px] text-[#aaa3c6] sm:text-xs">{subtitle}</p></div>
        </div>
        <span className="text-[12px] font-bold uppercase tracking-widest text-[#d8bf76]">{list.length} available</span>
      </header>
      {list.length ? (
        <>
          <div className="relative">
            <button type="button" onClick={() => move(-1)} disabled={!canScrollLeft} aria-label={`${title} scroll left`} className="absolute left-1 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[#8064c6] bg-[#100d27]/95 text-[#f4e8ff] shadow-lg transition hover:bg-[#30205a] disabled:cursor-not-allowed disabled:opacity-30"><ArrowLeft size={19} /></button>
            <div ref={scrollerRef} onScroll={syncScroll} className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-12 pb-2 [scrollbar-width:thin] [scrollbar-color:#7857d9_#17132b]">
              {list.map(story => (
                <button key={story.id} onClick={() => onOpen(story)} className="flex min-w-[255px] max-w-[300px] flex-1 snap-start items-center gap-3 border border-[#3b2b69] bg-[#14132b]/90 p-2.5 text-left transition hover:border-[#d7b95e] hover:bg-[#211747] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#bda2ff] sm:min-w-[285px]">
                  <div className="relative aspect-[2/3] w-[104px] max-h-[170px] shrink-0 self-stretch overflow-hidden bg-gradient-to-br from-[#34216e] to-[#a78342]">{story.cover ? <img src={story.cover} alt={`${story.title} cover`} loading="lazy" className="absolute inset-0 h-full w-full bg-[#100d24] object-contain" /> : <div className="grid h-full place-items-center px-2 text-center font-serif text-xs font-bold text-white">{story.title}</div>}</div>
                  <div className="min-w-0 flex-1"><div className="line-clamp-1 text-sm font-extrabold text-[#f5efff]">{story.title}</div><div className="mt-1 line-clamp-1 text-[12px] text-[#b5a9d5]">{story.author}</div><div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]"><span className="text-[#e5c86f]">★ {story.rating.toFixed(1)}</span><span className="text-[#aaa3c6]">{story.chapterCount} chapters</span><span className="text-[#aaa3c6]">{story.opens.toLocaleString()} reads</span></div><div className="mt-1 line-clamp-1 text-[12px] text-[#b9b2cc]">{story.synopsis || story.status}</div></div>
                  <span className="shrink-0 rounded-full border border-[#d8bf76]/60 px-3 py-1.5 text-[12px] font-black uppercase tracking-wider text-[#f0d98e]">Read →</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => move(1)} disabled={!canScrollRight} aria-label={`${title} scroll right`} className="absolute right-1 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[#8064c6] bg-[#100d27]/95 text-[#f4e8ff] shadow-lg transition hover:bg-[#30205a] disabled:cursor-not-allowed disabled:opacity-30"><ArrowRight size={19} /></button>
          </div>
          {onSeeAll && <div className="mt-2 flex justify-end"><button type="button" onClick={onSeeAll} className="border border-[#6b51b7] px-4 py-2 text-[12px] font-extrabold uppercase tracking-wider text-[#d8c8ff] transition hover:bg-[#392568]">View all →</button></div>}
        </>
      ) : <div className="border border-dashed border-[#40345e] px-5 py-7 text-center text-xs text-[#b2a8ca]">No live stories in this shelf yet. Approved and published stories appear here automatically.</div>}
    </section>
  );
}
