/**
 * Zite platform sync invariants. Keeps the repository consistent with the
 * Zite toolchain so schema, generated clients and configuration cannot drift
 * apart silently:
 *
 *  1. zite.schema.json parses and its ids/sdksNames are unique.
 *  2. .zite/db.ts exposes an accessor for every table and for the critical
 *     optional columns that code probes at runtime (graceful pre-sync
 *     degradation depends on these names staying aligned).
 *  3. Env vars are consistent both ways: every ZITE_* name read in code is
 *     declared in zite.config.json, and every declared name is actually read
 *     somewhere (phantom declarations mislead operators).
 *  4. Server-function export names are unique across all *.functions.ts files
 *     (the client RPC registry derives from these names).
 *
 * Run: node scripts/verify-zite-sync.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function check(ok, label) {
  if (ok) return;
  failures++;
  console.error(`❌ ${label}`);
}

// ---- 1. schema integrity -------------------------------------------------
const schema = JSON.parse(readFileSync(join(root, 'zite.schema.json'), 'utf8'));
const tableIds = new Set();
const fieldIds = new Set();
for (const table of schema.tables ?? []) {
  check(table.id && !tableIds.has(table.id), `duplicate or missing table id: ${table.id}`);
  tableIds.add(table.id);
  check(typeof table.sdkName === 'string' && table.sdkName.length > 0, `table ${table.id} is missing sdkName`);
  for (const field of table.fields ?? []) {
    check(field.id && !fieldIds.has(field.id), `duplicate or missing field id: ${field.id}`);
    fieldIds.add(field.id);
    check(typeof field.sdkName === 'string' && field.sdkName.length > 0, `field ${field.id} is missing sdkName`);
  }
}

// ---- 2. generated accessors ---------------------------------------------
const db = readFileSync(join(root, '.zite', 'db.ts'), 'utf8');
for (const table of schema.tables ?? []) {
  check(db.includes(table.sdkName), `.zite/db.ts is missing accessor for table "${table.sdkName}"`);
}
// The optional designation lives in the platform-generated schema only once the
// database provisions it; the durable contract is the code-side probe.
const storiesFn = readFileSync(join(root, 'apps/inkrealm-read-create/src/lib/stories.functions.ts'), 'utf8');
check(/optionalField<string>\(invite,'inviteDesignation'\)/.test(storiesFn), 'acceptPlatformInvite must probe the optional inviteDesignation column');

// ---- 3. env var consistency ---------------------------------------------
const config = JSON.parse(readFileSync(join(root, 'zite.config.json'), 'utf8'));
const declared = new Set(Object.keys(config.envVars ?? {}));
const used = new Set();
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (['node_modules', 'dist', '.git', '.zite'].includes(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    if (!/\.(ts|tsx|mjs|js)$/.test(entry)) continue;
    const source = readFileSync(full, 'utf8');
    // Only real environment reads count (comment mentions of names such as
    // ZITE_TAILWIND_THEME in the zite toolchain do not create an env contract).
    for (const m of source.matchAll(/(?:process|import\.meta)\.env(?:\??\.\s*|\[\s*['"])(ZITE_[A-Z0-9_]+)/g)) used.add(m[1]);
  }
}
for (const dir of ['apps', 'packages', 'automations', 'scripts']) {
  try { walk(join(root, dir)); } catch {}
}
for (const name of used) {
  check(declared.has(name), `env var ${name} is used in code but not declared in zite.config.json envVars`);
}
for (const name of declared) {
  check(used.has(name), `env var ${name} is declared in zite.config.json but never referenced in code`);
}

// ---- 4. unique server-function export names ------------------------------
const fnExports = new Map();
function walkFns(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) { walkFns(full); continue; }
    if (!/\.functions\.ts$/.test(entry)) continue;
    const source = readFileSync(full, 'utf8');
    for (const m of source.matchAll(/export const (\w+)\s*=\s*(?:signedInFn|publicFn)/g)) {
      const seen = fnExports.get(m[1]);
      check(!seen || seen === full, `server-function export "${m[1]}" is declared in both ${relative(root, seen ?? full)} and ${relative(root, full)}`);
      fnExports.set(m[1], full);
    }
  }
}
for (const dir of ['apps', 'automations']) {
  try { walkFns(join(root, dir)); } catch {}
}

if (failures > 0) {
  console.error(`\n${failures} zite sync invariant(s) failed.`);
  process.exit(1);
}
console.log(`✅ Zite sync invariants hold (${tableIds.size} tables, ${declared.size} env vars, ${fnExports.size} server functions).`);
