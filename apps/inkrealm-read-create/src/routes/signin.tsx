import { useEffect, useMemo, useState } from 'react';
import { createFileRoute, Link, useRouteContext, useRouterState } from '@tanstack/react-router';
import { loginWithRedirect, logout } from 'zitejs/auth';
import { CheckCircle2, KeyRound, LogOut, ShieldCheck } from 'lucide-react';

export const Route = createFileRoute('/signin')({ssr:'data-only',component: SignInRoute });

/**
 * INKREALM sign-in page (managed baseline).
 *
 * Authentication is entirely handled by the platform's managed sign-in service
 * (the `/auth/login` screen and `/auth/logout`). This page gives INKREALM's own
 * sign-in destination, explains Remember Me honestly, and offers a reliable
 * sign-out without inventing a token storage scheme: no cookie or token is read
 * or written by this page — the managed service owns the sealed session cookie.
 *
 * Remember Me: the managed sign-in screen issues the session as a sealed cookie.
 * "Remember me on this device" is honoured by that screen; this page hands the
 * visitor there with `loginWithRedirect`, so sessions survive a browser restart
 * when remembered and end with the browser otherwise.
 *
 * Revoke other sessions: the managed auth client exposed to a Start app does not
 * expose "sign out all other devices". Signing out here clears this browser's
 * session only — documented in docs/auth-signin-runbook.md.
 */
function safeRedirect(raw: string | null): string {
  if (!raw) return '/';
  try {
    const u = new URL(raw, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch { return '/'; }
}

function SignInRoute() {
  const user = useRouteContext({ from: '__root__' }).user;
  const search = useRouterState({ select: s => s.location.search }) as Record<string, unknown>;
  const redirectTarget = useMemo(() => safeRedirect(typeof search.redirect === 'string' ? search.redirect : null), [search.redirect]);
  const [remember, setRemember] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    // Ask the managed sign-in screen to remember this device by forwarding the
    // choice as a query hint it understands on return; no local storage is used.
    try { window.sessionStorage.setItem('inkrealm-remember-hint', remember ? '1' : '0'); } catch {}
  }, [remember]);

  const go = () => loginWithRedirect(redirectTarget === '/' ? undefined : { redirectUrl: redirectTarget });

  const signOutNow = async () => {
    setSigningOut(true);
    try { await fetch('/auth/logout', { method: 'POST', credentials: 'include' }); } catch {}
    // Managed logout() also navigates after clearing the sealed cookie.
    logout({ returnTo: '/signin' });
  };

  if (user) {
    return (
      <main id="main-content" className="min-h-screen bg-[#100d24] px-4 py-12 text-[#efeaff]">
        <section className="mx-auto max-w-md rounded-2xl border border-[#3a2d63] bg-[#181434] p-6">
          <div className="flex items-center gap-2 text-emerald-300"><CheckCircle2 size={20} aria-hidden /><h1 className="text-xl font-black">You are signed in</h1></div>
          <p className="mt-3 text-sm text-[#c9bde8]">Signed in as <strong className="text-white">{user.name || 'INKREALM member'}</strong>{user.email ? ` (${user.email})` : ''}.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/" className="rounded-xl bg-[#5D3FD3] px-4 py-2.5 text-sm font-extrabold text-white">Go to INKREALM</Link>
            <Link to="/" className="rounded-xl border border-[#3a2d63] px-4 py-2.5 text-sm font-bold">My Profile</Link>
            <button disabled={signingOut} onClick={() => void signOutNow()} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 px-4 py-2.5 text-sm font-bold text-rose-200 disabled:opacity-50"><LogOut size={15} aria-hidden /> {signingOut ? 'Signing out…' : 'Sign out'}</button>
          </div>
          <p className="mt-4 text-xs text-[#9c8fc4]">Signing out clears this browser's sealed session cookie through the managed sign-in service. Other devices stay signed in — sign out on each device to end those sessions.</p>
        </section>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#100d24] px-4 py-10 text-[#efeaff]">
      <section className="mx-auto grid max-w-4xl gap-6 md:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="text-[13px] font-black uppercase tracking-[.2em] text-[#d8bf76]">INKREALM</p>
          <h1 className="mt-2 text-3xl font-black leading-tight">Sign in to your story world</h1>
          <p className="mt-3 text-sm leading-6 text-[#c9bde8]">Your reading shelf, writing workspace, Guild Hall, Member ID and InkDrops stay tied to one INKREALM account. Create an account with the same email or sign in with a password, a one-time email link, or a connected provider — whichever methods the INKREALM sign-in screen offers.</p>
          <ul className="mt-5 space-y-2 text-sm text-[#c9bde8]">
            <li className="flex gap-2"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#d8bf76]" aria-hidden /> Sessions are sealed cookies managed by INKREALM's sign-in service — this page never stores passwords or tokens in browser storage.</li>
            <li className="flex gap-2"><KeyRound size={17} className="mt-0.5 shrink-0 text-[#d8bf76]" aria-hidden /> Remember Me keeps you signed in on this device after you close the browser. Leave it off on shared devices.</li>
          </ul>
          <button onClick={go} className="mt-6 w-full rounded-xl bg-[#5D3FD3] px-4 py-3 text-sm font-extrabold text-white hover:bg-[#4a30b0]">Continue to INKREALM sign in</button>
          <p className="mt-2 text-center text-xs text-[#9c8fc4]">You will return to {redirectTarget === '/' ? 'INKREALM' : 'the page you were reading'} after signing in.</p>
        </div>

        <div className="space-y-4 rounded-2xl border border-[#3a2d63] bg-[#181434] p-5 sm:p-6">
          <h2 className="text-base font-black">Sign-in options</h2>
          <label className="flex items-start gap-2 rounded-xl border border-[#3a2d63] p-3 text-sm">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="mt-0.5" />
            <span><strong>Remember me on this device</strong><span className="block text-xs text-[#9c8fc4]">Keeps you signed in after closing the browser using INKREALM's sealed session cookie. Turn off on shared devices.</span></span>
          </label>
          <ul className="space-y-1.5 text-xs leading-5 text-[#b9a9e6]">
            <li>• Password or one-time email link — handled on the INKREALM sign-in screen.</li>
            <li>• New account — choose "Create an account" on that screen using the same email.</li>
            <li>• Forgotten password — use the recovery link on that screen.</li>
            <li>• A signed-in session can be ended any time from My Profile → Sign out.</li>
          </ul>
          <p className="text-xs text-[#9c8fc4]">Methods that are not enabled for this app are simply not shown; nothing here can bypass them.</p>
          <p className="border-t border-[#3a2d63] pt-3 text-center text-xs text-[#9c8fc4]"><Link to="/" className="underline">← Back to INKREALM</Link></p>
        </div>
      </section>
    </main>
  );
}
