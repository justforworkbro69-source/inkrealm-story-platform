import { useState } from 'react';
import { toast } from 'sonner';
import { CornerDownRight, Flag, Loader2, Trash2 } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { createGuildFeedReply, deleteGuildFeedReply, listGuildFeedReplies } from '../../lib/guild.functions';
import { ReactionBar } from './ReactionBar';
import type { ReportTarget } from './ReportDialog';
import { Avatar, TimeAgo, errorText, iw, useLoad } from './ui';

type Reply = Awaited<ReturnType<typeof listGuildFeedReplies>>['replies'][number];

export function Replies({ postId, guildId, canReply, viewerId, onReport, onNeedJoin, onOpenProfile, onCountChange }: {
  postId: string; guildId: string; canReply: boolean; viewerId: string; onReport: (t: ReportTarget) => void; onNeedJoin: () => void; onOpenProfile?: (uid: string) => void; onCountChange: (delta: number) => void;
}) {
  const { data, loading, error, reload } = useLoad(() => listGuildFeedReplies({ data: { postId } }), [postId]);
  const replies = data?.replies ?? [];
  const children = (parent: string | null) => replies.filter(r => (r.parentReplyId ?? null) === parent || (parent === null && r.parentReplyId && !replies.some(x => x.id === r.parentReplyId)));

  const remove = async (id: string) => {
    try { await deleteGuildFeedReply({ data: { replyId: id } }); onCountChange(-1); await reload(); }
    catch (e) { toast.error(errorText(e)); }
  };

  const renderThread = (parent: string | null, depth: number): React.ReactNode =>
    children(parent).map(r => (
      <div key={r.id} className={cn(depth > 0 && 'ml-3 border-l border-[#2a2150] pl-3 sm:ml-6')}>
        <ReplyItem reply={r} depth={depth} canReply={canReply} viewerId={viewerId} postId={postId} guildId={guildId}
          onRemove={remove} onReport={onReport} onNeedJoin={onNeedJoin} onOpenProfile={onOpenProfile} onPosted={async () => { onCountChange(1); await reload(); }} />
        {depth < 4 && renderThread(r.id, depth + 1)}
      </div>
    ));

  return (
    <div className="mt-3 space-y-3 border-t border-[#231b44] pt-3">
      {loading && !data ? <p className={cn('text-sm', iw.faint)}>Loading replies…</p> : error ? <p className="text-sm text-rose-300">{error}</p> : replies.length ? renderThread(null, 0) : <p className={cn('text-sm', iw.faint)}>No replies yet.</p>}
      {canReply ? <Composer postId={postId} onPosted={async () => { onCountChange(1); await reload(); }} /> : <button onClick={onNeedJoin} className={cn('text-sm underline', iw.muted)}>Join this Inkwell to reply</button>}
    </div>
  );
}

function ReplyItem({ reply, depth, canReply, viewerId, postId, guildId, onRemove, onReport, onNeedJoin, onOpenProfile, onPosted }: {
  reply: Reply; depth: number; canReply: boolean; viewerId: string; postId: string; guildId: string; onRemove: (id: string) => void; onReport: (t: ReportTarget) => void; onNeedJoin: () => void; onOpenProfile?: (uid: string) => void; onPosted: () => Promise<void>;
}) {
  const [replying, setReplying] = useState(false);
  return (
    <div className="py-1">
      <div className="flex items-start gap-2">
        <Avatar src={reply.authorImage} name={reply.author} size={26} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <button onClick={() => reply.authorId && onOpenProfile?.(reply.authorId)} className="font-semibold text-[#ece7ff] hover:underline">{reply.author}</button>
            <span className={cn('text-xs', iw.faint)}><TimeAgo iso={reply.createdAt} /></span>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#d6cff5]">{reply.content}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ReactionBar targetId={reply.id} targetType="Reply" counts={reply.reactions} mine={reply.myReaction} canReact={canReply} onNeedJoin={onNeedJoin} />
            {depth < 4 && <button onClick={() => (canReply ? setReplying(v => !v) : onNeedJoin())} className={cn('inline-flex items-center gap-1 text-xs hover:text-white', iw.muted)}><CornerDownRight size={12} aria-hidden /> Reply</button>}
            {reply.canDelete && <button onClick={() => onRemove(reply.id)} className="inline-flex items-center gap-1 text-xs text-rose-300/80 hover:text-rose-200"><Trash2 size={12} aria-hidden /> Remove</button>}
            {viewerId && reply.authorId !== viewerId && <button onClick={() => onReport({ guildId, targetType: 'Guild Reply', targetId: reply.id, label: 'this reply' })} className={cn('inline-flex items-center gap-1 text-xs hover:text-white', iw.faint)}><Flag size={12} aria-hidden /> Report</button>}
          </div>
          {replying && <div className="mt-2"><Composer postId={postId} parentReplyId={reply.id} autoFocus onPosted={async () => { setReplying(false); await onPosted(); }} /></div>}
        </div>
      </div>
    </div>
  );
}

function Composer({ postId, parentReplyId, autoFocus, onPosted }: { postId: string; parentReplyId?: string; autoFocus?: boolean; onPosted: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await createGuildFeedReply({ data: { postId, content: text.trim(), parentReplyId } }); setText(''); await onPosted(); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex gap-2">
      <textarea value={text} onChange={e => setText(e.target.value)} autoFocus={autoFocus} rows={1} maxLength={4000} placeholder={parentReplyId ? 'Write a reply…' : 'Add to the discussion…'} className={cn(iw.input, 'min-h-[42px] resize-y')} />
      <button onClick={() => void send()} disabled={busy || !text.trim()} className={cn(iw.btn, iw.primary, 'shrink-0 self-start')}>{busy ? <Loader2 size={14} className="animate-spin" /> : 'Reply'}</button>
    </div>
  );
}
