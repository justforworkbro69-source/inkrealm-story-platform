import { useEffect, useState } from 'react';
import { loginWithRedirect } from 'zitejs/auth';
import { listChapterDiscussion, postChapterComment } from '../lib/stories.functions';
import { listMyUserSafetyControls } from '../lib/help.functions';

type CommentRow = Awaited<ReturnType<typeof listChapterDiscussion>>[number];

export default function ChapterDiscussion({ chapterId, user, onCountChange }: { chapterId: string; user: any; onCountChange?: (count:number)=>void }) {
  const [rows, setRows] = useState<CommentRow[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    const comments = await listChapterDiscussion({ data: { chapterId } });
    const controls = user ? await listMyUserSafetyControls() : [];
    const hidden = new Set(controls.filter(c => ['Block','Mute'].includes(c.type)).map(c => c.targetUserId));
    const visible=comments.filter(c => !hidden.has(c.authorId));setRows(visible);onCountChange?.(visible.length);
  };
  useEffect(() => { refresh().catch(e => setMessage(e instanceof Error ? e.message : 'Comments could not load')); }, [chapterId,user?.id]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { loginWithRedirect(); return; }
    setBusy(true); setMessage('');
    try { await postChapterComment({ data: { chapterId, content: draft } }); setDraft(''); await refresh(); setMessage('Comment posted.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Comment could not be posted'); }
    finally { setBusy(false); }
  };
  return <section id="reader-comments" className="mx-auto mt-8 max-w-3xl border-t pt-6" style={{borderColor:'var(--reader-border)',color:'var(--reader-ink)'}}>
    <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-[#8a785f]">Reader community</p><h2 className="mt-1 text-xl font-black">Chapter conversation</h2></div><span className="rounded-full bg-[#f0e9fb] px-3 py-1 text-xs font-extrabold text-[#5D3FD3]">{rows.length} comments</span></div>
    <form onSubmit={submit} className="mt-4 rounded-2xl border p-4" style={{background:'var(--reader-panel)',borderColor:'var(--reader-border)'}}>
      <label className="block text-sm font-extrabold" htmlFor="chapter-comment">Share a thought about this chapter</label>
      <textarea id="chapter-comment" value={draft} onChange={e => setDraft(e.target.value)} maxLength={2500} rows={3} className="mt-2 w-full rounded-xl border p-3 text-sm" style={{background:'var(--reader-bg)',color:'var(--reader-ink)',borderColor:'var(--reader-border)'}} placeholder="Keep it kind, spoiler-aware and focused on the chapter…"/>
      <div className="mt-2 flex items-center justify-between gap-3"><span className="text-xs text-[#81758a]">{draft.length}/2500</span><button disabled={busy || draft.trim().length < 2} className="rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">{busy ? 'Posting…' : user ? 'Post Comment' : 'Sign in to Comment'}</button></div>
    </form>
    {message && <p role="status" className="mt-3 rounded-xl bg-[#f0e9fb] p-3 text-sm font-bold text-[#4c30b6]">{message}</p>}
    <div className="mt-4 space-y-3">{rows.map(row => <article key={row.id} className="rounded-xl border p-4" style={{background:'var(--reader-panel)',borderColor:'var(--reader-border)'}}><div className="text-xs font-extrabold text-[#5D3FD3]">{row.authorName}</div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#554966]">{row.content}</p></article>)}
      {!rows.length && <p className="rounded-xl border border-dashed p-5 text-center text-sm opacity-70" style={{borderColor:'var(--reader-border)'}}>No comments yet. Start a thoughtful conversation.</p>}
    </div>
  </section>;
}