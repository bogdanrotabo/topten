#!/usr/bin/env node
/**
 * The local preview: the site, with a real database behind it and no account.
 *
 *   npm install --no-save @electric-sql/pglite sharp
 *   node scripts/dev.mjs [--port 4180] [--scenario populated|empty|winner|next]
 *
 * It serves the repository the way GitHub Pages does (directories resolve to
 * index.html, an unknown path gets 404.html) and answers /rest/v1/rpc/* from
 * an in-process Postgres that has had migration 0030 applied to it -- the same
 * SQL production will run, called through the same functions.
 *
 * Nothing here reaches production. Sign-in is replaced by a picker of marked
 * test players (config.js is served with DEV on), every seeded row carries
 * is_test, and the thumbnails are crops of our own cover art, because the
 * seeded video ids are not real videos.
 *
 * Scenarios, switchable while it runs at /__dev/scenario?name=…
 *   populated  the opening edition, open, 13 approved clips (default)
 *   empty      exactly what production starts with: one edition, nobody in it
 *   winner     the opening edition closed and final; the cover is the poster
 *   next       the same, with edition 2 open and the poster first in the archive
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', process.env.PORT || 4180));
const sqlFile = (p) => readFileSync(join(root, p), 'utf8');

const { PGlite } = await import('@electric-sql/pglite');
let db;
let scenario = arg('scenario', 'populated');

const U = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ADMIN = { n: 99, email: 'owner@example.test' };

/* Thirteen invented players. The names are test data and say so in the row. */
const PLAYERS = [
  ['Kestrel', 'xbox', 'Pier jump, no bounce', 41, false],
  ['Nova', 'ps5', 'Roof to road', 36, false],
  ['Marlow', 'ps5', 'Bridge gap at dusk', 29, false],
  ['Sunday_Driver', 'xbox', 'Parking garage, level 5 to street', 22, false],
  ['Maximiliano_de.la-Costa9', 'ps5', 'The longest clip title anyone could reasonably type in this box, landing and all'.slice(0, 80), 17, false],
  ['vex', 'ps5', 'Storm drain', 14, true],
  ['Okapi', 'xbox', 'Dirt bike over the canal', 11, false],
  ['Juniper', 'ps5', 'Two wheels, then four', 9, false],
  ['Halcyon', 'xbox', 'Causeway at 200', 7, false],
  ['Tamsin', 'ps5', 'Motel sign clearance', 4, false],
  ['Rook', 'xbox', 'Ramp truck', 3, false],
  ['Lior', 'ps5', 'Backwards, somehow', 1, false],
  ['Wren', 'xbox', 'First try', 0, false],
];

async function as(n, email, oauth, sql, params = []) {
  const claims = n == null ? '' : JSON.stringify({
    sub: U(n), email: email || `player${n}@example.test`, role: 'authenticated',
    session_id: '0a000000-0000-4000-8000-000000000000',
  });
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  return db.query(sql, params);
}

