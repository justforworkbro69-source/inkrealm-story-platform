# Environment variables

Configure these values in the appropriate Zite app/workspace Secrets. Never put secret values in source control, issue comments or documentation.

| Variable | Purpose | Notes |
|---|---|---|
| `ZITE_APP_URL` | Canonical INKREALM app URL used when building notification and invitation links. | Use the published Read & Create app URL. |
| `ZITE_WRITER_STUDIO_URL` | Public URL of the deployed Writer's Studio app for cross-app navigation links. | Use the published Writer's Studio app URL; when unset, links fall back to same-origin paths. |
| `ZITE_INKREALM_OWNER_EMAILS` | Server-side allowlist for the initial Platform Owner claim. | Configure exactly one email address. The legacy singular `ZITE_INKREALM_OWNER_EMAIL` is still read for compatibility. |
| `ZITE_INKREALM_COOWNER_EMAIL` | Server-side identity for the protected Co-owner claim. | Configure exactly one email address. |
| `ZITE_INKREALM_COONWER_EMAIL` | Legacy misspelled Co-owner secret name retained for compatibility. | Prefer the correctly spelled variable above; remove the legacy secret only after confirming no deployed app still relies on it. |
| `ZITE_DB_TOKEN` | Database token used by the Zite CLI schema-sync workflow. | Keep it in the Zite execution environment only; never expose it in logs or commit it. |

## Schema sync safety

1. Review the exact additive table/field diff before applying it.
2. Apply the approved change through Zite's supported schema workflow.
3. Verify the live database table and field names.
4. Run the Zite sync so generated schema/client files reflect the live database.
5. Run all GitHub Actions checks and inspect the published app before release.

If `ZITE_DB_TOKEN` is unavailable in a sandbox, do not work around the missing credential by editing generated files manually. Request the correctly scoped token through the workspace's approved secret-management process.
