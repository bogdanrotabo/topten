/* TOPTEN.ONE — the weekly clip competition, in the browser.
 *
 * One module for every page. <body data-view="…"> says which page this is and
 * the matching function at the bottom draws it. Everything the page knows it
 * learns from the clip_* functions of migration 0030; nothing is counted,
 * ranked or decided here. A vote button changes only after the server has
 * answered, and the place shown next to a clip is the one the server computed.
 *
 * The external player is never loaded with the page. A clip is a picture until
 * somebody presses it, and there is no sound before that.
 */
/* This site is never shown inside somebody else's page. A vote button under an
   invisible frame is a vote somebody was tricked into. The response header
   that says the same thing is set at the edge; this is for when it is not. */
if (window.top !== window.self) {
  document.documentElement.hidden = true;
  try { window.top.location = window.location.href; } catch (_) { /* the frame forbids it; stay hidden */ }
}

const cfg = window.TOPTEN_CONFIG || {};
const SITE = cfg.SITE || 'https://topten.one';
const DEV = cfg.DEV === true;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ENT[c]);
const pad2 = (n) => String(n).padStart(2, '0');
const PLATFORM = { ps5: 'PS5', xbox: 'Xbox Series X|S' };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------------------------------------------------------- words -- */

const ERRORS = {
  sign_in_required: 'Sign in first.',
  edition_not_open: 'This edition is closed. Voting and entries have ended.',
  edition_not_found: 'That edition does not exist.',
  own_clip: 'That is your own clip. You can vote for any other one.',
  clip_unavailable: 'This clip is no longer available.',
  already_entered: 'You already have a clip in this edition. Withdraw it first if you want to send a different one.',
  clip_taken: 'That video is already entered in this edition.',
  handle_taken: 'Somebody is already using that name in this edition. Pick another.',
  bad_handle: 'Use 2 to 24 letters, numbers, spaces, dots, dashes or underscores, starting with a letter or number.',
  bad_title: 'Give the clip a title between 3 and 80 characters.',
  bad_link: 'That does not look like a YouTube link.',
  bad_platform: 'Choose PS5 or Xbox Series X|S.',
  rights_required: 'Confirm that this is your own gameplay and that you may publish it.',
  admin_required: 'This account is not an administrator.',
  reason_required: 'Say why, in a few words. The player sees it.',
  edition_final: 'That edition is final and cannot be changed this way.',
  edition_overlap: 'Another published edition is running in that window.',
  edition_not_final: 'The edition has to be closed first.',
  bad_reason: 'Tell us what is wrong, in 3 to 500 characters.',
  google_required: 'Sign in with Google to do that. Other kinds of account cannot enter or vote.',
  too_many_entries: 'That is the limit of entries for one player in this edition.',
  auth_unavailable: 'Sign-in could not be loaded. Check your connection and try again.',
};
const say = (e) => ERRORS[e && e.message] || (e && e.message && !/^[a-z_]+$/.test(e.message) ? e.message : 'Something went wrong. Try again in a moment.');

/* ----------------------------------------------------------------- time -- */

const fmt = (opts) => new Intl.DateTimeFormat('en-GB', opts);
function zurich(iso) {
  return fmt({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' })
    .format(new Date(iso)).replace(' at ', ', ');
}
function local(iso) {
  return fmt({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })
    .format(new Date(iso)).replace(' at ', ', ');
}
/* True when the visitor's own clock already reads what Zurich's does. */
function sameAsZurich(iso) {
  const o = { hour: '2-digit', minute: '2-digit', day: 'numeric' };
  return fmt(o).format(new Date(iso)) === fmt({ ...o, timeZone: 'Europe/Zurich' }).format(new Date(iso));
}
function closesHTML(e) {
  const verb = e.state === 'scheduled' ? 'Opens' : e.state === 'open' ? 'Closes' : 'Closed';
  const at = e.state === 'scheduled' ? e.opens_at : e.closes_at;
  const you = sameAsZurich(at) ? '' : ` <span class="closes-local">· ${esc(local(at))} for you</span>`;
  return `${verb} <b><time datetime="${esc(at)}">${esc(zurich(at))}</time></b> Zurich time${you}`;
}
const stamp = (iso) => fmt({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })
  .format(new Date(iso)).replace(' at ', ', ');

/* ------------------------------------------------------------------ auth -- */

const REF = (cfg.SUPABASE_URL || '').replace(/^https:\/\//, '').split('.')[0];
const auth = {
  user: null, client: null, _dev: null,
  async init() {
    if (DEV) {
      const n = Number(localStorage.getItem('topten-dev-user') || 0);
      this._dev = n || null;
      this.user = n ? { email: n === 99 ? 'owner@example.test' : `player${n}@example.test` } : null;
      return;
    }
    let stored = false;
    try { stored = !!localStorage.getItem(`sb-${REF}-auth-token`); } catch (_) { /* storage blocked */ }
    const returning = /access_token=|error_description=/.test(location.hash) || /[?&]code=/.test(location.search);
    this.returned = returning;
    if (stored || returning) await this.load();
  },
  async load() {
    if (this.client) return this.client;
    /* Served from this site, at a pinned version, rather than fetched from a
       code host at sign-in: whoever controls that host would be handed every
       voter's session, and the moderator's. */
    if (!window.supabase) {
      await new Promise((ok, no) => {
        const el = document.createElement('script');
        el.src = '/assets/vendor/supabase-2.57.0.js';
        el.onload = ok; el.onerror = () => no(new Error('auth_unavailable'));
        document.head.append(el);
      });
    }
    this.client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    const { data } = await this.client.auth.getSession();
    this.user = data.session ? { email: data.session.user.email } : null;
    return this.client;
  },
  async token() {
    if (DEV) return this._dev ? `dev:${this._dev}` : null;
    if (!this.client) return null;
    const { data } = await this.client.auth.getSession();
    return data.session ? data.session.access_token : null;
  },
  async signIn() {
    if (DEV) { toast('Preview: pick a test player in the yellow bar.'); return; }
    let c;
    try { c = await this.load(); } catch (e) { toast(say(e)); return; }
    /* Where to come back to, kept here as well as in the redirect: if the
       address is not on the project's allow-list the provider returns to the
       front page, and start() sends the visitor on from there. */
    sessionStorage.setItem('topten-return', location.pathname + location.search);
    const { error } = await c.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname + location.search },
    });
    if (error) toast('Google sign-in could not start: ' + error.message);
  },
  async signOut() {
    try { sessionStorage.removeItem('topten-admin-probe'); } catch (_) { /* denied */ }
    if (DEV) { localStorage.removeItem('topten-dev-user'); location.reload(); return; }
    if (this.client) await this.client.auth.signOut();
    location.reload();
  },
};

async function rpc(fn, args = {}, { authed = false } = {}) {
  const key = cfg.SUPABASE_ANON_KEY;
  const token = await auth.token();
  if (authed && !token) { const e = new Error('sign_in_required'); throw e; }
  const res = await fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token || key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error((body && body.message) || 'request_failed'); e.code = body && body.code; throw e; }
  return body;
}

/* --------------------------------------------------------------- pieces -- */

const live = document.createElement('div');
live.className = 'sr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
document.body.append(live);
const announce = (t) => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 40); };

let toastTimer;
function toast(t) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = t; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

const thumb = (id, big) => (cfg.THUMB_BASE ? `${cfg.THUMB_BASE}${id}.jpg`
  : `https://i.ytimg.com/vi/${id}/${big ? 'maxresdefault' : 'mqdefault'}.jpg`);
const thumbFallback = (id) => (cfg.THUMB_BASE ? '' : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
const clipUrl = (code) => `${SITE}/clip/${code}/`;
const clipHref = (code) => `/clip/${code}/`;
const coverSrc = (cover, kind) => `/assets/cover/${cover}-${kind}`;

/* A spoiler stays hidden until this visitor chooses to see it; the choice
   lasts for the visit. */
const revealed = new Set(JSON.parse(sessionStorage.getItem('topten-revealed') || '[]'));
const isHidden = (x) => x.spoiler && !revealed.has(x.code);
function reveal(code) { revealed.add(code); sessionStorage.setItem('topten-revealed', JSON.stringify([...revealed])); }

function pictureHTML(x, big) {
  if (x.removed || !x.youtube_id) return '<span class="spoiler-cover">Clip removed</span>';
  if (isHidden(x)) return '<span class="spoiler-cover"><span>Spoiler<small>Press to reveal the picture</small></span></span>';
  const fb = thumbFallback(x.youtube_id);
  return `<img src="${esc(thumb(x.youtube_id, big))}" alt="" loading="lazy" decoding="async" width="${big ? 1280 : 320}" height="${big ? 720 : 180}"${fb ? ` data-fallback="${esc(fb)}"` : ''}><span class="play" aria-hidden="true"></span>`;
}
function frameLabel(x) {
  if (x.removed) return `Place ${x.rank}: clip removed`;
  return isHidden(x) ? `Reveal the picture for ${x.title} by ${x.handle} (marked as a spoiler)` : `Play ${x.title} by ${x.handle}`;
}
function frameHTML(x, { lead = false, num = true } = {}) {
  const votes = `${x.votes}<small>${x.votes === 1 ? 'vote' : 'votes'}</small>`;
  return `<button type="button" class="frame${lead ? ' frame--lead' : ''}" data-play="${esc(x.code)}" aria-label="${esc(frameLabel(x))}"${x.removed ? ' disabled' : ''}>
    ${pictureHTML(x, lead)}
    ${num ? `<span class="frame-num" aria-hidden="true">${pad2(x.rank)}</span>
    <span class="frame-meta"><span class="frame-title">${esc(x.removed ? 'Clip removed' : x.title)}</span><span class="frame-votes">${votes}</span>
    <span class="frame-by">${esc(x.handle)} · ${esc(PLATFORM[x.platform] || '')}</span></span>` : ''}
  </button>`;
}
function rowHTML(x) {
  return `<li class="row">
    <span class="row-num" aria-label="Place ${x.rank}">${pad2(x.rank)}</span>
    <button type="button" class="row-thumb" data-play="${esc(x.code)}" aria-label="${esc(frameLabel(x))}"${x.removed ? ' disabled' : ''}>${pictureHTML(x, false).replace('<span class="play" aria-hidden="true"></span>', '')}</button>
    <span class="row-text"><span class="row-title">${x.removed ? 'Clip removed' : `<a href="${clipHref(x.code)}">${esc(x.title)}</a>`}</span>
      <span class="row-by">${esc(x.handle)}</span></span>
    <span class="platform">${esc(x.platform === 'ps5' ? 'PS5' : 'Xbox')}</span>
    <span class="row-votes">${x.votes}<small>${x.votes === 1 ? 'vote' : 'votes'}</small></span>
  </li>`;
}
function montageHTML(entries, { limit = 10 } = {}) {
  const top = entries.slice(0, limit);
  const [a, b, c, ...rest] = top;
  let h = '<div class="montage">';
  if (a) h += frameHTML(a, { lead: true });
  if (b) h += frameHTML(b);
  if (c) h += frameHTML(c);
  h += '</div>';
  if (rest.length) h += `<ol class="rows" start="4">${rest.map(rowHTML).join('')}</ol>`;
  return h;
}
const stateLabel = (b) => (b.final
  ? `<span class="provisional provisional--final">Final result</span>`
  : `<span class="provisional">Provisional · as of ${esc(fmt({ hour: '2-digit', minute: '2-digit' }).format(new Date(b.calculated_at)))}</span>`);

/* Thumbnails that are not there fall back once, quietly. */
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (img && img.tagName === 'IMG' && img.dataset.fallback) { img.src = img.dataset.fallback; delete img.dataset.fallback; }
}, true);

