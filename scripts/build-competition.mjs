#!/usr/bin/env node
/**
 * Write the pages of the clip competition.
 *
 *   node scripts/build-competition.mjs            from the live database
 *   node scripts/build-competition.mjs --offline  without a network (shells only)
 *
 * Also called by scripts/build.mjs, so the six-hourly rebuild writes these
 * with everything else.
 *
 * Every page is a real file, because GitHub Pages serves nothing else:
 *
 *   /                  the current edition (or, between editions, its winner)
 *   /vote/  /enter/  /archive/  /admin/
 *   /clip/             a clip by ?c=code
 *   /clip/<code>/      one file per approved clip, so a shared link has a
 *                      preview card with the edition, the player and the picture
 *   /edition/<slug>/   one file per published edition; the permanent address
 *                      of its result
 *   /404.html          draws a clip or an edition that has no file yet -- an
 *                      entry approved since the last rebuild still opens
 *
 * The page a browser gets is complete without JavaScript as far as the
 * challenge goes (title, requirement, rules, closing time); the board, the
 * votes and the forms are drawn by assets/c/app.js.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => join(root, p);
const SITE = 'https://topten.one';
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ENT[c]);
const pad2 = (n) => String(n).padStart(2, '0');
const stampOf = (p) => createHash('sha256').update(readFileSync(R(p))).digest('hex').slice(0, 10);

/* What production is seeded with. Used when the database cannot be read (or
   has not had migration 0030 yet), so the page is never built empty. */
const FIRST = {
  number: 1, slug: 'the-cleanest-landing', title: 'The Cleanest Landing', state: 'open', cover: 'landing', accent: '#3FD6C6',
  brief: 'One GTA VI clip, 30 seconds at most, showing the jump, the landing and three more seconds of unbroken gameplay.',
  rules: [
    'Your own gameplay, captured on PS5 or Xbox Series X|S.',
    '30 seconds or less, uploaded to YouTube (Shorts are fine) as public or unlisted, with embedding allowed.',
    'Show the jump, the landing, and three more seconds of continuous gameplay. No cuts between them.',
    'One entry per player. A moderator checks length, theme and your publishing declaration before it appears.',
    'Voting is free: one vote per account per clip, and you can take it back until the edition closes.',
    'Closes Sunday at 20:00 Zurich time. The ten clips with the most votes make the final board.',
  ],
  opens_at: null, closes_at: null,
};
const NEXT_UP = ['Funniest NPC Encounter', 'Best Night Drive', 'Closest Finish'];

function config() {
  const src = readFileSync(R('config.js'), 'utf8');
  const pick = (k) => (src.match(new RegExp(k + ':\\s*"([^"]*)"')) || [])[1] || '';
  return { url: pick('SUPABASE_URL'), key: pick('SUPABASE_ANON_KEY'), ga: pick('GA_MEASUREMENT_ID'), support: pick('SUPPORT_LINK') };
}

const zurich = (iso) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich',
}).format(new Date(iso)).replace(' at ', ', ');

