#!/usr/bin/env node
/**
 * The clip competition's database rules, run on an in-process Postgres.
 *
 *   npm install --no-save @electric-sql/pglite
 *   node scripts/test-clips.mjs
 *
 * PGlite is Postgres compiled to WebAssembly: the migration and the tests
 * are executed for real, not parsed. What it cannot do is hold two sessions
 * at once, so the races (twenty votes at the same instant, five closings at
 * the same instant) are in supabase/tests/clips.sh, which needs a server and
 * runs in CI.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sql = (p) => readFileSync(join(root, p), 'utf8');

const { PGlite } = await import('@electric-sql/pglite');
const lines = [];
const db = new PGlite();
const opt = { onNotice: (n) => lines.push(n.message) };

await db.exec(sql('supabase/tests/clips/00_env.sql'));
await db.exec(sql('supabase/migrations/0030_clip_competition.sql'));
// Twice, because a migration that cannot be applied twice cannot be retried.
await db.exec(sql('supabase/migrations/0030_clip_competition.sql'));
await db.exec(sql('supabase/migrations/0031_hardening.sql'));
await db.exec(sql('supabase/migrations/0031_hardening.sql'));
await db.exec(sql('supabase/migrations/20261206230000_clip_admin_accounts.sql'));
await db.exec(sql('supabase/migrations/20261206230000_clip_admin_accounts.sql'));
lines.length = 0;
await db.exec(sql('supabase/tests/clips/10_rules.sql'), opt);

let failed = 0;
for (const l of lines) {
  if (l.startsWith('FAILED')) failed += 1;
  if (l.startsWith('ok') || l.startsWith('FAILED')) console.log('  ' + l);
}
const passed = lines.filter((l) => l.startsWith('ok')).length;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed || passed === 0 ? 1 : 0);
