import { ClientOnly, createRootRouteWithContext, HeadContent, Outlet, Scripts, useRouterState, type ErrorComponentProps } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import type { ZiteRouterContext } from 'zitejs/start';
import { Toaster } from '@project/components/ui/sonner';
import appCss from '../index.css?url';
import InstallAppPrompt from '../components/InstallAppPrompt';

export const Route = createRootRouteWithContext<ZiteRouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'INKREALM — Discover, Read & Create Stories' },
      { name: 'description', content: 'Discover original stories, read new chapters, join reader communities and create your own fiction with INKREALM.' },
      { name: 'theme-color', content: '#17132e' },
      { property: 'og:site_name', content: 'INKREALM' },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'INKREALM — Discover, Read & Create Stories' },
      { property: 'og:description', content: 'Discover original stories, read new chapters, join reader communities and create your own fiction with INKREALM.' },
      { name: 'twitter:card', content: 'summary' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }, { rel: 'manifest', href: '/manifest.webmanifest' }, { rel: 'icon', href: '/inkrealm-icon.svg', type: 'image/svg+xml' }, { rel: 'apple-touch-icon', href: '/inkrealm-icon.svg' }],
  }),
  component: Outlet,
  errorComponent: RootError,
  notFoundComponent: RootNotFound,
  shellComponent: RootDocument,
});

function RootError({ error, reset }: ErrorComponentProps) {
  return (
    <main id="main-content" role="alert" className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-4 p-6 text-center text-[#efeaff]">
      <p className="text-[13px] font-black uppercase tracking-[.2em] text-[#d8bf76]">INKREALM</p>
      <h1 className="text-2xl font-black">Something interrupted this page</h1>
      <p className="text-sm leading-6 text-[#c9bde8]">Your account and saved work are unaffected. Try again, or return to the home page.</p>
      <details className="w-full rounded-xl border border-[#3a2d63] bg-[#181434] p-3 text-left text-xs text-[#b9a9e6]">
        <summary className="cursor-pointer font-bold">Technical detail</summary>
        <p className="mt-2 break-words font-mono">{(error as { message?: string })?.message || 'Unknown error'}</p>
      </details>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={() => reset()} className="rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white">Try again</button>
        <a href="/" className="rounded-xl border border-[#3a2d63] px-4 py-2.5 text-sm font-bold">Return to INKREALM</a>
      </div>
    </main>
  );
}

function RootNotFound() {
  return (
    <main id="main-content" className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-4 p-6 text-center text-[#efeaff]">
      <p className="text-[13px] font-black uppercase tracking-[.2em] text-[#d8bf76]">INKREALM</p>
      <h1 className="text-2xl font-black">This page is not in the story</h1>
      <p className="text-sm leading-6 text-[#c9bde8]">The page you asked for does not exist or was moved. Discover is the best place to pick up again.</p>
      <a href="/" className="rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white">Return to INKREALM</a>
    </main>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  // Apply the saved platform preference at the document shell so /admin and every
  // route share the same appearance before page-specific components mount.
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/inkrealm-sw.js').catch(() => {});
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      let preference: 'light' | 'dark' | 'system' = 'dark';
      try {
        const saved = localStorage.getItem('inkrealm-appearance');
        if (saved === 'light' || saved === 'dark' || saved === 'system') preference = saved;
      } catch {}
      root.dataset.theme = preference;
      root.classList.toggle('dark', preference === 'dark' || (preference === 'system' && media.matches));
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:font-bold focus:text-[#17132e]">Skip to main content</a>
        <NavigationProgress />
        {children}
        <ClientOnly fallback={null}><InstallAppPrompt /></ClientOnly>
        <Toaster />
        <Scripts />
      </body>
    </html>
  );
}

// The bar appears at once and creeps towards the end while the page loads, so opacity and width each get their own timing.
const PHASE_CLASSES = {
  idle: 'scale-x-0 opacity-0 [transition:none]',
  running: 'scale-x-90 opacity-100 [transition:transform_8s_cubic-bezier(0.1,0.7,0.3,1),opacity_150ms]',
  done: 'scale-x-100 opacity-0 [transition:transform_200ms_ease-out,opacity_300ms_ease-out_200ms]',
} as const;

/** A thin bar while a click's next page loads, since the current page stays on screen until it's ready. */
function NavigationProgress() {
  const navigating = useRouterState({ select: state => state.status === 'pending' });
  const [phase, setPhase] = useState<keyof typeof PHASE_CLASSES>('idle');

  useEffect(() => {
    if (navigating) {
      // A click during the last bar's fade starts a new bar from empty, rather than shrinking the full one.
      setPhase(current => (current === 'done' ? 'idle' : current));
      // A quick navigation finishes before the bar would appear, so it never flickers.
      const show = setTimeout(() => setPhase('running'), 150);
      return () => clearTimeout(show);
    }
    setPhase(current => (current === 'running' ? 'done' : 'idle'));
    // Long enough for the done transition: 200 ms to fill, then a 300 ms fade.
    const hide = setTimeout(() => setPhase('idle'), 500);
    return () => clearTimeout(hide);
  }, [navigating]);

  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-primary motion-reduce:[transition:none] ${PHASE_CLASSES[phase]}`}
    />
  );
}
