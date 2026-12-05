#!/usr/bin/env node
/**
 * Write the pages of the clip competition.
 *
 *   node scripts/build-competition.mjs            from the live database
 *   node scripts/build-competition.mjs --offline  without a network (shells only)
 *
 * Also called by scripts/build.mjs, which adds the sitemap, robots.txt and the
 * manifest; the hourly rebuild runs that.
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
 *   /terms.html  /privacy.html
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
  return { url: pick('SUPABASE_URL'), key: pick('SUPABASE_ANON_KEY'), ga: pick('GA_MEASUREMENT_ID'), support: pick('SUPPORT_LINK'),
    mail: pick('CONTACT_EMAIL') || 'hello@topten.one' };
}

const zurich = (iso) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich',
}).format(new Date(iso)).replace(' at ', ', ');

function head({ title, description, path, image, noindex, cfg, v }) {
  const img = image || `${SITE}/assets/cover/landing-og.jpg`;
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://www.googletagmanager.com",
    "style-src 'self' https://fonts.googleapis.com", "style-src-attr 'unsafe-inline'",
    'font-src https://fonts.gstatic.com',
    /* Analytics sends its hits as images too, and through a host per country. */
    "img-src 'self' data: blob: https://i.ytimg.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://www.google.ch",
    'frame-src https://www.youtube-nocookie.com',
    `connect-src 'self' ${cfg.url} https://www.youtube.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://stats.g.doubleclick.net`,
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
<script src="/pwa.js" defer></script>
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

/* The share bar, as on rotabo.app: the networks by name, a copy button, and
   the phone's own sheet where there is one. TikTok has no address that
   accepts a link, so its button copies the link and opens TikTok to paste it. Plain links, written at build
   time, so they work before any script has loaded and without one. */