async function build(name) {
  if (db) await db.close();
  db = new PGlite();
  await db.exec(sqlFile('supabase/tests/clips/00_env.sql'));
  await db.exec(sqlFile('supabase/migrations/0030_clip_competition.sql'));
  await db.exec(sqlFile('supabase/migrations/0031_hardening.sql'));
  await db.exec(sqlFile('supabase/migrations/20261206150000_clip_am_i_admin.sql'));
  await db.exec(sqlFile('supabase/migrations/20261206171000_clip_admin_visitors.sql'));
  await db.exec(sqlFile('supabase/migrations/20261206230000_clip_admin_accounts.sql'));
  await db.exec(`insert into auth.users (id, email)
    select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'player' || n || '@example.test'
    from generate_series(1, 60) n;
    insert into auth.users (id, email) values ('${U(ADMIN.n)}', '${ADMIN.email}');
    insert into auth.identities (user_id, provider) select id, 'google' from auth.users;
    update public.editions set is_test = true;`);
  scenario = name;
  if (name === 'empty') return;

  const slug = 'the-cleanest-landing';
  let i = 0;
  for (const [handle, platform, title, , spoiler] of PLAYERS) {
    i += 1;
    await as(i, null, false, `select public.clip_submit($1,$2,$3,$4,$5,$6,true)`,
      [slug, handle, platform, title, spoiler, `TESTclip${String(i).padStart(3, '0')}`]);
  }
  // One left in the queue, one rejected, so the admin page has something to do.
  await as(14, null, false, `select public.clip_submit($1,'Pending_Pat','ps5','Waiting for a moderator',false,'TESTclip014',true)`, [slug]);
  await as(15, null, false, `select public.clip_submit($1,'TooLong','xbox','Forty-five seconds of it',false,'TESTclip015',true)`, [slug]);
  const codes = (await db.query(`select code, handle from public.entries order by created_at, handle`)).rows;
  const code = (h) => codes.find((c) => c.handle === h).code;
  for (const [handle] of PLAYERS) {
    await as(ADMIN.n, ADMIN.email, true, `select public.clip_admin_moderate($1,'approved')`, [code(handle)]);
    await db.query(`select pg_sleep(0.002)`);
  }
  await as(ADMIN.n, ADMIN.email, true, `select public.clip_admin_moderate($1,'rejected','Longer than 30 seconds. Trim it and send it again.')`, [code('TooLong')]);
  // Votes come from players 20-60, none of whom has a clip.
  for (const [handle, , , votes] of PLAYERS) {
    for (let v = 0; v < votes; v += 1) {
      await as(20 + v, null, false, `select public.clip_vote($1,true)`, [code(handle)]);
    }
  }
  await as(21, null, false, `select public.clip_report($1,'Looks like it was recorded off a TV.')`, [code('Rook')]);

  if (name === 'winner' || name === 'next') {
    await db.exec(`update public.editions set opens_at = '2026-11-16 12:00+01', closes_at = '2026-11-22 20:00+01' where slug = '${slug}';
                   select public.clip_finalize_due();`);
    await as(ADMIN.n, ADMIN.email, true, `select public.clip_admin_set_poster($1, 11, null)`, [slug]);
  }
  if (name === 'next') {
    await as(ADMIN.n, ADMIN.email, true, `select public.clip_admin_save_edition($1::jsonb)`, [JSON.stringify({
      slug: 'funniest-npc-encounter', title: 'Funniest NPC Encounter',
      brief: 'One GTA VI clip, 30 seconds at most, of an NPC doing something nobody scripted.',
      rules: ['Your own gameplay, PS5 or Xbox Series X|S.', '30 seconds or less, on YouTube.'],
      opens_at: new Date(Date.now() - 3600e3).toISOString(), published: true, cover: 'landing', accent: '#3FD6C6', is_test: true,
    })]);
    await as(1, null, false, `select public.clip_submit('funniest-npc-encounter','Nova','ps5','He just kept walking',false,'TESTclip101',true)`);
    await as(2, null, false, `select public.clip_submit('funniest-npc-encounter','Kestrel','xbox','Hot dog stand',false,'TESTclip102',true)`);
    for (const r of (await db.query(`select code from public.entries where youtube_id like 'TESTclip10%'`)).rows) {
      await as(ADMIN.n, ADMIN.email, true, `select public.clip_admin_moderate($1,'approved')`, [r.code]);
    }
  }
  await db.query(`select set_config('request.jwt.claims', '', false)`);
}

await build(scenario);

/* --------------------------------------------------------------- serving -- */

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

const DEV_CONFIG = `/* Served by scripts/dev.mjs in place of config.js. */
window.TOPTEN_CONFIG = {
  SUPABASE_URL: "", SUPABASE_ANON_KEY: "dev-anon", GA_MEASUREMENT_ID: "",
  CONTACT_EMAIL: "hello@topten.one", SITE: location.origin,
  DEV: true, THUMB_BASE: "/__dev/thumb/",
  SUPPORT_LINK: "https://donate.stripe.com/eVqfZa3gG2oB3mm6Sg0co0w"
};`;

