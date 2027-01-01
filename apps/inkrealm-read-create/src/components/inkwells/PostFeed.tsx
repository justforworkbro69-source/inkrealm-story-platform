import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, PenLine, Search } from 'lucide-react';
import { useDebounce } from 'use-debounce';
import { DateTimePicker } from '@project/components/ui/date-picker';
import { cn } from '@project/components/lib/utils';
import { createGuildFeedPost, listInkwellPosts } from '../../lib/guild.functions';
import { PostCard, type Post } from './PostCard';
import type { ReportTarget } from './ReportDialog';
import { SkeletonBlock, errorText, iw } from './ui';

type Section = 'discussions' | 'announcements' | 'events';

export function PostFeed({ guildId, section, canPost, canAnnounce, viewerId, onReport, onNeedJoin, onOpenProfile, onPosted }: {
  guildId: string; section: Section; canPost: boolean; canAnnounce: boolean; viewerId: string; onReport: (t: ReportTarget) => void; onNeedJoin: () => void; onOpenProfile?: (uid: string) => void; onPosted: () => void;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [q] = useDebounce(search, 300);
  const [version, setVersion] = useState(0);

  const load = async (from: number) => {
    setLoading(true); setError('');
    try {
      const page = await listInkwellPosts({ data: { guildId, section, search: q, offset: from } });
      setPosts(prev => (from === 0 ? page.posts : [...prev, ...page.posts]));
      setHasMore(page.hasMore); setOffset(page.nextOffset);
    } catch (e) { setError(errorText(e, 'Posts could not be loaded.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(0); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [guildId, section, q, version]);
  const refresh = () => setVersion(v => v + 1);

  const showComposer = section === 'discussions' ? canPost : canAnnounce;

  return (
    <div className="space-y-4">
      {showComposer && <Composer guildId={guildId} section={section} canAnnounce={canAnnounce} onPosted={() => { refresh(); onPosted(); }} />}
      {!canPost && section === 'discussions' && <button onClick={onNeedJoin} className={cn('w-full p-4 text-left text-sm', iw.panelSoft, iw.muted)}>Join this Inkwell to start a discussion.</button>}
      {section === 'discussions' && (
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#776e9c]" aria-hidden />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search discussion titles" aria-label="Search discussions" className={cn(iw.input, 'pl-9')} />
        </label>
      )}
      {error && <p className="text-sm text-rose-300">{error} <button onClick={refresh} className="underline">Retry</button></p>}
      {loading && !posts.length ? <><SkeletonBlock className="h-40" /><SkeletonBlock className="h-40" /></> : posts.length ? (
        posts.map(p => <PostCard key={p.id} post={p} guildId={guildId} canParticipate={canPost} viewerId={viewerId} onChanged={refresh} onReport={onReport} onNeedJoin={onNeedJoin} onOpenProfile={onOpenProfile} />)
      ) : (
        <div className={cn('p-8 text-center text-sm', iw.panelSoft, iw.muted)}>{q ? 'No posts match that search.' : section === 'announcements' ? 'No announcements yet.' : section === 'events' ? 'No events scheduled yet.' : 'No discussions yet — be the first to dip your quill.'}</div>
      )}
      {hasMore && <button onClick={() => void load(offset)} disabled={loading} className={cn(iw.btn, iw.ghost, 'w-full')}>{loading && <Loader2 size={14} className="animate-spin" />} Load more</button>}
    </div>
  );
}

function Composer({ guildId, section, canAnnounce, onPosted }: { guildId: string; section: Section; canAnnounce: boolean; onPosted: () => void }) {
  const initial = section === 'announcements' ? 'Guild Announcement' : section === 'events' ? 'Guild Event' : 'Guild Discussion';
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<'Guild Discussion' | 'Guild Question' | 'Guild Announcement' | 'Guild Event' | 'Featured Story'>(initial);
  const [eventDate, setEventDate] = useState<Date | undefined>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setCategory(initial), [initial]);

  const submit = async () => {
    if (title.trim().length < 2) { setError('Add a title (at least 2 characters).'); return; }
    if (!content.trim()) { setError('Write something to share.'); return; }
    if (category === 'Guild Event' && !eventDate) { setError('Pick a date and time for the event.'); return; }
    setBusy(true); setError('');
    try {
      await createGuildFeedPost({ data: { guildId, title: title.trim(), content: content.trim(), category, eventDate: category === 'Guild Event' ? eventDate?.toISOString() : undefined } });
      toast.success(category === 'Guild Announcement' ? 'Announcement published — members have been notified.' : category === 'Guild Event' ? 'Event published — members have been notified.' : 'Posted.');
      setTitle(''); setContent(''); setEventDate(undefined); setOpen(false); onPosted();
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };

  if (!open) return <button onClick={() => setOpen(true)} className={cn('flex w-full items-center gap-2 p-4 text-left text-sm', iw.panel, iw.muted, 'hover:border-[#4a3c86]')}><PenLine size={16} className="text-[#e2c27a]" aria-hidden /> {section === 'announcements' ? 'Write an announcement…' : section === 'events' ? 'Schedule an event…' : 'Start a discussion…'}</button>;

  return (
    <div className={cn('space-y-3 p-4', iw.panel)}>
      <div className="flex flex-wrap gap-1.5">
        {(['Guild Discussion', 'Guild Question', 'Featured Story', ...(canAnnounce ? ['Guild Announcement', 'Guild Event'] as const : [])] as const).map(c => (
          <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c} className={cn(iw.chip, category === c ? 'border-[#8b6cf0] bg-[#7b5cf0]/25 text-white' : 'border-[#2c2352] text-[#b9b0dc]')}>
            {{ 'Guild Discussion': 'Discussion', 'Guild Question': 'Question', 'Featured Story': 'Story spotlight', 'Guild Announcement': 'Announcement', 'Guild Event': 'Event' }[c]}
          </button>
        ))}
      </div>
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={180} placeholder="Title" aria-label="Title" className={iw.input} />
      <textarea value={content} onChange={e => setContent(e.target.value)} rows={4} maxLength={8000} placeholder="Share your thoughts… (tag spoilers!)" aria-label="Content" className={iw.input} />
      {category === 'Guild Event' && <div><span className={iw.label}>Event date & time</span><div className="mt-1.5"><DateTimePicker value={eventDate} onChange={setEventDate} /></div></div>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => setOpen(false)} disabled={busy} className={cn(iw.btn, iw.ghost, 'py-2')}>Cancel</button>
        <button onClick={() => void submit()} disabled={busy} className={cn(iw.btn, iw.primary, 'py-2')}>{busy && <Loader2 size={14} className="animate-spin" />} Publish</button>
      </div>
    </div>
  );
}
