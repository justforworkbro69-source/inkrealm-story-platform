/**
 * Zite generated-file provenance guard (issue #41, required repair #7).
 *
 * zite.schema.json and .zite/ are owned by the Zite platform: schema changes
 * must originate in the Zite workspace and reach GitHub through `npx zitejs
 * sync` + `npx zitejs generate`. Ordinary GitHub PRs must leave these files
 * untouched. When a change IS legitimate (a real Zite sync), the originating
 * commit subject must carry the marker `zite-sync-generated` so the change is
 * attributable to the supported workflow.
 *
 * Usage: node scripts/verify-generated-file-provenance.mjs [base] [head]
 *   base  default: origin/main
 *   head  default: HEAD
 *
 * The check FAILS (exit 1) when any commit in `base..head` that touches
 * zite.schema.json or .zite/ lacks the marker and is not already part of
 * origin/main (merge-commits that carry main's own history are exempt).
 */
import { execFileSync } from 'node:child_process';

const base = process.argv[2] || process.env.PROVENANCE_BASE || 'origin/main';
const head = process.argv[3] || process.env.PROVENANCE_HEAD || 'HEAD';
const MARKER = 'zite-sync-generated';
const OWNED_PATHS = ['zite.schema.json', '.zite/'];

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function gitOk(...args) {
  try {
    git(...args);
    return true;
  } catch {
    return false;
  }
}

// ---- validate refs -------------------------------------------------------
for (const [label, ref] of [['base', base], ['head', head]]) {
  if (!gitOk('rev-parse', '--verify', `${ref}^{commit}`)) {
    console.error(`❌ provenance guard: ${label} ref '${ref}' does not resolve.`);
    console.error('   Fetch history first (CI uses fetch-depth: 0) or pass explicit SHAs.');
    process.exit(1);
  }
}

// ---- commits in range that touch Zite-owned generated files --------------
let commits = [];
try {
  commits = git('rev-list', '--no-merges', `${base}..${head}`, '--', ...OWNED_PATHS)
    .split('\n')
    .filter(Boolean);
} catch (error) {
  console.error('❌ provenance guard: could not list the commit range.');
  console.error(String(error));
  process.exit(1);
}

const offenders = [];
for (const sha of commits) {
  // A commit that already lives on origin/main was accepted by the mainline
  // review flow; it is not part of "this PR's" changes.
  if (gitOk('merge-base', '--is-ancestor', sha, 'origin/main')) continue;
  const subject = git('log', '-1', '--format=%s', sha);
  if (!subject.includes(MARKER)) offenders.push({ sha: sha.slice(0, 7), subject });
}

if (offenders.length > 0) {
  console.error('❌ Zite-generated files were changed without the supported-workflow marker.');
  console.error('   zite.schema.json and .zite/ must only change via `npx zitejs sync`');
  console.error('   + `npx zitejs generate`, and the sync commit subject must contain');
  console.error(`   '${MARKER}'. Offending commits:`);
  for (const { sha, subject } of offenders) console.error(`   - ${sha}  ${subject}`);
  console.error('   See CONTRIBUTING.md and docs/ZITE_SYNC_REPAIR.md.');
  process.exit(1);
}

console.log(
  commits.length === 0
    ? 'Zite generated-file provenance holds (no generated-file changes in range).'
    : `Zite generated-file provenance holds (${commits.length} attributed sync commit(s) with '${MARKER}').`
);