let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

async function thumb(id, res) {
  const sharp = (await import('sharp')).default;
  const h = createHash('sha1').update(id).digest();
  const src = join(root, 'assets/cover/src/landing-wide.png');
  const left = Math.floor((h[0] / 255) * (1536 - 640));
  const top = Math.floor((h[1] / 255) * (864 - 360));
  const buf = await sharp(src).extract({ left, top, width: 640, height: 360 })
    .modulate({ hue: (h[2] % 5) * 12 - 24, brightness: 1.15 }).jpeg({ quality: 70 }).toBuffer();
  res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=3600' });
  res.end(buf);
}

function sendFile(res, file, status = 200) {
  res.writeHead(status, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = decodeURIComponent(url.pathname);

    if (path === '/config.js') {
      res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' });
      return res.end(DEV_CONFIG);
    }
    if (path === '/__dev/scenario') {
      const name = url.searchParams.get('name');
      if (!['populated', 'empty', 'winner', 'next'].includes(name)) { res.writeHead(400); return res.end('unknown scenario'); }
      await serial(() => build(name));
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end('scenario: ' + name);
    }
    if (path === '/__dev/state') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ scenario }));
    }
    if (path === '/__dev/save' && req.method === 'POST') {
      /* Lets a test hand over a picture it drew (the story card is a canvas). */
      const name = String(url.searchParams.get('name') || '').replace(/[^a-z0-9._-]/gi, '');
      const chunks = []; for await (const c of req) chunks.push(c);
      const { mkdirSync, writeFileSync } = await import('node:fs');
      mkdirSync(join(root, 'preview-shots'), { recursive: true });
      writeFileSync(join(root, 'preview-shots', name), Buffer.concat(chunks));
      res.writeHead(204); return res.end();
    }
    if (path.startsWith('/__dev/thumb/')) return thumb(path.slice(13).replace(/\.jpg$/, ''), res);

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.slice(13);
      if (!/^clip_[a-z_]+$/.test(fn)) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"message":"not found"}'); }
      let body = '';
      for await (const c of req) body += c;
      const args = body ? JSON.parse(body) : {};
      const auth = String(req.headers.authorization || '');
      const m = auth.match(/^Bearer dev:(\d+)$/);
      const who = m ? Number(m[1]) : null;
      const role = who == null ? 'anon' : 'authenticated';
      const keys = Object.keys(args);
      const call = `select public.${fn}(${keys.map((k, i) => `${k.replace(/[^a-z_]/g, '')} => $${i + 1}`).join(', ')}) as r`;
      const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
      const out = await serial(async () => {
        const claims = who == null ? '' : JSON.stringify({
          sub: U(who), email: who === ADMIN.n ? ADMIN.email : `player${who}@example.test`, role,
          session_id: '0a000000-0000-4000-8000-000000000000',
        });
        try {
          await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
          await db.exec(`set role ${role}`);
          const r = await db.query(call, vals);
          return { status: 200, body: r.rows[0].r };
        } catch (e) {
          return { status: e.code === '42501' ? 403 : 400, body: { code: e.code || 'P0001', message: e.message } };
        } finally {
          await db.exec('reset role');
        }
      });
      res.writeHead(out.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(out.body ?? null));
    }
    if (path.startsWith('/rest/v1/')) { res.writeHead(204); return res.end(); }

    let file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(301, { location: path + '/' + url.search }); return res.end(); }
      file = join(file, 'index.html');
    }
    if (existsSync(file) && statSync(file).isFile()) return sendFile(res, file);
    return sendFile(res, join(root, '404.html'), 404);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end(String(e && e.stack || e));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`TOPTEN.ONE preview on http://localhost:${PORT}/  (scenario: ${scenario})`);
});