/* ---------------------------------------------------------------- player -- */

let boardIndex = new Map();
const remember = (entries) => { for (const x of entries || []) boardIndex.set(x.code, x); };

function embedSrc(id, start) {
  const s = Math.max(0, Math.floor(start || 0));
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0${s ? `&start=${s}` : ''}`;
}
function openPlayer(x, { start = 0 } = {}) {
  let d = $('dialog.player');
  if (!d) {
    d = document.createElement('dialog');
    d.className = 'player';
    d.setAttribute('aria-label', 'Clip player');
    document.body.append(d);
    /* Emptied by hand on every way out. The dialog's own close event is not
       dependable enough to be the thing that stops a video's sound. */
    d.shut = () => { d.innerHTML = ''; if (d.open) d.close(); };
    d.addEventListener('cancel', (ev) => { ev.preventDefault(); d.shut(); });
    d.addEventListener('close', () => { d.innerHTML = ''; });
    d.addEventListener('click', (ev) => { if (ev.target === d) d.shut(); });
  }
  const draw = (from) => {
    d.innerHTML = `<div class="player-bar"><strong>${esc(x.title)} · ${esc(x.handle)}</strong>
        <button type="button" class="btn btn--ghost btn--small" data-close>Close</button></div>
      <div class="stage"><iframe src="${esc(embedSrc(x.youtube_id, from))}" title="${esc(x.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <div class="player-foot"><span>${from ? `<button type="button" class="linkish" data-restart>Play from the start</button> · ` : ''}<a href="${clipHref(x.code)}">Open the clip page</a></span>
        <span>Not playing? <a href="https://www.youtube.com/watch?v=${esc(x.youtube_id)}" target="_blank" rel="noopener">Watch it on YouTube</a></span></div>`;
    $('[data-close]', d).addEventListener('click', () => d.shut());
    const r = $('[data-restart]', d);
    if (r) r.addEventListener('click', () => draw(0));
  };
  draw(start);
  if (!d.open) d.showModal();
}

/* One listener for every picture on every page: the first press on a spoiler
   reveals it, any other press plays. */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-play]');
  if (!b) return;
  const x = boardIndex.get(b.dataset.play);
  if (!x || x.removed) return;
  if (isHidden(x)) {
    reveal(x.code);
    const big = b.classList.contains('frame--lead');
    const keep = $$('.frame-num, .frame-meta', b).map((n) => n.outerHTML).join('');
    b.innerHTML = (b.classList.contains('row-thumb') ? pictureHTML(x, false).replace('<span class="play" aria-hidden="true"></span>', '') : pictureHTML(x, big)) + keep;
    b.setAttribute('aria-label', frameLabel(x));
    announce(`Picture revealed for ${x.title}. Press again to play.`);
    return;
  }
  if (b.dataset.inline != null) {
    b.parentElement.innerHTML = `<iframe src="${esc(embedSrc(x.youtube_id, Number(b.dataset.start || 0)))}" title="${esc(x.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    return;
  }
  openPlayer(x, { start: Number(b.dataset.start || 0) });
});

/* ---------------------------------------------------------------- sheets -- */

function sheet(html) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = html;
  document.body.append(d);
  const shut = d.close.bind(d);
  d.close = () => { if (d.open) shut(); d.remove(); };
  d.addEventListener('cancel', (ev) => { ev.preventDefault(); d.close(); });
  d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-close]')) d.close(); });
  d.showModal();
  return d;
}
function signInSheet(why) {
  const d = sheet(`<h2>Sign in</h2><p>${esc(why)}</p>
    <p class="note" style="margin-top:8px">We use your Google account only to make sure each person enters and votes once. Your email address is never shown on the site.</p>
    <div class="sheet-actions"><button type="button" class="btn btn--primary" data-go>Continue with Google</button>
    <button type="button" class="btn btn--ghost" data-close>Not now</button></div>`);
  $('[data-go]', d).addEventListener('click', () => auth.signIn());
}

function shareLinks(url, text) {
  const u = encodeURIComponent(url); const t = encodeURIComponent(text);
  return [
    ['X', `https://x.com/intent/post?text=${t}&url=${u}`],
    ['WhatsApp', `https://wa.me/?text=${t}%20${u}`],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${t}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ['Threads', `https://www.threads.net/intent/post?text=${t}%20${u}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ['Email', `mailto:?subject=${t}&body=${t}%0A%0A${u}`],
  ];
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied.'); }
  catch (_) { prompt('Copy this link:', text); }
}

/* The share bar on every page: the links are already in the HTML; these are
   the two things a link cannot do. */
/* TikTok takes no link from outside. The honest version of a share button is
   to put the link on the clipboard, say so, and open TikTok. */
async function tiktok(url) {
  let copied = true;
  try { await navigator.clipboard.writeText(url); } catch (_) { copied = false; }
  toast(copied ? 'Link copied. Paste it in your TikTok caption or bio.' : 'Copy this link into your TikTok caption or bio: ' + url);
  window.open('https://www.tiktok.com/', '_blank', 'noopener');
}

function wireSharebars() {
  for (const bar of $$('.sharebar')) {
    const url = bar.dataset.shareUrl; const text = bar.dataset.shareText;
    $('[data-share-copy]', bar).addEventListener('click', () => copy(url));
    $('[data-share-tiktok]', bar)?.addEventListener('click', () => tiktok(url));
    const more = $('[data-share-sheet]', bar);
    if (navigator.share) {
      more.hidden = false;
      more.addEventListener('click', () => navigator.share({ title: 'TOPTEN.ONE', text, url }).catch(() => {}));
    }
  }
}

/* ------------------------------------------------------------ story card -- */

/* 1080 x 1920, drawn here so it always carries the place the server gave and
   the moment that place was computed. The backdrop is the edition's own
   artwork (or its chosen poster), never a frame grabbed from somebody's video. */
async function drawStory(canvas, { edition, entry, final, calculated_at, total }) {
  const W = 1080; const H = 1920;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  await Promise.all([document.fonts.load('800 200px "Barlow Condensed"'), document.fonts.load('600 40px "DM Sans"')]).catch(() => {});
  const img = new Image();
  const local = edition.poster_url && edition.poster_url.startsWith('/') && entry.rank === 1;
  img.src = local ? edition.poster_url : coverSrc(edition.cover, 'story.jpg');
  await img.decode().catch(() => {});
  g.fillStyle = '#100D1E'; g.fillRect(0, 0, W, H);
  if (img.naturalWidth) {
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    g.drawImage(img, (W - img.naturalWidth * s) / 2, 0, img.naturalWidth * s, img.naturalHeight * s);
  }
  let grad = g.createLinearGradient(0, 700, 0, H);
  grad.addColorStop(0, 'rgba(16,13,30,0)'); grad.addColorStop(.45, 'rgba(16,13,30,.9)'); grad.addColorStop(1, '#100D1E');
  g.fillStyle = grad; g.fillRect(0, 700, W, H - 700);
  grad = g.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, 'rgba(16,13,30,.85)'); grad.addColorStop(1, 'rgba(16,13,30,0)');
  g.fillStyle = grad; g.fillRect(0, 0, W, 320);

  const fit = (text, font, max, size) => { let s = size; do { g.font = font.replace('%', s); s -= 4; } while (g.measureText(text).width > max && s > 24); return text; };
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#FFF3DD'; g.font = '800 64px "Barlow Condensed"';
  g.fillText('TOPTEN', 72, 132);
  const w = g.measureText('TOPTEN').width; g.fillStyle = '#FF836E'; g.fillText('.ONE', 72 + w, 132);

  g.fillStyle = '#FFF3DD'; g.font = '800 430px "Barlow Condensed"';
  g.fillText(pad2(entry.rank), 60, 1220);
  g.font = '600 38px "DM Sans"';
  const label = final ? 'FINAL RESULT' : 'PROVISIONAL POSITION';
  const lw = g.measureText(label).width;
  g.fillStyle = final ? '#FF836E' : '#FFF3DD'; g.fillRect(72, 1262, lw + 40, 62);
  g.fillStyle = '#100D1E'; g.fillText(label, 92, 1306);

  g.fillStyle = '#FFF3DD';
  fit(entry.handle.toUpperCase(), '800 %px "Barlow Condensed"', W - 144, 130);
  g.fillText(entry.handle.toUpperCase(), 72, 1470);
  g.fillStyle = '#b9afc9';
  fit(entry.title, '500 %px "DM Sans"', W - 144, 46);
  g.fillText(entry.title, 72, 1540);
  g.fillStyle = '#FFF3DD'; g.font = '700 44px "DM Sans"';
  g.fillText(`${edition.title} · Edition ${pad2(edition.number)}`, 72, 1640);
  g.fillStyle = '#b9afc9'; g.font = '500 34px "DM Sans"';
  g.fillText(`${entry.votes} ${entry.votes === 1 ? 'vote' : 'votes'} · place ${entry.rank} of ${total}`, 72, 1700);
  g.fillText(`${final ? 'Final' : 'Calculated'} ${stamp(calculated_at)}`, 72, 1750);
  g.fillStyle = '#3FD6C6'; g.font = '700 38px "DM Sans"';
  g.fillText(`topten.one/clip/${entry.code}`, 72, 1838);
}
function storySheet(data) {
  const d = sheet(`<h2>Story card</h2><p class="note">1080 × 1920. It carries the place as it stood ${data.final ? 'at the close' : 'when you opened this'}${data.final ? '' : ' — a provisional place can still move'}.</p>
    <canvas class="story-preview" aria-label="Story card preview"></canvas>
    <div class="sheet-actions"><button type="button" class="btn btn--primary" data-save>Save the image</button>
    <button type="button" class="btn btn--ghost" data-close>Close</button></div>`);
  const canvas = $('canvas', d);
  const ready = drawStory(canvas, data);
  $('[data-save]', d).addEventListener('click', async () => {
    await ready;
    canvas.toBlob(async (blob) => {
      const file = new File([blob], `topten-${data.entry.code}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'TOPTEN.ONE' }); return; } catch (_) { /* fall through to a download */ }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  });
  return ready;
}

