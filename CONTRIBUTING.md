# Contributing to INKREALM

## Zite-owned generated files — hard rule

`zite.schema.json`, `.zite/` (and each app's generated Zite typings) are
**owned by the Zite platform**. They are the output of the linked Zite
workspace database and must never be hand-edited on GitHub.

- **Schema changes originate in Zite** (tables/fields/enum options changed in
  the Zite workspace), then reach GitHub through the supported workflow:

  ```bash
  npx zitejs sync      # pull the live Zite database schema (needs ZITE_DB_TOKEN)
  npx zitejs generate  # regenerate .zite/ clients and typings
  ```

- A commit that legitimately changes these files must have the marker
  **`zite-sync-generated`** in its commit subject. CI enforces this on every
  pull request (`scripts/verify-generated-file-provenance.mjs`).
- **Code-only PRs must leave the generated schema untouched.** If a merge
  conflict touches `zite.schema.json`, resolve it by re-running
  `npx zitejs sync` + `npx zitejs generate`, never by picking hunks by hand.
- Never create tables/fields by editing the JSON. Additive schema work needs
  explicit approval in the Zite workspace first (see
  `docs/ZITE_SYNC_REPAIR.md` for the deferred-field list).

## Everything else

- Run the battery before opening a PR: `npm run typecheck`, `npm run lint`,
  `node scripts/verify-*.mjs`, and per-app `npm run build`.
- Do not force-push or rewrite `main`. History repair of generated-file
  commits is coordinated in issue #41 and requires explicit owner approval.