function head({ title, description, path, image, noindex, cfg, v }) {
  const img = image || `${SITE}/assets/cover/landing-og.jpg`;
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://esm.sh https://www.googletagmanager.com",
    "style-src 'self' https://fonts.googleapis.com", "style-src-attr 'unsafe-inline'",
    'font-src https://fonts.gstatic.com',
    /* Analytics sends its hits as images too, and through a host per country. */
    "img-src 'self' data: blob: https://i.ytimg.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://www.google.ch",
    'frame-src https://www.youtube-nocookie.com',
    `connect-src 'self' ${cfg.url} https://www.youtube.com https://esm.sh https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://stats.g.doubleclick.net`,
    "base-uri 'self'", "form-action 'self'", "object-src 'none'", "manifest-src 'self'",
  ].join('; ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${esc(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${SITE}${esc(path)}">`}
<meta name="theme-color" content="#100D1E">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TOPTEN.ONE">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${esc(path)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/assets/c/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">
<link rel="manifest" href="/manifest.json">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&amp;family=DM+Sans:opsz,wght@9..40,400..700&amp;display=swap">
<link rel="stylesheet" href="/assets/c/competition.css?v=${v.css}">
<script src="/config.js?v=${v.config}"></script>
${cfg.ga ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(cfg.ga)}"></script>\n<script src="/ga.js"></script>` : ''}
<script type="module" src="/assets/c/app.js?v=${v.app}"></script>
</head>`;
}

/* Where it is made, said once at the top and once at the bottom of every page.
   The flag is drawn in CSS: a red square and a white cross need no image. */
const origin = '<span class="origin"><span class="ch-flag" role="img" aria-label="Swiss flag"></span>Swiss made · Available worldwide</span>';

const nav = (current, solid) => `<nav class="nav${solid ? ' nav--solid' : ''}" aria-label="Main">
  <a class="brand" href="/" aria-label="TOPTEN.ONE, front page">TOPTEN<b>.ONE</b></a>
  ${origin}
  <div class="nav-links">
    <a href="/"${current === 'home' ? ' aria-current="page"' : ''}>Competition</a>
    <a href="/archive/"${current === 'archive' ? ' aria-current="page"' : ''}>Archive</a>
    <button type="button" class="nav-me" id="nav-me" hidden>Sign in</button>
  </div>
</nav>`;

const footer = (cfg) => `<footer class="foot"><div class="wrap">
  <p class="foot-origin">${origin}</p>
  <span>TOPTEN.ONE · weekly clip challenges by the TOPTEN.ONE community · © 2026</span>
  <nav aria-label="Footer"><a href="/vote/">Vote</a><a href="/enter/">Enter</a><a href="/archive/">Archive</a><a href="/#rules">Rules</a><a href="/terms.html">Terms</a><a href="/privacy.html">Privacy</a>${cfg.support ? `<a href="${esc(cfg.support)}" rel="noopener">Support TOPTEN.ONE</a>` : ''}<a href="/find/">Earlier rankings</a><a href="#" id="foot-account">Sign in</a></nav>
  <p class="disclaimer">Independent fan community. Unaffiliated with Rockstar Games.</p>
</div></footer>`;

const shell = ({ view, current, body, ...h }) => `${head(h)}
<body data-view="${view}">
<a class="skip" href="#main">Skip to content</a>
${view === 'home' ? '' : nav(current, true)}
${body}
${footer(h.cfg)}
</body>
</html>
`;

const splitTitle = (t) => { const w = String(t).trim().split(/\s+/); return w.length < 2 ? [t] : [w.slice(0, -1).join(' '), w[w.length - 1]]; };

function homePage(e, ctx) {
  const c = e.cover;
  const closes = e.closes_at
    ? `Closes <b><time datetime="${esc(e.closes_at)}">${esc(zurich(e.closes_at))}</time></b> Zurich time`
    : 'Closes <b>Sunday, 20:00</b> Zurich time';
  const body = `<header class="hero" id="hero">
${nav('home', false)}
<picture class="hero-art" id="hero-art">
  <source media="(max-width: 760px)" type="image/webp" srcset="/assets/cover/${c}-tall-540.webp 540w, /assets/cover/${c}-tall-864.webp 864w" sizes="100vw">
  <source media="(max-width: 760px)" srcset="/assets/cover/${c}-tall-864.jpg" sizes="100vw">
  <source type="image/webp" srcset="/assets/cover/${c}-wide-1024.webp 1024w, /assets/cover/${c}-wide-1536.webp 1536w, /assets/cover/${c}-wide-1920.webp 1920w" sizes="100vw">
  <img src="/assets/cover/${c}-wide-1536.jpg" alt="" width="1536" height="864" fetchpriority="high" decoding="async">
</picture>
<div class="hero-copy"><div class="hero-inner" id="hero-inner">
  <p class="kicker" id="hero-kicker"><span class="tag">Edition ${pad2(e.number)}</span> Weekly GTA VI clip challenge</p>
  <h1 id="hero-title">${splitTitle(e.title).map((l) => `<span>${esc(l)}</span>`).join(' ')}</h1>
  <p class="brief" id="hero-brief">${esc(e.brief)}</p>
  <p class="closes" id="hero-closes">${closes}</p>
  <div class="actions" id="hero-actions"><a class="btn btn--primary" href="/enter/">Enter your clip</a><a class="btn btn--ghost" href="#rules">See challenge rules</a></div>
</div></div>
</header>
<main id="main">
<section class="section"><div class="wrap" id="board" aria-live="off"><div class="section-head"><div><p class="eyebrow">Edition ${pad2(e.number)} · ${esc(e.title)}</p><h2>The board</h2></div></div>
  <noscript><p class="note">The board needs JavaScript. The challenge and its rules are below.</p></noscript><p class="skeleton">Loading the board…</p></div></section>
<section class="section" id="rules"><div class="wrap">
  <div class="section-head"><div><p class="eyebrow">How it works</p><h2>Challenge rules</h2></div><p>One challenge a week, ten places on the board, one winner in the archive. Play on PS5 or Xbox Series X|S; no game account is linked.</p></div>
  <ol class="rules" id="rules-list">${e.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
  <div style="margin-top:36px"><p class="eyebrow">Coming up</p><p class="note">The next TOPTEN.ONE community challenges.</p>
  <ul class="next-up">${NEXT_UP.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
</div></section>
${ctx.cfg.support ? `<section class="section" id="support"><div class="wrap">
  <div class="section-head"><div><p class="eyebrow">Keep it running</p><h2>Support TOPTEN.ONE</h2></div>
  <p>Entering and voting are free and stay free. If you like the challenge, you can chip in towards running it. A contribution buys nothing in the competition: no votes, no place, no entry.</p></div>
  <a class="btn btn--ghost" href="${esc(ctx.cfg.support)}" rel="noopener">Support with any amount from $2</a>
  <p class="note" style="margin-top:10px">Paid securely through Stripe. Voluntary and non-refundable.</p>
</div></section>` : ''}
<section class="section" id="past" hidden><div class="wrap">
  <div class="section-head"><div><p class="eyebrow">Archive</p><h2>Last winner</h2></div><p><a href="/archive/">Every finished edition</a></p></div>
  <ul class="archive" id="past-list"></ul>
</div></section>
</main>`;
  return shell({ view: 'home', current: 'home', body, path: '/',
    title: `${e.title} — weekly GTA VI clip challenge | TOPTEN.ONE`,
    description: `${e.brief} Enter on PS5 or Xbox Series X|S, vote for free, ten places on the board.`,
    image: `${SITE}/assets/cover/${c}-og.jpg`, ...ctx });
}

const viewPage = (view, current, title, description, path, ctx, extra = {}) => shell({
  view, current, title, description, path, ...ctx, ...extra,
  body: `<main id="main"><div class="wrap section" id="view" style="padding-top:0"><p class="skeleton">Loading…</p>
<noscript><p class="note">This page needs JavaScript.</p></noscript></div></main>`,
});

export async function buildCompetition({ offline = false, log = console.log } = {}) {
  const cfg = config();
  const v = { css: stampOf('assets/c/competition.css'), app: stampOf('assets/c/app.js'), config: stampOf('config.js') };
  const ctx = { cfg, v };
  const write = (p, html) => { mkdirSync(dirname(R(p)), { recursive: true }); writeFileSync(R(p), html); };

  let board = null; let archive = []; const boards = [];
  if (!offline) {
    const rpc = async (fn, args = {}) => {
      const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, { method: 'POST',
        headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
      if (!res.ok) throw new Error(`${fn} ${res.status}`);
      return res.json();
    };
    try {
      board = await rpc('clip_board');
      archive = (await rpc('clip_archive')) || [];
      if (board) boards.push(board);
      for (const a of archive) {
        if (board && a.edition.slug === board.edition.slug) continue;
        boards.push(await rpc('clip_board', { p_slug: a.edition.slug }));
      }
    } catch (e) {
      /* Before migration 0030 these functions do not exist. The pages are
         still written, from the seeded edition, and say nothing false. */
      log(`  competition: database not read (${e.message}); writing shells from the seeded edition`);
      board = null;
    }
  }
  const e = board ? board.edition : FIRST;

  write('index.html', homePage(e, ctx));
  write('vote/index.html', viewPage('vote', 'home', `Vote on clips — ${e.title} | TOPTEN.ONE`,
    `Watch every clip in ${e.title} and vote for free. One vote per clip, and every clip gets the same frame.`, '/vote/', ctx));
  write('enter/index.html', viewPage('enter', 'home', `Enter your clip — ${e.title} | TOPTEN.ONE`, e.brief, '/enter/', ctx));
  write('archive/index.html', viewPage('archive', 'archive', 'Archive of winners | TOPTEN.ONE',
    'Every finished TOPTEN.ONE edition and the GTA VI clip that won it.', '/archive/', ctx));
  write('clip/index.html', viewPage('clip', 'home', 'Clip | TOPTEN.ONE', 'A clip entered in a TOPTEN.ONE weekly challenge.', '/clip/', ctx, { noindex: true }));
  write('admin/index.html', viewPage('admin', '', 'Admin | TOPTEN.ONE', 'Moderation.', '/admin/', ctx, { noindex: true }));
  write('404.html', shell({ view: '404', current: '', title: 'Nothing here | TOPTEN.ONE', description: 'That address does not exist on TOPTEN.ONE.',
    path: '/404.html', noindex: true, ...ctx,
    body: `<main id="main"><div class="wrap section" id="view" style="padding-top:0"><div class="page-head"><h1>Nothing here</h1><p>That address does not exist.</p>
<div class="actions"><a class="btn btn--primary" href="/">This week's challenge</a><a class="btn btn--ghost" href="/archive/">Archive</a></div></div></div></main>` }));

  const urls = [{ u: '/' }, { u: '/vote/' }, { u: '/enter/' }, { u: '/archive/' }];
  if (board || offline === false) {
    /* One file per clip and per edition. Rewritten whole, so a clip that was
       withdrawn loses its file and its preview card on the next build. */
    if (board) {
      for (const d of ['clip', 'edition']) {
        if (!existsSync(R(d))) continue;
        for (const x of readdirSync(R(d), { withFileTypes: true })) if (x.isDirectory()) rmSync(join(R(d), x.name), { recursive: true });
      }
    }
    for (const b of boards) {
      const ed = b.edition;
      write(`edition/${ed.slug}/index.html`, viewPage('archive', 'archive', `${ed.title} — Edition ${pad2(ed.number)} | TOPTEN.ONE`,
        `${ed.brief} ${b.final ? 'The final result.' : 'The board so far.'}`, `/edition/${ed.slug}/`, ctx, { image: `${SITE}/assets/cover/${ed.cover}-og.jpg` }));
      urls.push({ u: `/edition/${ed.slug}/`, at: (ed.finalized_at || '').slice(0, 10) || null });
      for (const x of b.entries) {
        if (x.removed || !x.youtube_id) continue;
        write(`clip/${x.code}/index.html`, viewPage('clip', 'home', `${x.title} by ${x.handle} — ${ed.title} | TOPTEN.ONE`,
          `Edition ${pad2(ed.number)} · ${x.platform === 'ps5' ? 'PS5' : 'Xbox Series X|S'} · watch the clip and vote on TOPTEN.ONE.`, `/clip/${x.code}/`, ctx,
          { image: x.spoiler ? `${SITE}/assets/cover/${ed.cover}-og.jpg` : `https://i.ytimg.com/vi/${x.youtube_id}/hqdefault.jpg` }));
        urls.push({ u: `/clip/${x.code}/` });
      }
    }
  }
  const clips = boards.reduce((n, b) => n + b.entries.filter((x) => !x.removed).length, 0);
  log(`  competition: front page, vote/, enter/, archive/, admin/, 404 · ${boards.length} edition page(s), ${clips} clip page(s)`);
  return urls;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildCompetition({ offline: process.argv.includes('--offline') });
}
