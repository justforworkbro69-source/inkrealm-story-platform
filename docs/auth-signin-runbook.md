# INKREALM — Sign-in, Remember Me and session runbook

INKREALM uses **Zite managed authentication** (the platform's `/auth/*` sign-in service, backed by better-auth) as the single authentication authority for the Reader Platform, Writer's Studio, Guild Hall and the Admin portal. No custom session system, cookie or token store exists anywhere in the app code.

## What the app does

| Concern | Where | Behaviour |
| --- | --- | --- |
| Start sign-in | `loginWithRedirect()` from `zitejs/auth`, used across `routes/index.tsx`, `routes/admin.tsx`, staff portals and Writer's Studio | Navigates to the platform's `/auth/login` screen, preserving the deep-link destination. |
| Dedicated sign-in page | `apps/inkrealm-read-create/src/routes/signin.tsx` (`/signin`) | INKREALM's own sign-in landing page. It explains the available methods, links to the managed screen, and never reads/writes tokens or cookies itself. |
| Sign-out | `logout({ returnTo })` → `POST /auth/logout` | Clears this browser's sealed session cookie and returns the user to the given page. Used in the Reader Platform account menu, Writer's Studio top bar and `/signin`. |
| Member identity enrichment | `apps/inkrealm-read-create/zite.auth.ts` (`afterSignUp`, `afterSignIn`, `verifySession` hooks) | Creates the Reader Profiles row if missing, issues the immutable Member ID (`INK-XXXXXXXXXX`), refreshes `lastActiveAt`. Hooks **fail open** — a hook error never locks a user out. |
| Role enforcement | `platform.functions.ts`, `guild.functions.ts`, `stories.functions.ts` (`requirePlatformRole`, `requireNotRestricted`) | Every privileged server function re-checks the platform role from the database on the server; nothing trusts client state. Member IDs are **never** an auth factor. |

## Remember Me (what is actually supported)

- The managed sign-in screen issues the session as a **sealed cookie**. "Remember me" keeps that session persistent across browser restarts; unremembered sessions end when the browser closes.
- A Start app's `zitejs/auth` entry point exposes only the managed actions (`loginWithRedirect`, `logout`, `updateProfile`, `useAuth`). It does **not** expose better-auth's `signIn.email({ rememberMe })` client, so INKREALM cannot render its own password form on top of the managed endpoints. The `/signin` page therefore offers a "Remember me on this device" choice as an explicit, honest explanation and hands the visitor to the managed screen rather than faking a custom login form.
- No password, token or session value is ever written to `localStorage` or `sessionStorage` by INKREALM.

## Known limitation: remote session listing and revocation

The managed-auth API available to this app does **not** support:

- listing a user's active sessions across devices;
- "sign out of all other devices" / revoke an individual remote session;
- device/session management screens.

Signing out ends **only the current browser's** session. Ending sessions on other devices requires signing out on each device. This limitation is surfaced in the UI copy on `/signin` and in the account sign-out menu; it is a platform capability gap, not something the app can work around without building a competing session store (which is explicitly out of scope).

## Admin and staff access

- Owner / Co-owner access to `/admin` is granted by the protected-owner allowlist (`ZITE_INKREALM_OWNER_EMAIL` / `ZITE_INKREALM_OWNER_EMAILS`) plus the `PlatformRoles` table.
- Admin, Moderator and Editor use their own portals (`/administrator`, `/moderator`, `/editor`).
- All portal routes redirect signed-out visitors to the managed sign-in screen.

## Verification notes

- Typecheck: `npx tsc -p apps/inkrealm-read-create/tsconfig.app.json --noEmit`
- Build: `cd apps/inkrealm-read-create && npx vite build`
- This runbook documents behaviour verified by typecheck, production build and source review. A live sign-in round trip must still be exercised against the deployed environment (the dev environment has no managed-auth token).