/* ------------------------------------------------------------------ nav -- */

function drawAccount(me) {
  const b = $('#nav-me');
  if (!b) return;
  b.hidden = false;
  b.textContent = auth.user ? auth.user.email.split('@')[0] : 'Sign in';
  b.onclick = () => {
    if (!auth.user) return signInSheet('Sign in to enter a clip or to vote.');
    const d = sheet(`<h2>Your account</h2><p class="note">Signed in as ${esc(auth.user.email)}</p>
      <div class="sheet-actions"><a class="btn btn--ghost" href="/enter/">My entry</a>
      ${me && me.admin ? '<a class="btn btn--ghost" href="/admin/">Admin</a>' : ''}
      <button type="button" class="btn btn--ghost" data-out>Sign out</button></div>`);
    $('[data-out]', d).addEventListener('click', () => auth.signOut());
  };
  navAdmin();
  const f = $('#foot-account');
  if (f) { f.textContent = auth.user ? 'Sign out' : 'Sign in'; f.onclick = (ev) => { ev.preventDefault(); auth.user ? auth.signOut() : signInSheet('Sign in to enter a clip or to vote.'); }; }
}

/* An Admin link in the top bar on every page, for the operator only (owner's
   call, 2026-12-06). Drawn after the server says yes; the answer is kept for
   the tab. The lock is still clip_is_admin() behind every admin call. */
async function navAdmin() {
  const links = $('.nav-links');
  if (!links || $('[data-nav-admin]', links) || !auth.user) return;
  const KEY = 'topten-admin-probe';
  let known = null;
  try { known = sessionStorage.getItem(KEY); } catch (_) { /* denied */ }
  if (known === 'no') return;
  if (known !== 'yes') {
    const ok = await rpc('clip_am_i_admin', {}, { authed: true }).catch(() => false);
    try { sessionStorage.setItem(KEY, ok === true ? 'yes' : 'no'); } catch (_) { /* denied */ }
    if (ok !== true) return;
  }
  if ($('[data-nav-admin]', links)) return;
  const a = document.createElement('a');
  a.href = '/admin/'; a.textContent = 'Admin'; a.dataset.navAdmin = '';
  links.insertBefore(a, $('#nav-me', links));
}