function sharebar(e) {
  const url = `${SITE}/`;
  const text = `${e.title}: this week's GTA VI clip challenge on TOPTEN.ONE. Enter your clip or vote.`;
  const u = encodeURIComponent(url); const t = encodeURIComponent(text);
  const nets = [
    ['X', `https://x.com/intent/post?text=${t}&url=${u}`],
    ['WhatsApp', `https://wa.me/?text=${t}%20${u}`],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${t}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ['Threads', `https://www.threads.net/intent/post?text=${t}%20${u}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ['Email', `mailto:?subject=${encodeURIComponent(e.title + ' on TOPTEN.ONE')}&body=${t}%0A%0A${u}`],
  ];
  return `<div class="sharebar" data-share-url="${esc(url)}" data-share-text="${esc(text)}"><div class="wrap">
  <span class="sb-k">Share TOPTEN.ONE</span>
  <button class="sb-btn" type="button" data-share-copy>Copy link</button>
  ${nets.map(([n, h]) => `<a class="sb-btn" href="${esc(h)}"${h.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"'}>${n}</a>`).join('\n  ')}
  <button class="sb-btn" type="button" data-share-tiktok>TikTok</button>
  <button class="sb-btn" type="button" data-share-sheet hidden>More</button>
</div></div>`;
}

const footer = (cfg) => `<footer class="foot"><div class="wrap">
  <p class="foot-origin">${origin}</p>
  <span>Weekly clip challenges by the TOPTEN.ONE community · © 2026 TopTen.one</span>
  <a href="https://kissmyass.online/" aria-label="Kiss My Ass" title="Kiss My Ass"><img src="/icons/kissmyass.png" width="36" height="36" alt="" loading="lazy"></a>
  <nav aria-label="Footer"><a href="/vote/">Vote</a><a href="/enter/">Enter</a><a href="/archive/">Archive</a><a href="/#rules">Rules</a><a href="/terms.html">Terms</a><a href="/privacy.html">Privacy</a>${cfg.support ? `<a href="${esc(cfg.support)}" rel="noopener">Support TOPTEN.ONE</a>` : ''}<a href="#" id="foot-account">Sign in</a></nav>
  <p class="disclaimer">Independent fan community. Unaffiliated with Rockstar Games.</p>
  <div class="family-visit-meter" data-footer-visits="">
  <span><bdi data-foot-total="">—</bdi> <span data-foot-total-label="">Total visitors</span></span>
  <span><i aria-hidden="true"></i><bdi data-foot-online="">—</bdi> <span data-foot-online-label="">Online now</span></span>
</div>
  <script src="/assets/c/footer-visits.js?v=${stampOf('assets/c/footer-visits.js')}" defer></script>
</div></footer>`;

const shell = ({ view, current, body, ...h }) => `${head(h)}
<body data-view="${view}">
<a class="skip" href="#main">Skip to content</a>
${view === 'home' ? '' : nav(current, true)}
${body}
${sharebar(h.edition || FIRST)}
${footer(h.cfg)}
</body>
</html>
`;

/* The sister sites, at the foot of the front page, as they stood here before
 * the competition replaced the rankings (5414ac51) -- brought back on the
 * owner's instruction, with selfish.now as the fifth door.
 *
 * Each door wears its own ground and its own mark, never this page's colours:
 * a mark repainted in somebody else's palette is a different mark. selfish.now
 * has no icon of its own -- its mark is the wordmark in its masthead -- so its
 * door carries that wordmark, cropped at 2x from the live site on its own dark
 * ground. Every image is served from here: the CSP allows images from 'self'. */
const partners = () => `<section class="section" id="partners"><div class="wrap">
  <p class="eyebrow">Elsewhere</p>
  <div class="pb">
    <a class="pb__b pb__b--gift" href="https://gift.ceo" target="_blank" rel="noopener">
      <span class="pb__w"><img class="pb__mark" src="/icons/gift-mark.svg" width="32" height="32" alt="">gift<b>.ceo</b></span>
      <span class="pb__t">Only CEOs give here.</span>
    </a>
    <a class="pb__b pb__b--rotabo" href="https://rotabo.app" target="_blank" rel="noopener">
      <span class="pb__w"><img class="pb__mark" src="/icons/rotabo-mark.png" width="38" height="22" alt="">Rotabo</span>
      <span class="pb__t">People need things. People have things.</span>
    </a>
    <a class="pb__b pb__b--selfies" href="https://selfies.lol" target="_blank" rel="noopener">
      <span class="pb__w"><img class="pb__mark" src="/icons/selfies-mark.png" width="36" height="36" alt="">selfies<b>.lol</b></span>
      <span class="pb__t">Make your campus impossible to ignore.</span>
    </a>
    <a class="pb__b pb__b--selfish" href="https://selfish.now" target="_blank" rel="noopener">
      <span class="pb__w"><img class="pb__logo" src="/icons/selfish-now-wordmark.png" width="105" height="40" alt="selfish.now"></span>
      <span class="pb__t">Am I selfish for this?</span>
    </a>
    <a class="pb__b pb__b--autosport" href="https://autosportevent.com" target="_blank" rel="noopener">
      <span class="pb__w"><img class="pb__logo" src="/icons/autosportevent-logo.png" width="60" height="40" alt="AutoSport Event"></span>
      <span class="pb__t">Motorsport events · Sibiu</span>
    </a>
  </div>
  <p class="note pb__fine">Four sites by the same people, and AutoSport Event, a sponsor.</p>
</div></section>`;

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
${sharebar(e)}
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
${partners()}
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

/* The two legal pages. Plain documents: no board, no script of their own. */
const proseBody = (title, html) => `<main id="main"><div class="wrap section prose" style="padding-top:0">
<div class="page-head"><h1>${esc(title)}</h1><p>Last updated 28 November 2026.</p></div>
${html}
</div></main>`;

const termsHTML = (cfg) => `
<h2>What this is</h2>
<p>TOPTEN.ONE runs a weekly gameplay-clip challenge for players of Grand Theft Auto VI. It is
an independent fan community and is not affiliated with, endorsed by or sponsored by Rockstar
Games or Take-Two Interactive. Entering and voting are free; nothing is sold and no prize of
monetary value is promised. By entering or voting you accept these terms.</p>

<h2>Entering</h2>
<p>You sign in with a Google account and send a link to your own clip on YouTube: 30 seconds
or less, your own gameplay, on the theme of the edition. One clip per person per edition. By
entering you declare that the clip is yours to publish, and you allow TOPTEN.ONE to show it
(through YouTube's own player), its thumbnail, its title and your player name on this site and
on share cards, for as long as it stays entered. You can withdraw a clip yourself at any
time.</p>

<h2>Moderation</h2>
<p>A clip appears only after a moderator has checked its length, its theme and your
declaration. We may reject or remove a clip that breaks these rules, YouTube's rules or the
game publisher's content rules, or that somebody credibly reports; a rejection says why, and
you may send another clip while the edition is open.</p>

<h2>Voting</h2>
<p>Anyone can watch. A signed-in account may vote once for each clip, may take a vote back
until the edition closes, and may not vote for its own clip. Votes obtained by automation or
by multiple accounts may be removed.</p>

<h2>The result</h2>
<p>An edition closes on Sunday at 20:00, Zurich time. The order is by valid votes; a tie goes
to the clip approved first. The result is saved at the close and is not changed afterwards,
except that a clip removed later keeps its place and loses its video.</p>

<h2>Supporting the site</h2>
<p>A "Support TOPTEN.ONE" link takes a voluntary contribution through Stripe. It is not a
purchase in the competition: it buys no vote, no place and no entry, it has no effect on any
result, and it is not refundable.</p>

<h2>The earlier paid rankings</h2>
<p>Until November 2026 TopTen.one ran public rankings ordered by money paid towards each
listing. They are closed and their pages are no longer published. Payments made to them were
final under the terms in force when they were made; the records are kept as accounting
records.</p>

<h2>Contact</h2>
<p>Questions, and any complaint about a clip: <a href="mailto:${esc(cfg.mail)}">${esc(cfg.mail)}</a>.</p>`;

const privacyHTML = (cfg) => `
<p>We collect as little as a public competition can work with.</p>

<h2>Accounts</h2>
<p>Watching needs no account. To enter a clip or to vote you sign in with Google, and we then
hold the <b>email address</b> Google gives us, so that each person enters and votes once. It is
never shown on the site and is not used for marketing.</p>

<h2>Entries, votes and reports</h2>
<p>If you enter, we store and publish the <b>player name</b>, <b>platform</b>, <b>clip title</b>
and <b>YouTube link</b> you send, with the state of the entry. If you vote, we store <b>which
clips you voted for</b>; the public sees totals only. A report you send about a clip is stored
with your account so that it can be followed up.</p>

<h2>Video</h2>
<p>A clip plays through YouTube's privacy-enhanced player, loaded only when you press play;
until then no request about you goes to YouTube beyond the clip's thumbnail image.</p>

<h2>Visits</h2>
<p>For each visit we keep a random identifier stored in your browser, the address you landed
on, the site that sent you, your browser's language and description, whether it is a phone or
a computer, and any campaign tags in the link. No IP address is stored and none of it is shown
publicly.</p>
<p>We use Google Analytics 4 to count page views. It sets its own cookies and processes an
abbreviated IP address; see <a href="https://policies.google.com/privacy" target="_blank"
rel="noopener">Google's privacy policy</a>. Content blockers are respected: the site works
without it.</p>

<h2>Payments</h2>
<p>A contribution through "Support TOPTEN.ONE" is processed entirely by
<a href="https://stripe.com/privacy" target="_blank" rel="noopener">Stripe</a>, which acts as
its own controller for the payment data you give it. We receive the amount and a session
identifier, never a card number. Records of payments to the earlier paid rankings are kept as
accounting records.</p>

<h2>Where it is kept, and removal</h2>
<p>Accounts and data are kept at Supabase (Frankfurt, EU). To have your entry, your votes or
your account deleted, write to <a href="mailto:${esc(cfg.mail)}">${esc(cfg.mail)}</a> from the
address you signed in with.</p>`;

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
      /* Stop rather than write. A build that cannot read the database would
         put the seeded edition's text over real pages and commit it, and the
         hourly rebuild would do that on every blip. */
      throw new Error(`the database could not be read (${e.message}); nothing was written. `
        + 'Use --offline to write the shells without it.');
    }
  }
  const e = board ? board.edition : FIRST;
  ctx.edition = e;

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

  write('terms.html', shell({ view: 'page', current: '', title: 'Terms | TOPTEN.ONE', path: '/terms.html', ...ctx,
    description: 'The rules of the TOPTEN.ONE weekly clip challenge: entering, moderation, voting, the result.',
    body: proseBody('Terms', termsHTML(cfg)) }));
  write('privacy.html', shell({ view: 'page', current: '', title: 'Privacy | TOPTEN.ONE', path: '/privacy.html', ...ctx,
    description: 'What TOPTEN.ONE stores about accounts, entries, votes and visits, and how to have it removed.',
    body: proseBody('Privacy', privacyHTML(cfg)) }));

  const urls = [{ u: '/' }, { u: '/vote/' }, { u: '/enter/' }, { u: '/archive/' }, { u: '/terms.html' }, { u: '/privacy.html' }];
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
