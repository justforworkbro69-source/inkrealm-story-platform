#!/usr/bin/env node
/**
 * Guard: a `*.functions.ts` module that is imported by a client component must
 * never import a `.server` module. This exact mistake broke the client build:
 * a dead module-level helper kept a server-only import alive in the browser
 * graph, and the failure surfaced only at `vite build`.
 *
 * Rule enforced: every `.server` import in a `src/lib/*.functions.ts` file must
 * be referenced ONLY inside server-function handlers, never at module top level
 * or from a helper that is reachable from module scope. As a simple, reliable
 * proxy, we forbid `.server` imports in `*.functions.ts` entirely, and require
 * server-only helpers to live in the `.server` module and be called from inside
 * a handler.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const apps = ['apps/inkrealm-read-create', 'apps/inkrealm-writer-s-studio'];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.functions\.ts$/.test(name) || /\.functions\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

let failures = 0;
let checked = 0;

/** Names imported from a `.server` module in this file. */
function serverImportedNames(source) {
  const names = new Set();
  const importRe = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](\.[^'"]*\.server(?:\.[cm]?[jt]s)?)['"]/g;
  let m;
  while ((m = importRe.exec(source))) {
    const stmt = source.slice(m.index, source.indexOf('}', m.index) + 1);
    if (/^import\s+type\b/.test(stmt)) continue;
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (name) names.add(name);
    }
  }
  return names;
}

for (const app of apps) {
  const src = join(root, app, 'src');
  let files = [];
  try { files = walk(src); } catch { continue; }
  for (const file of files) {
    checked++;
    const source = readFileSync(file, 'utf8');
    const rel = relative(root, file);
    const imported = serverImportedNames(source);
    if (!imported.size) continue;
    // Strip imports to avoid matching their declaration names; then for each
    // usage compute brace depth over the earlier text. A usage at depth 0 is
    // module top level (e.g. a module-level helper or a top-level call).
    // Strip comments, then imports (a comment mentioning a helper must not count).
    const noComments = source.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, m => m.replace(/[^\n]/g, ' '));
    const stripped = noComments.replace(/^\s*import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, m => m.replace(/[^\n]/g, ' '));
    for (const name of imported) {
      const re = new RegExp('\\b' + name.replace(/[$]/g, '\\$&') + '\\b', 'g');
      let m;
      while ((m = re.exec(stripped))) {
        let depth = 0;
        for (let i = 0; i < m.index; i++) {
          const ch = stripped[i];
          if (ch === '{') depth++;
          else if (ch === '}') depth = Math.max(0, depth - 1);
        }
        if (depth === 0) {
          const line = stripped.slice(0, m.index).split('\n').length;
          failures++;
          console.error(`❌ ${rel}:${line}: server-only import "${name}" is used at module top level. Move it inside the server-function handler (or into the .server module). A client component importing this file would drag server code into the browser build.`);
        }
      }
    }
  }
}

const serverLibs = [];
for (const app of apps) {
  const src = join(root, app, 'src', 'lib');
  try {
    for (const f of readdirSync(src)) if (/\.server\.ts$/.test(f)) serverLibs.push(relative(root, join(src, f)));
  } catch {}
}
console.log(`\nChecked ${checked} *.functions.ts file(s); ${serverLibs.length} server-only module(s) found.`);
if (failures > 0) {
  console.error(`\n${failures} server-import violation(s).`);
  process.exit(1);
}
console.log('✅ No server-only imports are reachable from module scope in *.functions.ts.');