function devBar() {
  if (!DEV) return;
  const bar = document.createElement('div');
  bar.className = 'dev-bar';
  const cur = localStorage.getItem('topten-dev-user') || '0';
  const users = [[0, 'Signed out'], [16, 'New player'], [1, 'Kestrel (has a clip)'], [14, 'Pending_Pat'], [15, 'TooLong (rejected)'], [30, 'A voter'], [99, 'Admin']];
  bar.innerHTML = `Preview · test data <select aria-label="Test player">${users.map(([n, l]) => `<option value="${n}"${String(n) === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <select aria-label="Scenario"><option value="">scenario…</option><option>populated</option><option>empty</option><option>winner</option><option>next</option></select>`;
  const [u, s] = $$('select', bar);
  u.onchange = () => { if (u.value === '0') localStorage.removeItem('topten-dev-user'); else localStorage.setItem('topten-dev-user', u.value); location.reload(); };
  s.onchange = async () => { if (!s.value) return; await fetch('/__dev/scenario?name=' + s.value); location.reload(); };
  fetch('/__dev/state').then((r) => r.json()).then((j) => { s.options[0].textContent = 'scenario: ' + j.scenario; }).catch(() => {});
  document.body.append(bar);
}

/* The site's own count of who arrived, as the old front page kept it. */
async function recordVisit() {
  if (DEV || !cfg.SUPABASE_URL) return;
  try {
    if (sessionStorage.getItem('topten-visit-recorded')) return;
    let id = localStorage.getItem('topten-visitor-session');
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) { id = crypto.randomUUID(); localStorage.setItem('topten-visitor-session', id); }
    const u = new URL(location.href);
    /* The country, which the admin's Visitors tab is for (owner's call,
       2026-12-06). The site sits behind Cloudflare, and Cloudflare answers
       /cdn-cgi/trace on every proxied domain with the visitor's country as
       loc=XX. Read once per visit, never stored on the device, and only a
       real two-letter code is sent: XX and Tor's T1 would be refused by the
       table's own check and take the whole visit with them. */
    const country = await fetch('/cdn-cgi/trace', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => { const m = /^loc=([A-Z]{2})$/m.exec(t); return m && m[1] !== 'XX' ? m[1] : null; })
      .catch(() => null);
    fetch(cfg.SUPABASE_URL + '/rest/v1/site_visits', {
      method: 'POST', keepalive: true,
      headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        path: location.pathname, referrer: document.referrer.slice(0, 400) || null, language: navigator.language.slice(0, 35), session_id: id, country,
        utm_source: u.searchParams.get('utm_source'), utm_medium: u.searchParams.get('utm_medium'), utm_campaign: u.searchParams.get('utm_campaign'),
        user_agent: navigator.userAgent.slice(0, 240), device: /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
      }),
    }).then(() => sessionStorage.setItem('topten-visit-recorded', '1')).catch(() => {});
  } catch (_) { /* a blocked storage is not a reason to break the page */ }
}

/* ------------------------------------------------------------------ home -- */

const splitTitle = (t) => { const w = String(t).trim().split(/\s+/); return w.length < 2 ? [t] : [w.slice(0, -1).join(' '), w[w.length - 1]]; };
const titleHTML = (t) => splitTitle(t).map((l) => `<span>${esc(l)}</span>`).join(' ');

function drawHero(board, onStory) {
  const e = board.edition;
  const entries = board.entries;
  if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
  const winner = board.final ? entries.find((x) => x.rank === 1 && !x.removed) : null;
  $('#hero-title').innerHTML = titleHTML(e.title);
  $('#hero-closes').innerHTML = closesHTML(e);
  const kicker = $('#hero-kicker'); const brief = $('#hero-brief'); const actions = $('#hero-actions');
  $('.poster-rank')?.remove(); $('.poster-who')?.remove();

  if (winner) {
    /* The cover becomes the winner's poster. */
    kicker.innerHTML = `<span class="tag">Winner</span> Edition ${pad2(e.number)}`;
    brief.hidden = true;
    const who = document.createElement('p');
    who.className = 'poster-who';
    who.innerHTML = `${esc(winner.handle)}<small>${esc(winner.title)} · ${esc(PLATFORM[winner.platform])} · ${winner.votes} ${winner.votes === 1 ? 'vote' : 'votes'}</small>`;
    $('#hero-title').after(who);
    const num = document.createElement('div');
    num.className = 'poster-rank'; num.setAttribute('aria-hidden', 'true'); num.textContent = '01';
    $('#hero').append(num);
    const hasFrame = Number.isInteger(e.decisive_seconds);
    const from = hasFrame ? Math.max(0, e.decisive_seconds - 3) : 0;
    actions.classList.add('actions--poster');
    actions.innerHTML = `<button type="button" class="btn btn--primary" data-play="${esc(winner.code)}" data-start="${from}">Watch the landing</button>
      ${hasFrame && from > 0 ? `<button type="button" class="btn btn--ghost" data-play="${esc(winner.code)}" data-start="0">From the start</button>` : ''}
      <button type="button" class="btn btn--ghost" id="hero-story">Story card</button>`;
    $('#hero-story').addEventListener('click', () => onStory(winner));
    /* Without a chosen poster the permitted thumbnail stands in for it. */
    const art = $('#hero-art');
    const src = e.poster_url || (hasFrame ? null : thumb(winner.youtube_id, true));
    if (src) art.innerHTML = `<img src="${esc(src)}" alt="" width="1280" height="720" data-fallback="${esc(thumbFallback(winner.youtube_id))}">`;
    return;
  }
  actions.classList.remove('actions--poster');
  brief.hidden = false;
  brief.textContent = e.brief;
  kicker.innerHTML = `<span class="tag">Edition ${pad2(e.number)}</span> Weekly GTA VI clip challenge`;
  if (e.state === 'open') {
    actions.innerHTML = `<a class="btn btn--primary" href="/enter/">Enter your clip</a>${entries.length
      ? '<a class="btn btn--ghost" href="/vote/">Vote on clips</a>'
      : '<a class="btn btn--ghost" href="#rules">See challenge rules</a>'}`;
  } else if (e.state === 'scheduled') {
    actions.innerHTML = '<a class="btn btn--primary" href="#rules">See challenge rules</a>';
  } else {
    actions.innerHTML = '<a class="btn btn--primary" href="/archive/">See the archive</a>';
  }
}

function drawBoard(board) {
  const el = $('#board'); if (!el) return;
  const e = board.edition; const n = board.entries.length;
  remember(board.entries);
  if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
  let h = `<div class="section-head"><div><p class="eyebrow">Edition ${pad2(e.number)} · ${esc(e.title)}</p><h2>${board.final ? 'Final ten' : 'The board'}</h2></div>
    <p>${n ? stateLabel(board) : ''}</p></div>`;
  if (!n && e.state === 'open') {
    h += `<div class="empty"><h3>Be the first to enter</h3><p>Nobody has landed one yet. The board shows real clips only, so right now it is empty — and the first approved clip takes place 01.</p>
      <a class="btn btn--primary" href="/enter/">Enter your clip</a></div>`;
  } else if (!n) {
    h += `<div class="empty"><h3>${e.state === 'scheduled' ? 'Not open yet' : 'No clips this time'}</h3><p>${e.state === 'scheduled' ? 'Entries open with the edition.' : 'This edition closed without an approved clip.'}</p></div>`;
  } else {
    h += montageHTML(board.entries);
    const more = n - Math.min(n, 10);
    h += `<p class="note" style="margin-top:16px">${n < 10 ? `${n} ${n === 1 ? 'clip' : 'clips'} so far — the board shows real entries only. ` : ''}${more > 0 ? `${more} more ${more === 1 ? 'clip is' : 'clips are'} outside the ten and just as open to votes. ` : ''}${e.state === 'open' ? '<a href="/vote/">Vote on every clip</a>' : `<a href="/edition/${esc(e.slug)}/">See the full result</a>`}</p>`;
  }
  el.innerHTML = h;
}

function archiveCard(a) {
  const e = a.edition; const w = a.winner;
  const img = e.poster_url || (w && !Number.isInteger(e.decisive_seconds) ? thumb(w.youtube_id, true) : coverSrc(e.cover, 'wide-1536.webp'));
  return `<li><a class="archive-card" href="/edition/${esc(e.slug)}/">
    <img src="${esc(img)}" alt="" loading="lazy" width="1536" height="864"${w ? ` data-fallback="${esc(coverSrc(e.cover, 'wide-1536.webp'))}"` : ''}>
    <span class="num" aria-hidden="true">01</span>
    <span class="txt"><span class="eyebrow">Edition ${pad2(e.number)} · closed ${esc(fmt({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Zurich' }).format(new Date(e.closes_at)))}</span>
    <h3>${esc(e.title)}</h3><p>${w ? `Won by ${esc(w.handle)} · ${w.votes} ${w.votes === 1 ? 'vote' : 'votes'} · ${a.entries} ${a.entries === 1 ? 'clip' : 'clips'}` : 'Closed without a winner'}</p></span></a></li>`;
}

async function home() {
  if (/[?&]supported=1/.test(location.search)) {
    /* Back from the support page. Say thank you once and tidy the address. */
    history.replaceState(null, '', location.pathname);
    toast('Thank you for supporting TOPTEN.ONE.');
  }
  const inner = $('#hero-inner');
  if (inner && !reduceMotion && matchMedia('(min-width: 761px)').matches) {
    /* The words rise at most 16px ahead of the picture, then hold. */
    let tick = false;
    addEventListener('scroll', () => {
      if (tick) return; tick = true;
      requestAnimationFrame(() => { inner.style.transform = `translateY(${-Math.min(16, scrollY * 0.08)}px)`; tick = false; });
    }, { passive: true });
  }
  let state = null;
  const load = async () => {
    const [board, archive] = await Promise.all([rpc('clip_board', {}), rpc('clip_archive', {})]);
    if (!board) return;
    state = board;
    drawHero(board, (winner) => storySheet({ edition: board.edition, entry: winner, final: true, calculated_at: board.calculated_at, total: board.entries.length }));
    drawBoard(board);
    const rules = $('#rules-list');
    if (rules && board.edition.rules.length) rules.innerHTML = board.edition.rules.map((r) => `<li>${esc(r)}</li>`).join('');
    const past = (archive || []).filter((a) => a.edition.slug !== board.edition.slug);
    const sec = $('#past');
    if (sec) { sec.hidden = !past.length; if (past.length) $('#past-list').innerHTML = past.slice(0, 3).map(archiveCard).join(''); }
  };
  await load().catch(() => { $('#board').innerHTML = '<p class="skeleton">The board could not be loaded. Reload to try again.</p>'; });
  setInterval(() => { if (!document.hidden && state && state.edition.state === 'open') load().catch(() => {}); }, 30000);
}

/* ------------------------------------------------------------------ vote -- */

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

async function vote() {
  const root = $('#view');
  const slug = new URLSearchParams(location.search).get('e');
  let board; let me = null;
  const pull = async () => {
    board = await rpc('clip_board', slug ? { p_slug: slug } : {});
    if (board && auth.user) me = await rpc('clip_my', { p_slug: board.edition.slug }).catch(() => null);
    if (board) remember(board.entries);
  };
  await pull();
  drawAccount(me);
  if (!board) { root.innerHTML = '<div class="page-head"><h1>Vote on clips</h1><p>There is no edition to vote on yet.</p></div>'; return; }
  const e = board.edition;
  if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
  const open = e.state === 'open';
  /* Rotation: every visitor gets their own order, fixed for the visit, so a
     clip outside the ten is not always at the bottom of everybody's page. */
  let seed = sessionStorage.getItem('topten-rotation');
  if (!seed) { seed = String(Math.random()).slice(2); sessionStorage.setItem('topten-rotation', seed); }
  const order = board.entries.filter((x) => !x.removed).map((x) => x.code).sort((a, b) => hash(a + seed) - hash(b + seed));

  const cardHTML = (x) => {
    const mine = me && me.entry && me.entry.code === x.code;
    const voted = !!(me && me.votes.includes(x.code));
    return `<li class="card" data-card="${esc(x.code)}">
      ${frameHTML(x, { num: false })}
      <div class="card-body"><h2 class="card-title" style="font:700 1.05rem/1.25 var(--body);text-transform:none"><a href="${clipHref(x.code)}">${esc(x.title)}</a></h2>
        <p class="card-by"><span>${esc(x.handle)}</span><span class="platform">${x.platform === 'ps5' ? 'PS5' : 'Xbox'}</span></p>
        <div class="card-foot"><span class="count"><span class="place">#${x.rank}</span><span data-votes>${x.votes}</span><small>${x.votes === 1 ? 'vote' : 'votes'}</small></span>
        ${mine ? '<span class="badge badge--approved">Your clip</span>'
          : open ? `<button type="button" class="btn btn--primary btn--small vote" data-vote="${esc(x.code)}" aria-pressed="${voted}">${voted ? 'Voted' : 'Vote'}</button>` : ''}</div></div></li>`;
  };
  const draw = () => {
    const n = order.length;
    root.innerHTML = `<div class="page-head"><p class="eyebrow">Edition ${pad2(e.number)} · ${esc(e.title)}</p><h1>Vote on clips</h1>
      <p>${esc(e.brief)}</p><p class="closes" style="margin-top:10px">${closesHTML(e)}</p></div>
      ${!open ? `<p class="banner">${e.state === 'scheduled' ? 'Voting opens with the edition.' : `Voting has ended. <a href="/edition/${esc(e.slug)}/">See the final result</a>.`}</p>` : ''}
      ${n ? `<p class="note" style="margin:0 0 18px">${n} ${n === 1 ? 'clip' : 'clips'}, shown in rotation — every clip gets the same frame and the same vote button, whether or not it is in the ten. One vote per clip; press again to take it back. ${auth.user ? '' : 'You can watch without an account; voting needs one.'}</p>
        <ul class="grid">${order.map((c) => cardHTML(boardIndex.get(c))).join('')}</ul>`
      : `<div class="empty"><h3>Be the first to enter</h3><p>There is nothing to vote on yet. The first approved clip appears here.</p><a class="btn btn--primary" href="/enter/">Enter your clip</a></div>`}`;
  };
  draw();

  const cast = async (btn) => {
    const code = btn.dataset.vote;
    const x = boardIndex.get(code);
    if (!auth.user) { sessionStorage.setItem('topten-pending-vote', code); return signInSheet('Sign in to vote. Your vote is counted once per clip.'); }
    /* Busy, not disabled: a disabled button drops the keyboard's focus, and
       a second press while the first is in flight is simply ignored. */
    if (btn.getAttribute('aria-busy') === 'true') return;
    const want = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-busy', 'true');
    try {
      const r = await rpc('clip_vote', { p_code: code, p_on: want }, { authed: true });
      /* Only now, with the server's answer in hand, does anything change. */
      await pull();
      const fresh = boardIndex.get(code) || x;
      for (const card of $$('[data-card]')) {
        const y = boardIndex.get(card.dataset.card); if (!y) continue;
        $('.place', card).textContent = '#' + y.rank;
        $('[data-votes]', card).textContent = y.votes;
        $('.count small', card).textContent = y.votes === 1 ? 'vote' : 'votes';
      }
      btn.setAttribute('aria-pressed', String(r.voted));
      btn.textContent = r.voted ? 'Voted' : 'Vote';
      if (!reduceMotion) { btn.classList.remove('is-confirming'); void btn.offsetWidth; btn.classList.add('is-confirming'); }
      announce(r.voted
        ? `Vote counted for ${x.title} by ${x.handle}. It has ${fresh.votes} ${fresh.votes === 1 ? 'vote' : 'votes'} and is in place ${fresh.rank}.`
        : `Vote removed from ${x.title}. It has ${fresh.votes} ${fresh.votes === 1 ? 'vote' : 'votes'} and is in place ${fresh.rank}.`);
    } catch (err) {
      toast(say(err)); announce(say(err));
    } finally { btn.removeAttribute('aria-busy'); }
  };
  root.addEventListener('click', (ev) => { const b = ev.target.closest('[data-vote]'); if (b) cast(b); });

  /* A vote started before signing in is finished after it. */
  const pending = sessionStorage.getItem('topten-pending-vote');
  if (pending && auth.user) {
    sessionStorage.removeItem('topten-pending-vote');
    const b = $(`[data-vote="${CSS.escape(pending)}"]`);
    if (b && b.getAttribute('aria-pressed') !== 'true') cast(b);
  }
  setInterval(async () => {
    if (document.hidden || !open || $('dialog[open]')) return;
    await pull().catch(() => {});
    for (const card of $$('[data-card]')) {
      const y = boardIndex.get(card.dataset.card); if (!y) continue;
      $('.place', card).textContent = '#' + y.rank; $('[data-votes]', card).textContent = y.votes;
    }
  }, 30000);
}

/* ----------------------------------------------------------------- enter -- */

export function youtubeId(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch (_) { return null; }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/); if (m) id = m[2]; }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/* Is the video there, public, and allowed to be embedded? YouTube's oEmbed
   answers 200 only when all three hold. A network failure is "unknown", not
   "no": the moderator checks every clip anyway. */
async function checkVideo(id) {
  if (DEV && /^TEST/.test(id)) return { ok: true, title: 'Test clip (preview data)' };
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
    if (r.ok) { const j = await r.json(); return { ok: true, title: j.title }; }
    if (r.status === 401 || r.status === 403) return { ok: false, why: 'private' };
    if (r.status === 404 || r.status === 400) return { ok: false, why: 'missing' };
    return { ok: null };
  } catch (_) { return { ok: null }; }
}
const VIDEO_HELP = {
  private: 'YouTube says this video is private or cannot be embedded. In YouTube Studio open the video, set Visibility to Public or Unlisted, tick “Allow embedding” under Show more, save, then paste the link again.',
  missing: 'YouTube cannot find this video. It may have been deleted, or the link may be cut short. Open the video on YouTube, use Share → Copy link, and paste that.',
};

async function enter() {
  const root = $('#view');
  const board = await rpc('clip_board', {});
  if (!board) { root.innerHTML = '<div class="page-head"><h1>Enter your clip</h1><p>There is no edition open right now.</p></div>'; drawAccount(null); return; }
  const e = board.edition;
  if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
  let me = auth.user ? await rpc('clip_my', { p_slug: e.slug }).catch(() => null) : null;
  drawAccount(me);
  const head = `<div class="page-head"><p class="eyebrow">Edition ${pad2(e.number)} · ${esc(e.title)}</p><h1>Enter your clip</h1>
    <p>${esc(e.brief)}</p><p class="closes" style="margin-top:10px">${closesHTML(e)}</p></div>`;
  const rules = `<aside class="aside"><div class="panel"><h2 style="font-size:1.8rem;margin-bottom:10px">Before you send it</h2>
    <ol class="rules" style="grid-template-columns:1fr">${e.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol></div>
    <p class="note">What we keep: the Google address you sign in with (never shown), your player name, platform, title and video link, and which clips you voted for. Write to <a href="mailto:${esc(cfg.CONTACT_EMAIL || 'hello@topten.one')}">${esc(cfg.CONTACT_EMAIL || 'hello@topten.one')}</a> to have any of it removed.</p></aside>`;

  if (e.state !== 'open') {
    root.innerHTML = `${head}<p class="banner">${e.state === 'scheduled' ? 'Entries open with the edition.' : `Entries have closed. <a href="/edition/${esc(e.slug)}/">See the result</a>.`}</p>`;
    return;
  }
  if (!auth.user) {
    root.innerHTML = `${head}<div class="two"><div class="panel status"><h2>One account, one clip</h2>
      <p>Sign in with Google to send your clip. It keeps the competition to one entry and one vote per person; your email address is never shown.</p>
      <div><button type="button" class="btn btn--primary" id="signin">Sign in with Google</button></div></div>${rules}</div>`;
    $('#signin').addEventListener('click', () => auth.signIn());
    return;
  }

  const statusPanel = (x) => {
    const url = clipUrl(x.code);
    const text = { pending: 'A moderator checks the length, the theme and your declaration. You do not need to do anything; this page updates when it is approved.',
      approved: 'Your clip is on the board and open to votes. Share it — every vote counts once.' }[x.status];
    return `<div class="panel status"><p><span class="badge badge--${x.status}">${x.status === 'pending' ? 'Waiting for review' : 'Approved'}</span></p>
      <h2>${esc(x.title)}</h2>
      <div class="link-preview"><img src="${esc(thumb(x.youtube_id))}" alt="" width="320" height="180"><p>${esc(x.handle)} · ${esc(PLATFORM[x.platform])}${x.spoiler ? ' · marked as a spoiler' : ''}</p></div>
      <p>${text}</p>
      <div class="share">${x.status === 'approved' ? `<a class="btn btn--primary" href="${clipHref(x.code)}">Share my clip</a>` : `<button type="button" class="btn btn--ghost" data-copy="${esc(url)}">Copy my clip link</button>`}
        <button type="button" class="btn btn--ghost" id="withdraw">Withdraw it</button></div>
      <p class="note">Withdrawing removes the clip from this edition. You can then send a different one while the edition is open.</p></div>`;
  };

  const formPanel = (prev) => `<form class="panel form" id="entry" novalidate>
      ${prev && prev.status === 'rejected' ? `<p class="banner"><strong>Your last clip was not accepted.</strong> ${esc(prev.reason || '')} You can send another one below.</p>` : ''}
      ${prev && prev.status === 'withdrawn' ? `<p class="banner"><strong>Your clip was withdrawn.</strong> ${prev.reason ? esc(prev.reason) + ' ' : ''}You can send another one below.</p>` : ''}
      <div class="field"><label for="f-handle">Player name</label>
        <input id="f-handle" name="handle" type="text" maxlength="24" autocomplete="nickname" autocapitalize="off" spellcheck="false" enterkeyhint="next" required value="${esc(prev ? prev.handle : '')}" aria-describedby="h-handle e-handle">
        <span class="hint" id="h-handle">Shown next to your clip. 2–24 characters.</span><span class="error" id="e-handle" role="alert"></span></div>
      <fieldset class="field"><legend>Platform</legend><div class="choice">
        <label><input type="radio" name="platform" value="ps5"${prev && prev.platform === 'ps5' ? ' checked' : ''} required> PS5</label>
        <label><input type="radio" name="platform" value="xbox"${prev && prev.platform === 'xbox' ? ' checked' : ''}> Xbox Series X|S</label></div>
        <span class="error" id="e-platform" role="alert"></span></fieldset>
      <div class="field"><label for="f-title">Clip title</label>
        <input id="f-title" name="title" type="text" maxlength="80" enterkeyhint="next" required aria-describedby="e-title">
        <span class="error" id="e-title" role="alert"></span></div>
      <div class="field"><label for="f-link">YouTube link</label>
        <input id="f-link" name="link" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://youtube.com/shorts/…" enterkeyhint="done" required aria-describedby="h-link e-link">
        <span class="hint" id="h-link">Your own upload, 30 seconds or less. Shorts work. Public or unlisted, embedding allowed.</span>
        <span class="error" id="e-link" role="alert"></span><div id="link-preview"></div></div>
      <label class="check"><input type="checkbox" name="spoiler"><span><strong>Mark as a spoiler</strong><br><span class="hint">Hides the picture until a viewer chooses to see it. Use it if the clip shows a story moment.</span></span></label>
      <div class="field"><label class="check"><input type="checkbox" name="rights" required aria-describedby="e-rights"><span><strong>This is my own gameplay and I may publish it.</strong><br><span class="hint">You agree that TOPTEN.ONE may show the clip, your player name and its thumbnail on this site and on share cards.</span></span></label>
        <span class="error" id="e-rights" role="alert"></span></div>
      <p class="error" id="e-form" role="alert"></p>
      <div><button type="submit" class="btn btn--primary">Send my clip</button></div>
    </form>`;

  const draw = () => {
    const x = me && me.entry;
    const liveEntry = x && (x.status === 'pending' || x.status === 'approved');
    root.innerHTML = `${head}<div class="two"><div>${liveEntry ? statusPanel(x) : formPanel(x)}</div>${rules}</div>`;
    if (liveEntry) {
      $('[data-copy]')?.addEventListener('click', (ev) => copy(ev.currentTarget.dataset.copy));
      $('#withdraw').addEventListener('click', async () => {
        if (!confirm('Withdraw this clip from the edition? Its votes stop counting.')) return;
        try { await rpc('clip_withdraw', { p_code: x.code }, { authed: true }); me = await rpc('clip_my', { p_slug: e.slug }); draw(); announce('Your clip was withdrawn.'); }
        catch (err) { toast(say(err)); }
      });
      return;
    }
    wire();
  };

  function wire() {
    const form = $('#entry');
    const f = form.elements;
    const err = (id, msg) => { const el = $('#e-' + id); el.textContent = msg || ''; const input = id === 'platform' ? null : (f[id === 'link' ? 'link' : id]); if (input && input.setAttribute) input.setAttribute('aria-invalid', msg ? 'true' : 'false'); return !msg; };
    let video = { id: null, ok: null };
    let seq = 0;
    const checkLink = async () => {
      const id = youtubeId(f.link.value);
      const box = $('#link-preview');
      if (!f.link.value.trim()) { box.innerHTML = ''; video = { id: null, ok: null }; return err('link', ''); }
      if (!id) { box.innerHTML = ''; video = { id: null, ok: false }; return err('link', 'That is not a YouTube video link. Paste the link from Share → Copy link (youtube.com/watch, youtu.be or youtube.com/shorts).'); }
      const mine = ++seq;
      box.innerHTML = '<p class="hint">Checking the video…</p>';
      const r = await checkVideo(id);
      if (mine !== seq) return true;
      video = { id, ok: r.ok };
      if (r.ok === false) { box.innerHTML = ''; return err('link', VIDEO_HELP[r.why]); }
      err('link', '');
      box.innerHTML = `<div class="link-preview"><img src="${esc(thumb(id))}" alt="" width="320" height="180"><p class="${r.ok ? 'okline' : 'hint'}">${r.ok ? 'Found: ' + esc(r.title || 'your video') : 'We could not reach YouTube to check this link. You can still send it; a moderator will look.'}</p></div>`;
      return true;
    };
    f.link.addEventListener('change', checkLink);
    f.link.addEventListener('paste', () => setTimeout(checkLink, 0));
    /* With the phone keyboard up, keep the field being typed in above it. */
    form.addEventListener('focusin', (ev) => {
      if (matchMedia('(max-width: 760px)').matches && ev.target.matches('input[type="text"], input[type="url"]')) {
        setTimeout(() => ev.target.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }), 250);
      }
    });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      $('#e-form').textContent = '';
      const handle = f.handle.value.trim().replace(/\s+/g, ' ');
      const title = f.title.value.trim();
      let ok = true;
      ok = err('handle', /^[A-Za-z0-9][A-Za-z0-9_. -]{1,23}$/.test(handle) ? '' : ERRORS.bad_handle) && ok;
      ok = err('platform', f.platform.value ? '' : ERRORS.bad_platform) && ok;
      ok = err('title', title.length >= 3 && title.length <= 80 ? '' : ERRORS.bad_title) && ok;
      ok = err('rights', f.rights.checked ? '' : ERRORS.rights_required) && ok;
      if (!f.link.value.trim()) ok = err('link', 'Paste the YouTube link to your clip.') && ok;
      else if (video.id !== youtubeId(f.link.value) || video.ok === null) ok = (await checkLink()) && ok;
      else if (video.ok === false) ok = false;
      if (!ok) {
        const first = $('[aria-invalid="true"]', form) || $('.error:not(:empty)', form);
        if (first) { first.focus?.(); first.scrollIntoView({ block: 'center' }); }
        return;
      }
      const btn = $('button[type="submit"]', form);
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        await rpc('clip_submit', { p_slug: e.slug, p_handle: handle, p_platform: f.platform.value, p_title: title,
          p_spoiler: f.spoiler.checked, p_youtube_id: video.id, p_rights: true }, { authed: true });
        me = await rpc('clip_my', { p_slug: e.slug });
        draw();
        announce('Your clip was sent and is waiting for review.');
        $('.status h2')?.scrollIntoView({ block: 'center' });
      } catch (er) {
        const field = { bad_handle: 'handle', handle_taken: 'handle', bad_title: 'title', bad_link: 'link', clip_taken: 'link', bad_platform: 'platform', rights_required: 'rights' }[er.message];
        if (field) { err(field, say(er)); f[field === 'link' ? 'link' : field]?.focus?.(); } else $('#e-form').textContent = say(er);
        btn.disabled = false; btn.textContent = 'Send my clip';
      }
    });
  }
  draw();
}

/* ------------------------------------------------------------------ clip -- */

function pathPart(prefix) {
  const m = location.pathname.match(new RegExp('^/' + prefix + '/([^/]+)/?$'));
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return null; }
}

async function clip() {
  const root = $('#view');
  const code = pathPart('clip') || new URLSearchParams(location.search).get('c');
  const data = code ? await rpc('clip_get', { p_code: code }).catch(() => null) : null;
  if (!data) {
    drawAccount(null);
    root.innerHTML = `<div class="page-head"><h1>Clip not found</h1><p>This link does not match a clip. It may have been mistyped.</p>
      <div class="actions"><a class="btn btn--primary" href="/vote/">Vote on clips</a><a class="btn btn--ghost" href="/">Front page</a></div></div>`;
    return;
  }
  const e = data.edition;
  if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
  let me = auth.user ? await rpc('clip_my', { p_slug: e.slug }).catch(() => null) : null;
  drawAccount(me);
  if (!data.entry || data.entry.removed) {
    const mine = me && me.entry && me.entry.code === code;
    root.innerHTML = `<div class="page-head"><p class="eyebrow">Edition ${pad2(e.number)} · ${esc(e.title)}</p>
      <h1>${data.status === 'pending' ? 'Waiting for review' : 'Clip unavailable'}</h1>
      <p>${data.status === 'pending' ? (mine ? 'Your clip is with a moderator. This link starts working for everyone the moment it is approved.' : 'This clip has not been approved yet. Try this link again later.')
        : 'This clip was withdrawn or removed, so there is nothing to play here.'}</p>
      <div class="actions"><a class="btn btn--primary" href="${e.state === 'open' ? '/vote/' : `/edition/${esc(e.slug)}/`}">${e.state === 'open' ? 'Vote on clips' : 'See the edition'}</a></div></div>`;
    return;
  }
  let x = data.entry;
  let meta = data;
  remember([x]);
  document.title = `${x.title} by ${x.handle} · ${e.title} | TOPTEN.ONE`;
  const mine = me && me.entry && me.entry.code === x.code;
  const open = e.state === 'open';
  const url = clipUrl(x.code);
  const text = `${x.title} by ${x.handle} — ${e.title} on TOPTEN.ONE`;
  const rankLine = () => `<p>${meta.final ? '<span class="provisional provisional--final">Final place</span>' : '<span class="provisional">Provisional place</span>'}</p>
    <p class="bigrank" aria-label="Place ${x.rank} of ${meta.total}">${pad2(x.rank)}</p>
    <p class="note">of ${meta.total} ${meta.total === 1 ? 'clip' : 'clips'} · ${x.votes} ${x.votes === 1 ? 'vote' : 'votes'}<br>${meta.final ? 'Final result saved' : 'Calculated'} ${esc(stamp(meta.calculated_at))}</p>`;
  const voted = () => !!(me && me.votes.includes(x.code));
  const voteBtn = () => (mine ? '<span class="badge badge--approved">Your clip</span>'
    : open ? `<button type="button" class="btn btn--primary vote" id="vote" aria-pressed="${voted()}">${voted() ? 'Voted' : 'Vote for this clip'}</button>`
      : '<span class="note">Voting has ended.</span>');

  root.innerHTML = `<div class="page-head" style="padding-bottom:0"><p class="eyebrow"><a href="${open ? '/' : `/edition/${esc(e.slug)}/`}" style="text-decoration:none">Edition ${pad2(e.number)} · ${esc(e.title)}</a></p></div>
    <div class="two" style="margin-top:14px"><div>
      <div class="stage"><button type="button" class="frame" data-play="${esc(x.code)}" data-inline aria-label="${esc(frameLabel(x))}">${pictureHTML(x, true)}</button></div>
      <div class="clip-head"><h1>${esc(x.title)}</h1>
        <p class="clip-meta"><strong>${esc(x.handle)}</strong><span class="platform">${esc(PLATFORM[x.platform])}</span>${x.spoiler ? '<span class="badge">Spoiler</span>' : ''}</p></div>
    </div>
    <aside class="aside">
      <div class="panel" id="rank" style="display:grid;gap:10px">${rankLine()}<div id="vote-slot">${voteBtn()}</div></div>
      <div class="panel" style="display:grid;gap:12px"><h2 style="font-size:1.6rem">${mine ? 'Share my clip' : 'Share this clip'}</h2>
        <div class="share">${navigator.share ? `<button type="button" class="btn btn--primary btn--small" id="native">${mine ? 'Share my clip' : 'Share'}</button>` : ''}
          ${shareLinks(url, text).map(([n, h]) => `<a class="btn btn--ghost btn--small" href="${esc(h)}"${h.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"'}>${n}</a>`).join('')}
          <button type="button" class="btn btn--ghost btn--small" id="tiktok">TikTok</button>
          <button type="button" class="btn btn--ghost btn--small" id="copy">Copy link</button></div>
        <div><button type="button" class="btn btn--ghost btn--small" id="story">Make a Story card (1080 × 1920)</button></div></div>
      <p class="note"><button type="button" class="linkish" id="report">Report this clip</button>${cfg.SUPPORT_LINK ? ` · <a href="${esc(cfg.SUPPORT_LINK)}" rel="noopener">Support TOPTEN.ONE</a>` : ''}</p>
    </aside></div>`;

  $('#copy').addEventListener('click', () => copy(url));
  $('#tiktok').addEventListener('click', () => tiktok(url));
  $('#native')?.addEventListener('click', () => navigator.share({ title: text, text, url }).catch(() => {}));
  $('#story').addEventListener('click', () => storySheet({ edition: e, entry: x, final: !!meta.final, calculated_at: meta.calculated_at, total: meta.total }));
  $('#report').addEventListener('click', () => {
    if (!auth.user) return signInSheet('Sign in to report a clip, so a report can be followed up.');
    const d = sheet(`<h2>Report this clip</h2><div class="field"><label for="why">What is wrong with it?</label><textarea id="why" maxlength="500"></textarea><span class="error" role="alert"></span></div>
      <div class="sheet-actions"><button type="button" class="btn btn--primary" data-send>Send the report</button><button type="button" class="btn btn--ghost" data-close>Cancel</button></div>`);
    $('[data-send]', d).addEventListener('click', async () => {
      try { await rpc('clip_report', { p_code: x.code, p_reason: $('#why', d).value }, { authed: true }); d.close(); toast('Thank you. A moderator will look at it.'); }
      catch (er) { $('.error', d).textContent = say(er); }
    });
  });
  const wireVote = () => {
    const b = $('#vote'); if (!b) return;
    b.addEventListener('click', async () => {
      if (!auth.user) return signInSheet('Sign in to vote. Your vote is counted once per clip.');
      if (b.getAttribute('aria-busy') === 'true') return;
      b.setAttribute('aria-busy', 'true');
      try {
        const r = await rpc('clip_vote', { p_code: x.code, p_on: b.getAttribute('aria-pressed') !== 'true' }, { authed: true });
        const fresh = await rpc('clip_get', { p_code: x.code });
        me = await rpc('clip_my', { p_slug: e.slug });
        if (fresh && fresh.entry) { x = fresh.entry; meta = fresh; remember([x]); }
        $('#rank').innerHTML = `${rankLine()}<div id="vote-slot">${voteBtn()}</div>`;
        wireVote();
        const nb = $('#vote'); if (nb && !reduceMotion) nb.classList.add('is-confirming');
        nb?.focus();
        announce(r.voted ? `Vote counted. This clip has ${x.votes} ${x.votes === 1 ? 'vote' : 'votes'} and is in place ${x.rank}.`
          : `Vote removed. This clip has ${x.votes} ${x.votes === 1 ? 'vote' : 'votes'} and is in place ${x.rank}.`);
      } catch (er) { toast(say(er)); announce(say(er)); b.removeAttribute('aria-busy'); }
    });
  };
  wireVote();
}

/* --------------------------------------------------------------- archive -- */

async function archive() {
  const root = $('#view');
  drawAccount(null);
  const slug = pathPart('edition') || new URLSearchParams(location.search).get('e');
  if (slug) {
    const board = await rpc('clip_board', { p_slug: slug }).catch(() => null);
    if (!board) { root.innerHTML = '<div class="page-head"><h1>Edition not found</h1><p><a href="/archive/">See every finished edition</a></p></div>'; return; }
    const e = board.edition; remember(board.entries);
    if (e.accent) document.documentElement.style.setProperty('--accent', e.accent);
    document.title = `${e.title} — Edition ${pad2(e.number)} | TOPTEN.ONE`;
    const winner = board.final ? board.entries.find((x) => x.rank === 1 && !x.removed) : null;
    const from = winner && Number.isInteger(e.decisive_seconds) ? Math.max(0, e.decisive_seconds - 3) : 0;
    const n = board.entries.length;
    root.innerHTML = `<div class="page-head"><p class="eyebrow">Edition ${pad2(e.number)}</p><h1>${esc(e.title)}</h1><p>${esc(e.brief)}</p>
      <p class="closes" style="margin-top:10px">${closesHTML(e)}</p>
      ${winner ? `<div class="actions"><button type="button" class="btn btn--primary" data-play="${esc(winner.code)}" data-start="${from}">Watch the landing</button>
        ${from ? `<button type="button" class="btn btn--ghost" data-play="${esc(winner.code)}" data-start="0">From the start</button>` : ''}
        <button type="button" class="btn btn--ghost" id="story">Winner's Story card</button></div>` : ''}
      ${!board.final && e.state === 'open' ? '<div class="actions"><a class="btn btn--primary" href="/vote/">Vote on clips</a><a class="btn btn--ghost" href="/enter/">Enter your clip</a></div>' : ''}</div>
      <div class="section-head"><h2>${board.final ? 'Final result' : 'The board'}</h2><p>${n ? stateLabel(board) : ''}</p></div>
      ${n ? montageHTML(board.entries, { limit: 1000 }) + `<p class="note" style="margin-top:16px">${n} ${n === 1 ? 'clip' : 'clips'} took part${board.final ? `. Result saved ${esc(stamp(board.calculated_at))}.` : '.'}</p>`
        : '<div class="empty"><h3>No clips</h3><p>This edition has no approved clip.</p></div>'}`;
    $('#story')?.addEventListener('click', () => storySheet({ edition: e, entry: winner, final: true, calculated_at: board.calculated_at, total: n }));
    return;
  }
  const [list, current] = await Promise.all([rpc('clip_archive', {}), rpc('clip_board', {})]);
  root.innerHTML = `<div class="page-head"><h1>Archive</h1><p>Every finished edition and the clip that won it. A result is saved when the edition closes and does not change afterwards.</p></div>
    ${list && list.length ? `<ul class="archive">${list.map(archiveCard).join('')}</ul>`
      : `<div class="empty"><h3>No winner yet</h3><p>${current && current.edition.state === 'open' ? `The first edition, ${esc(current.edition.title)}, is still open. Its winner appears here when it closes — ${esc(zurich(current.edition.closes_at))} Zurich time.` : 'The first finished edition will appear here.'}</p>
        <a class="btn btn--primary" href="/">See the current challenge</a></div>`}`;
}

/* ----------------------------------------------------------------- admin -- */

async function admin() {
  const root = $('#view');
  drawAccount({ admin: true });
  if (!auth.user) {
    root.innerHTML = `<div class="page-head"><h1>Admin</h1><p>Sign in with the administrator's Google account.</p><div class="actions"><button type="button" class="btn btn--primary" id="signin">Sign in with Google</button></div></div>`;
    $('#signin').addEventListener('click', () => auth.signIn());
    return;
  }
  let data; let tab = sessionStorage.getItem('topten-admin-tab') || 'queue';
  const pull = async () => { data = await rpc('clip_admin_overview', {}, { authed: true }); };
  try { await pull(); } catch (er) {
    root.innerHTML = `<div class="page-head"><h1>Admin</h1><p>${esc(say(er))}</p><p class="note">Signed in as ${esc(auth.user.email)}.</p></div>`;
    return;
  }
  const act = async (fn, args, done) => { try { await rpc(fn, args, { authed: true }); await pull(); draw(); toast(done); } catch (er) { toast(say(er)); } };

  const entryItem = (x) => {
    remember([{ ...x, rank: 0 }]);
    return `<li data-code="${esc(x.code)}"><button type="button" class="row-thumb" data-play="${esc(x.code)}" aria-label="Play ${esc(x.title)}"><img src="${esc(thumb(x.youtube_id))}" alt="" width="320" height="180" loading="lazy"></button>
      <div><p class="t">${esc(x.title)} <span class="badge badge--${x.status}">${x.status}</span>${x.is_test ? ' <span class="badge">test</span>' : ''}</p>
        <p class="m">${esc(x.handle)} · ${esc(PLATFORM[x.platform])}${x.spoiler ? ' · spoiler' : ''} · ${esc(x.edition_title)} · ${x.votes} votes · sent ${esc(stamp(x.created_at))}</p>
        <p class="m">${esc(x.email || '')} · <a href="https://www.youtube.com/watch?v=${esc(x.youtube_id)}" target="_blank" rel="noopener">YouTube</a> · <a href="${clipHref(x.code)}">clip page</a> · <span data-avail="${esc(x.youtube_id)}"></span></p>
        ${x.reason ? `<p class="m">Reason given: ${esc(x.reason)}</p>` : ''}
        <div class="field adm-reason"><label class="sr" for="r-${esc(x.code)}">Reason</label><input type="text" id="r-${esc(x.code)}" maxlength="280" placeholder="Reason (required to reject or retire; the player sees it)"></div></div>
      <div class="acts">${x.status !== 'approved' ? '<button type="button" class="btn btn--primary btn--small" data-mod="approved">Approve</button>' : ''}
        ${x.status === 'pending' ? '<button type="button" class="btn btn--ghost btn--small" data-mod="rejected">Reject</button>' : ''}
        ${x.status === 'approved' ? '<button type="button" class="btn btn--ghost btn--small" data-mod="withdrawn">Retire</button>' : ''}</div></li>`;
  };
  /* A new edition opens when the last one on the calendar closes. */
  const nextOpen = () => {
    const ends = data.editions.filter((e) => e.published).map((e) => new Date(e.closes_at).getTime()).filter((t) => t > Date.now());
    return new Date(ends.length ? Math.max(...ends) : Date.now());
  };
  const toLocalInput = (d) => { const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return t.toISOString().slice(0, 16); };

  const panels = {
    queue: () => {
      const q = data.entries.filter((x) => x.status === 'pending');
      return q.length ? `<p class="note" style="margin-bottom:12px">Check: 30 seconds or less · fits the theme · the player's own gameplay · jump, landing and three more seconds without a cut.</p><ul class="queue">${q.map(entryItem).join('')}</ul>`
        : '<p class="skeleton">Nothing is waiting for review.</p>';
    },
    clips: () => (data.entries.length ? `<ul class="queue">${data.entries.map(entryItem).join('')}</ul>` : '<p class="skeleton">No clips yet.</p>'),
    editions: () => `<div class="scroll-x"><table class="t"><thead><tr><th>#</th><th>Edition</th><th>State</th><th>Opens</th><th>Closes (Zurich)</th><th>Pending</th><th>Approved</th><th>Votes</th><th></th></tr></thead><tbody>
      ${data.editions.map((e) => `<tr><td>${e.number}</td><td><a href="/edition/${esc(e.slug)}/">${esc(e.title)}</a>${e.is_test ? ' <span class="badge">test</span>' : ''}</td><td>${esc(e.state)}</td><td>${esc(zurich(e.opens_at))}</td><td>${esc(zurich(e.closes_at))}</td><td>${e.pending}</td><td>${e.approved}</td><td>${e.votes}</td>
        <td>${e.state === 'final' ? `<button type="button" class="linkish" data-poster="${esc(e.slug)}">Decisive frame</button>` : `<button type="button" class="linkish" data-edit="${esc(e.slug)}">Edit</button>`}</td></tr>`).join('')}</tbody></table></div>
      <form class="panel form" id="ed" style="margin-top:24px"><h2 style="font-size:1.8rem">Schedule an edition</h2>
        <div class="field"><label for="ed-title">Title</label><input id="ed-title" name="title" type="text" maxlength="60" required></div>
        <div class="field"><label for="ed-slug">Address</label><input id="ed-slug" name="slug" type="text" maxlength="60" required pattern="[a-z0-9][a-z0-9-]{2,59}"><span class="hint">topten.one/edition/<em>address</em>/ — permanent once published.</span></div>
        <div class="field"><label for="ed-brief">The requirement, in one sentence</label><textarea id="ed-brief" name="brief" maxlength="240" required></textarea></div>
        <div class="field"><label for="ed-rules">Rules, one per line</label><textarea id="ed-rules" name="rules" rows="6"></textarea></div>
        <div class="field"><label for="ed-opens">Opens (your local time)</label><input id="ed-opens" name="opens" type="datetime-local" required value="${toLocalInput(nextOpen())}">
          <span class="hint">Filled in with the moment the last scheduled edition closes, so editions follow each other. It closes on the first Sunday at 20:00 Zurich after it opens; two published editions cannot overlap.</span></div>
        <div class="field"><label for="ed-accent">Accent colour from the cover</label><input id="ed-accent" name="accent" type="text" maxlength="7" placeholder="#3FD6C6"></div>
        <label class="check"><input type="checkbox" name="published"><span><strong>Published</strong><br><span class="hint">Unpublished editions are drafts only you can see.</span></span></label>
        <p class="error" id="ed-err" role="alert"></p><div><button type="submit" class="btn btn--primary">Save the edition</button></div></form>`,
    reports: () => (data.reports.length ? `<div class="scroll-x"><table class="t"><thead><tr><th>When</th><th>Clip</th><th>Report</th><th>Status</th><th></th></tr></thead><tbody>
      ${data.reports.map((r) => `<tr><td>${esc(stamp(r.created_at))}</td><td><a href="${clipHref(r.code)}">${esc(r.title)}</a><br>${esc(r.handle)} · ${esc(r.entry_status)}</td><td>${esc(r.reason)}</td>
        <td>${r.resolved_at ? 'Resolved' + (r.resolution ? ': ' + esc(r.resolution) : '') : 'Open'}</td><td>${r.resolved_at ? '' : `<button type="button" class="linkish" data-resolve="${r.id}">Resolve</button>`}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="skeleton">No reports.</p>'),
    /* Who came, when and from where (owner's call, 2026-12-06). Loaded the
       first time the tab opens, not with the rest of the admin. */
    visitors: () => {
      if (!visits) {
        rpc('clip_admin_visitors', {}, { authed: true })
          .then((v) => { visits = Array.isArray(v) ? v : []; })
          .catch(() => { visits = []; })
          .then(() => { if (tab === 'visitors') draw(); });
        return '<p class="skeleton">Loading…</p>';
      }
      if (!visits.length) return '<p class="skeleton">No visits recorded yet.</p>';
      const flag = (c) => (c && /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map((x) => 0x1f1e6 + x.charCodeAt(0) - 65)) + ' ' : '');
      const host = (r) => { try { return new URL(r).hostname.replace(/^www\./, ''); } catch (_) { return r || ''; } };
      return `<p class="note" style="margin-bottom:10px">The ${visits.length} most recent page loads, newest first. Countries are recorded from 6 Dec 2026 on.</p>
        <div class="scroll-x"><table class="t"><thead><tr><th>When</th><th>Country</th><th>Page</th><th>Device</th><th>From</th></tr></thead><tbody>
        ${visits.map((v) => `<tr><td>${esc(stamp(v.at))}</td><td>${v.country ? flag(v.country) + esc(v.country) : '—'}</td><td class="adm-clip" title="${esc(v.path)}">${esc(v.path)}</td><td>${esc(v.device || '—')}</td><td class="adm-clip" title="${esc(v.referrer || '')}">${esc(host(v.referrer)) || '—'}</td></tr>`).join('')}</tbody></table></div>`;
    },
    /* Every account, including the ones that signed in and did nothing else
       (owner's call, 2026-12-06). Loaded the first time the tab opens. */
    accounts: () => {
      if (!accounts) {
        rpc('clip_admin_accounts', {}, { authed: true })
          .then((v) => { accounts = Array.isArray(v) ? v : []; })
          .catch(() => { accounts = []; })
          .then(() => { if (tab === 'accounts') draw(); });
        return '<p class="skeleton">Loading…</p>';
      }
      if (!accounts.length) return '<p class="skeleton">No accounts yet.</p>';
      const n = (v) => Number(v) || 0;
      const did = (a) => n(a.clips) + n(a.votes) + n(a.reports) > 0;
      const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
      const what = (a) => (did(a) ? [
        n(a.clips) && plural(n(a.clips), 'clip') + (n(a.approved) ? ` (${n(a.approved)} approved)` : ''),
        n(a.votes) && plural(n(a.votes), 'vote'),
        n(a.reports) && plural(n(a.reports), 'report'),
      ].filter(Boolean).join(' · ') : 'Nothing yet');
      const week = Date.now() - 7 * 864e5;
      const figs = [
        [accounts.length, 'accounts'],
        [accounts.filter((a) => new Date(a.created_at).getTime() > week).length, 'new this week'],
        [accounts.filter((a) => n(a.clips)).length, 'sent a clip'],
        [accounts.filter((a) => n(a.votes)).length, 'voted'],
        [accounts.filter((a) => !did(a)).length, 'nothing yet'],
      ];
      return `<div class="adm-figs adm-acc-figs">${figs.map(([k, w]) => `<span><b>${k}</b>${w}</span>`).join('')}</div>
        <div class="adm-tools"><div class="field"><label class="sr" for="acc-q">Search accounts</label><input type="text" id="acc-q" placeholder="Search by name or address" autocomplete="off" value="${esc(accQ)}"></div>
          <label class="check"><input type="checkbox" id="acc-none"${accNone ? ' checked' : ''}><span>Only “nothing yet”</span></label></div>
        <div class="scroll-x"><table class="t"><thead><tr><th>Name</th><th>Email</th><th>Sign-in</th><th>Signed up</th><th>Last seen</th><th>What they have</th></tr></thead><tbody>
        ${accounts.map((a) => `<tr data-acc="${esc(`${a.name || ''} ${a.email || ''}`.toLowerCase())}" data-none="${did(a) ? '0' : '1'}"><td>${esc(a.name || '—')}${a.admin ? ' <span class="badge">admin</span>' : ''}</td><td class="adm-clip" title="${esc(a.email || '')}">${esc(a.email || '—')}</td><td>${esc(a.provider || '—')}</td><td>${esc(stamp(a.created_at))}</td><td>${a.last_sign_in_at ? esc(stamp(a.last_sign_in_at)) : '—'}</td><td>${esc(what(a))}</td></tr>`).join('')}</tbody></table></div>
        <p class="skeleton" id="acc-empty" hidden>No account matches.</p>`;
    },
    audit: () => `<div class="scroll-x"><table class="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead><tbody>
      ${data.audit.map((a) => `<tr><td>${esc(stamp(a.at))}</td><td>${esc(a.actor)}</td><td>${esc(a.action)}</td><td>${esc(a.target || '')}</td><td class="adm-clip" title="${esc(JSON.stringify(a.detail))}">${esc(JSON.stringify(a.detail))}</td></tr>`).join('')}</tbody></table></div>`,
  };
  const names = { queue: `Queue (${data.entries.filter((x) => x.status === 'pending').length})`, clips: 'All clips', editions: 'Editions', reports: 'Reports', visitors: 'Visitors', accounts: 'Accounts', audit: 'Audit trail' };
  let visits = null;
  let accounts = null; let accQ = ''; let accNone = false;
  /* Search and the "nothing yet" filter hide rows in place, so the search box
     keeps its focus while it is typed in. */
  const filterAccounts = () => {
    const q = accQ.trim().toLowerCase();
    let shown = 0;
    for (const tr of $$('tr[data-acc]', root)) {
      const on = (!q || tr.dataset.acc.includes(q)) && (!accNone || tr.dataset.none === '1');
      tr.hidden = !on; if (on) shown += 1;
    }
    const empty = $('#acc-empty', root);
    if (empty) empty.hidden = shown > 0 || !$$('tr[data-acc]', root).length;
  };
  /* Each table cell carries its column's name, which the phone layout shows as
     the label of its line (competition.css, admin at 760px and below). */
  const labelCells = () => {
    for (const table of $$('table.t', root)) {
      const heads = $$('thead th', table).map((th) => th.textContent.trim());
      for (const tr of $$('tbody tr', table)) [...tr.cells].forEach((td, i) => td.setAttribute('data-label', heads[i] || ''));
    }
  };

  function draw() {
    names.queue = `Queue (${data.entries.filter((x) => x.status === 'pending').length})`;
    names.reports = `Reports (${data.reports.filter((r) => !r.resolved_at).length})`;
    const live = data.editions.find((e) => e.state === 'open');
    const figs = [
      [data.entries.filter((x) => x.status === 'pending').length, 'waiting'],
      [data.entries.filter((x) => x.status === 'approved').length, 'approved'],
      [data.entries.length, 'clips'],
      [data.editions.length, 'editions'],
      [data.reports.filter((r) => !r.resolved_at).length, 'open reports'],
    ];
    root.innerHTML = `<div class="page-head adm-head"><div><h1>Admin</h1><p>Signed in as ${esc(data.admin)}${live ? ` · open now: <a href="/edition/${esc(live.slug)}/">${esc(live.title)}</a>` : ''}.</p></div>
      <div class="adm-figs">${figs.map(([n, k]) => `<span><b>${n}</b>${k}</span>`).join('')}</div></div>
      <div class="tabs" role="tablist">${Object.keys(panels).map((k) => `<button type="button" role="tab" aria-selected="${k === tab}" data-tab="${k}">${names[k]}</button>`).join('')}</div>
      <div role="tabpanel">${panels[tab]()}</div>`;
    labelCells();
    if (tab === 'accounts') filterAccounts();
    for (const el of $$('[data-avail]')) {
      checkVideo(el.dataset.avail).then((r) => { el.textContent = r.ok ? `YouTube: available — “${r.title}”` : r.ok === false ? `YouTube: ${r.why === 'private' ? 'private or embedding disabled' : 'not found'}` : 'YouTube: could not check'; });
    }
    const ed = $('#ed');
    if (ed) {
      ed.elements.title.addEventListener('input', () => { if (!ed.dataset.slugTouched) ed.elements.slug.value = ed.elements.title.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); });
      ed.elements.slug.addEventListener('input', () => { ed.dataset.slugTouched = '1'; });
      ed.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = ed.elements;
        try {
          await rpc('clip_admin_save_edition', { p: { slug: f.slug.value.trim(), title: f.title.value.trim(), brief: f.brief.value.trim(),
            rules: f.rules.value.split('\n').map((s) => s.trim()).filter(Boolean), opens_at: new Date(f.opens.value).toISOString(),
            published: f.published.checked, accent: f.accent.value.trim() || null, cover: ed.dataset.cover || 'landing' } }, { authed: true });
          await pull(); draw(); toast('Edition saved.');
        } catch (er) { $('#ed-err').textContent = say(er); }
      });
    }
  }
  root.addEventListener('input', (ev) => { if (ev.target.id === 'acc-q') { accQ = ev.target.value; filterAccounts(); } });
  root.addEventListener('change', (ev) => { if (ev.target.id === 'acc-none') { accNone = ev.target.checked; filterAccounts(); } });
  root.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; sessionStorage.setItem('topten-admin-tab', tab); draw(); return; }
    const m = ev.target.closest('[data-mod]');
    if (m) {
      const li = m.closest('[data-code]');
      act('clip_admin_moderate', { p_code: li.dataset.code, p_status: m.dataset.mod, p_reason: $('input', li).value || null }, 'Saved: ' + m.dataset.mod + '.');
      return;
    }
    const r = ev.target.closest('[data-resolve]');
    if (r) { const note = prompt('Resolution note (optional):', ''); if (note !== null) act('clip_admin_resolve_report', { p_id: Number(r.dataset.resolve), p_resolution: note }, 'Report resolved.'); return; }
    const p = ev.target.closest('[data-poster]');
    if (p) {
      const e = data.editions.find((x) => x.slug === p.dataset.poster);
      const d = sheet(`<h2>Decisive frame</h2><p class="note">${esc(e.title)}. “Watch the landing” starts three seconds before this moment.</p>
        <div class="field" style="margin-top:12px"><label for="p-s">Second of the landing in the winning clip</label><input id="p-s" type="number" min="0" max="600" value="${e.decisive_seconds ?? ''}"></div>
        <div class="field" style="margin-top:12px"><label for="p-u">Authorised poster image</label><input id="p-u" type="text" value="${esc(e.poster_url || '')}" placeholder="/assets/cover/…"><span class="hint">A file under /assets/ on this site. Leave empty to use the clip's own thumbnail.</span></div>
        <p class="error" role="alert"></p><div class="sheet-actions"><button type="button" class="btn btn--primary" data-save>Save</button><button type="button" class="btn btn--ghost" data-close>Cancel</button></div>`);
      $('[data-save]', d).addEventListener('click', async () => {
        const s = $('#p-s', d).value;
        try { await rpc('clip_admin_set_poster', { p_slug: e.slug, p_seconds: s === '' ? null : Number(s), p_poster_url: $('#p-u', d).value || null }, { authed: true }); d.close(); await pull(); draw(); toast('Poster saved.'); }
        catch (er) { $('.error', d).textContent = /poster_url/.test(er.message) ? 'The poster has to be a file under /assets/ on this site.' : say(er); }
      });
      return;
    }
    const ebtn = ev.target.closest('[data-edit]');
    if (ebtn) {
      const e = data.editions.find((x) => x.slug === ebtn.dataset.edit); const f = $('#ed').elements;
      f.title.value = e.title; f.slug.value = e.slug; $('#ed').dataset.slugTouched = '1'; f.brief.value = e.brief; f.rules.value = e.rules.join('\n');
      f.opens.value = toLocalInput(new Date(e.opens_at)); f.accent.value = e.accent || ''; f.published.checked = e.published; $('#ed').dataset.cover = e.cover;
      $('#ed').scrollIntoView({ block: 'start' }); f.title.focus();
    }
  });
  draw();
}

