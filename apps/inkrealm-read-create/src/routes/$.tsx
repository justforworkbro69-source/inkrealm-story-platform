import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { BookOpen, Compass, Home, Search } from 'lucide-react';
import { useState } from 'react';

export const Route = createFileRoute('/$')({
  component: NotFoundPage,
});

function NotFoundPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-4 p-6 text-center text-[#efeaff]">
      <BookOpen size={44} className="text-[#d8bf76]" />
      <p className="text-[13px] font-black uppercase tracking-[.22em] text-[#d8bf76]">INKREALM</p>
      <h1 className="text-4xl font-black">404 · Page not found</h1>
      <p className="text-sm leading-6 text-[#c9bde8]">
        The page you were looking for does not exist or has moved. The stories are all still here.
      </p>
      <form
        onSubmit={e => {
          e.preventDefault();
          window.location.href = q.trim() ? '/?q=' + encodeURIComponent(q.trim()) : '/';
        }}
        className="flex w-full max-w-sm gap-2"
      >
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search stories…"
          aria-label="Search stories"
          className="flex-1 rounded-xl border border-[#44356f] bg-[#17132e] px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
        />
        <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white">
          <Search size={16} /> Search
        </button>
      </form>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/" className="inline-flex items-center gap-1 rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white">
          <Home size={16} /> Home
        </Link>
        <button onClick={() => void navigate({ to: '/' })} className="inline-flex items-center gap-1 rounded-xl border border-[#6b51b7] px-4 py-2.5 text-sm font-bold">
          <Compass size={16} /> Browse the catalogue
        </button>
        <button onClick={() => window.history.back()} className="rounded-xl border border-[#6b51b7] px-4 py-2.5 text-sm font-bold">
          ← Go back
        </button>
      </div>
    </main>
  );
}
