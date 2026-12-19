import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { PenLine } from 'lucide-react';

export const Route = createFileRoute('/$')({
  component: StudioNotFoundPage,
});

function StudioNotFoundPage() {
  const navigate = useNavigate();
  return (
    <main id="main-content" role="alert" className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-4 p-6 text-center" style={{ color: 'var(--ink)' }}>
      <PenLine size={42} style={{ color: 'var(--gold)' }} />
      <p className="eyebrow">INKREALM WRITER'S STUDIO</p>
      <h1 style={{ font: '700 30px var(--font-serif)' }}>404 · Page not found</h1>
      <p className="muted" style={{ fontSize: 13 }}>
        This studio page does not exist or has moved. Your manuscripts are safe in your workspace.
      </p>
      <div className="flex gap-2">
        <Link to="/" className="gold-btn">Return to studio</Link>
        <button onClick={() => void navigate({ to: '/' })} className="secondary-btn">Open my novels</button>
        <button onClick={() => window.history.back()} className="secondary-btn">← Go back</button>
      </div>
    </main>
  );
}