/* ------------------------------------------------------------------ start -- */

async function start() {
  recordVisit();
  devBar();
  wireSharebars();
  await auth.init().catch(() => {});
  const back = sessionStorage.getItem('topten-return');
  if (auth.returned && back) {
    sessionStorage.removeItem('topten-return');
    /* Only a path on this site. An address such as topten.one//elsewhere.example/
       has a pathname that starts with two slashes, and location.replace() reads
       that as another host. */
    const ours = /^\/(?![/\\])/.test(back);
    if (auth.user && ours && back !== location.pathname + location.search) { location.replace(back); return; }
  }
  let view = document.body.dataset.view;
  if (view === '404') {
    /* GitHub Pages answers an unknown address with this page. A clip or an
       edition that has no file of its own yet is still a real address. */
    if (pathPart('clip')) view = 'clip';
    else if (pathPart('edition')) view = 'archive';
    else { drawAccount(null); return; }
    $('#view').innerHTML = '<p class="skeleton">Loading…</p>';
  }
  if (view === 'home' || view === 'page') drawAccount(null);
  const views = { home, vote, enter, clip, archive, admin };
  if (views[view]) await views[view]().catch((e) => { console.error(e); const r = $('#view'); if (r) r.innerHTML = '<div class="page-head"><h1>Something went wrong</h1><p>Reload the page to try again.</p></div>'; });
}
start();
