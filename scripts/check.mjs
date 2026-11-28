#!/usr/bin/env node
/**
 * The checks a change has to pass before it goes out.
 *
 *   node scripts/check.mjs
 *
 * Each one exists because its absence would be silent: a module that does not
 * parse draws nothing and says nothing; a page that was never written is a 404
 * nobody visits before a visitor does; a class the stylesheet has never heard
 * of is markup that renders as unstyled text.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bad = [];

/* 1. The browser module parses as a module. It is expected to fail at run
      time -- there is no window here -- and only a SyntaxError means broken.
      `node --check` would read it as a script and wave a module-only error
      through, which is how this check came to exist. */
try {
  await import(pathToFileURL(join(root, 'assets/c/app.js')).href);
} catch (e) {
  if (e instanceof SyntaxError) bad.push(`assets/c/app.js does not parse as a module: ${e.message}`);
}

/* 2. The scripts parse, without being run. */
const scripts = readdirSync(join(root, 'scripts')).filter((f) => f.endsWith('.mjs'));
for (const f of scripts) {
  const r = spawnSync(process.execPath, ['--check', join(root, 'scripts', f)], { encoding: 'utf8' });
  if (r.status !== 0) bad.push(`scripts/${f} does not parse`);
}

/* 3. The two plain scripts every page loads. */
for (const f of ['config.js', 'ga.js']) {
  try { new Function(readFileSync(join(root, f), 'utf8')); } catch (e) { bad.push(`${f} does not parse: ${e.message}`); }
}

/* 4. Every page the site promises is a file, and each one asks for the
      stylesheet and the module, and still says the two lines every page says. */
const pages = ['index.html', 'vote/index.html', 'enter/index.html', 'archive/index.html', 'clip/index.html',
  'admin/index.html', 'terms.html', 'privacy.html', '404.html'];
for (const p of pages) {
  if (!existsSync(join(root, p))) { bad.push(`${p} was not written`); continue; }
  const html = readFileSync(join(root, p), 'utf8');
  if (!/\/assets\/c\/competition\.css\?v=[0-9a-f]{10}/.test(html)) bad.push(`${p} does not load the stylesheet`);
  if (!/\/assets\/c\/app\.js\?v=[0-9a-f]{10}/.test(html)) bad.push(`${p} does not load the module`);
  if (!html.includes('Unaffiliated with Rockstar Games')) bad.push(`${p} has lost the disclaimer`);
  if (!html.includes('Swiss made')) bad.push(`${p} has lost the origin line`);
}

if (bad.length) {
  console.error('check: ' + bad.length + ' problem(s)\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log(`check: ${pages.length} pages, ${scripts.length} scripts — all present and parsing.`);
