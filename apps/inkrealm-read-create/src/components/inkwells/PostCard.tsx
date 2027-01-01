import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CalendarDays, EyeOff, Flag, MessageCircle, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from '@project/components/ui/alert-dialog';
import { cn } from '@project/components/lib/utils';
import { deleteGuildFeedPost, listInkwellPosts, updateGuildFeedPost } from '../../lib/guild.functions';
import { ReactionBar } from './ReactionBar';
import { Replies } from './Replies';
import type { ReportTarget } from './ReportDialog';
import { Avatar, TimeAgo, errorText, iw } from './ui';

export type Post = Awaited<ReturnType<typeof listInkwellPosts>>['posts'][number];
export const CATEGORY_LABEL: Record<string, string> = {
  'Guild Discussion': 'Discussion', 'Guild Question': 'Question', 'Guild Announcement': 'Announcement', 'Guild Event': 'Event', 'Featured Story': 'Story spotlight',
};

export function PostCard({ post, guildId, canParticipate, viewerId, onChanged, onReport, onNeedJoin, onOpenProfile }: {
  post: Post; guildId: string; canParticipate: boolean; viewerId: string; onChanged: () => void; onReport: (t: ReportTarget) => void; onNeedJoin: () => void; onOpenProfile?: (uid: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [replyCount, setReplyCount] = useState(post.replyCount);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(post.title);
  const [content, setContent] = useState(post.content);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await fn(); toast.success(success); onChanged(); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };

  return (
    <article className={cn('p-4 sm:p-5', iw.panel, post.pinned && 'border-[#e2c27a]/30', post.hidden && 'opacity-60')}>
      <header className="flex items-start gap-3">
        <Avatar src={post.authorImage} name={post.author} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <button onClick={() => post.authorId && onOpenProfile?.(post.authorId)} className="font-semibold text-[#ece7ff] hover:underline">{post.author}</button>
            <span className={cn('text-xs', iw.faint)}><TimeAgo iso={post.createdAt} />{post.edited && ' · edited'}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className={cn(iw.chip, 'border-[#2f2657] text-[#c6bdf0]')}>{CATEGORY_LABEL[post.category] ?? post.category}</span>
            {post.pinned && <span className={cn(iw.chip, 'border-[#e2c27a]/40 text-[#ecd39a]')}><Pin size={11} aria-hidden /> Pinned</span>}
            {post.hidden && <span className={cn(iw.chip, 'border-amber-400/40 text-amber-200')}><EyeOff size={11} aria-hidden /> Hidden by moderators</span>}
          </div>
        </div>
        {viewerId && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Post actions" className="rounded-lg p-1.5 text-[#a59cc8] hover:bg-[#1b1540]"><MoreHorizontal size={18} /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="border-[#2a2150] bg-[#141030] text-[#ece7ff]">
              {post.canEdit && <DropdownMenuItem onClick={() => setEditing(true)}><Pencil size={14} /> Edit</DropdownMenuItem>}
              {post.canModerate && <DropdownMenuItem onClick={() => void run(() => updateGuildFeedPost({ data: { postId: post.id, pinned: !post.pinned } }), post.pinned ? 'Unpinned.' : 'Pinned to the top.')}>{post.pinned ? <PinOff size={14} /> : <Pin size={14} />} {post.pinned ? 'Unpin' : 'Pin'}</DropdownMenuItem>}
              {(post.canEdit || post.canModerate) && <DropdownMenuItem onClick={() => setConfirmDelete(true)} className="text-rose-300"><Trash2 size={14} /> Delete</DropdownMenuItem>}
              {!post.canEdit && <DropdownMenuItem onClick={() => onReport({ guildId, targetType: 'Guild Post', targetId: post.id, label: 'this post' })}><Flag size={14} /> Report</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {editing ? (
        <div className="mt-3 space-y-2">
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={180} className={iw.input} aria-label="Title" />
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={5} maxLength={8000} className={iw.input} aria-label="Content" />
          <div className="flex justify-end gap-2">
            <button onClick={() => { setEditing(false); setTitle(post.title); setContent(post.content); }} className={cn(iw.btn, iw.ghost, 'py-2')}>Cancel</button>
            <button disabled={busy || title.trim().length < 2 || !content.trim()} onClick={() => void run(async () => { await updateGuildFeedPost({ data: { postId: post.id, title: title.trim(), content: content.trim() } }); setEditing(false); }, 'Post updated.')} className={cn(iw.btn, iw.primary, 'py-2')}>Save</button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="mt-3 break-words font-serif text-lg font-semibold text-white">{post.title}</h3>
          {post.eventDate && <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#ecd39a]"><CalendarDays size={14} aria-hidden /> <EventDate iso={post.eventDate} /></p>}
          <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-[#d6cff5]">{post.content}</p>
          {post.image && <img src={post.image} alt="" loading="lazy" className="mt-3 max-h-96 w-full rounded-xl object-cover" />}
        </>
      )}

      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <ReactionBar targetId={post.id} targetType="Post" counts={post.reactions} mine={post.myReaction} canReact={canParticipate} onNeedJoin={onNeedJoin} />
        <button onClick={() => setOpen(v => !v)} className={cn('inline-flex items-center gap-1.5 text-sm hover:text-white', iw.muted)} aria-expanded={open}><MessageCircle size={15} aria-hidden /> {replyCount} {replyCount === 1 ? 'reply' : 'replies'}</button>
      </footer>
      {open && <Replies postId={post.id} guildId={guildId} canReply={canParticipate} viewerId={viewerId} onReport={onReport} onNeedJoin={onNeedJoin} onOpenProfile={onOpenProfile} onCountChange={d => setReplyCount(c => Math.max(0, c + d))} />}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent className="border-[#2a2150] bg-[#100c22] text-[#ece7ff]">
          <AlertDialogTitle>Delete this post?</AlertDialogTitle>
          <AlertDialogDescription className={iw.muted}>“{post.title}” and its place in the discussion will be removed. This can’t be undone.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel className={cn(iw.ghost)}>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => void run(() => deleteGuildFeedPost({ data: { postId: post.id } }), 'Post deleted.')} className="bg-rose-600 text-white hover:bg-rose-500">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

function EventDate({ iso }: { iso: string }) {
  const [text, setText] = useState('');
  useEffect(() => { setText(new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })); }, [iso]);
  return <span suppressHydrationWarning>{text}</span>;
}
