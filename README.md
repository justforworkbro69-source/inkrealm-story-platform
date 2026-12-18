# INKREALM Story Platform

INKREALM is a multi-app fiction publishing platform. The repository is the source of truth for application code; the connected Zite workspace is the source of truth for live database records and the published Zite applications.

## Workspace layout

- `apps/inkrealm-read-create` — reader experience, discovery, profiles, community, moderation and platform administration.
- `apps/inkrealm-writer-s-studio` — author workspace and manuscript/chapter management.
- `apps/inkrealm-scheduled-chapter-publishing` — scheduled publishing and lifecycle automation.
- `packages/components` — shared UI and domain helpers.
- `automations` — scheduled platform jobs.
- `scripts` — repository verification and regression checks.

## Local development

Use the lockfile and the repository's legacy peer-dependency setting:

```sh
npm ci --legacy-peer-deps
```

Type-check each application:

```sh
npm run typecheck --workspace=@project/inkrealm-read-create
npm run typecheck --workspace=@project/inkrealm-writer-s-studio
npm run typecheck --workspace=@project/inkrealm-scheduled-chapter-publishing
```

The GitHub Actions workflow also runs the Owner/Co-owner, authority, author-workflow, server-import, upgrade-logic, story-search, invitation-privacy, data-integrity, reader-spacing, cache-bound and pagination regression checks.

## Database and generated files

- Apply database changes only through the connected Zite workspace's supported database/schema workflow.
- Do not hand-edit Zite-generated schema/client files in GitHub. Let Zite regenerate them from the live database.
- Prefer additive schema changes. Do not delete tables or fields as part of routine feature work.
- Keep new features capability-gated until the corresponding live tables and fields are verified.
- Never commit database tokens, API keys, invitation tokens or other secrets.

See [Environment variables](docs/ENVIRONMENT.md) and [Schema sync runbook](docs/schema-sync-runbook.md).
