const ORIGIN = "https://topten.one";
const API = "https://iezclmijwrtjibgflfqj.supabase.co/functions/v1/topten-bid?board=";
const DIRECTORY = "https://iezclmijwrtjibgflfqj.supabase.co/functions/v1/topten-promote";
const BOARDS = new Set("GLOBAL AL DZ AD AG AR AM AU AT AZ BS BH BB BE BZ BA BW BR BN BG CV CA CL CN CO CR HR CY CZ DK DO EC EE FI FR GE DE GR GD GY HU IS ID IE IL IT JM JP KZ KW LV LI LT LU MY MV MT MU MX MD MC ME NR NL NZ MK NO OM PW PA PY PE PH PL PT QA RO SM SA RS SC SG SK SI ZA KR ES KN LC VC SE CH TH TT TR UA AE GB US UY VN".split(" "));
const headers = {
  "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
};
const empty = { title: "", description: "", image: "" };
// Some hosts (e.g. Apache with mod_security) reject requests without a User-Agent.
const UA = "Mozilla/5.0 (compatible; TopTenPreview/1.0; +https://topten.one)";
// Public image CDNs used by common site builders. Pages themselves still come only from the business domain.
const IMAGE_CDNS = new Set(["static.wixstatic.com", "cdn.shopify.com", "images.squarespace-cdn.com",
  "img1.wsimg.com", "lh3.googleusercontent.com", "cdn.prod.website-files.com", "framerusercontent.com"]);
const reply = (data, status = 200) => Response.json(data, { status, headers });

// Only the normalized ASCII host stored by topten-bid is accepted, never a URL.
function domainOK(host) {
  return host && host.length <= 253 && !host.startsWith("www.") &&
    /\.(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(host) &&
    !/\.(?:arpa|example|internal|invalid|lan|local|localhost|onion|test|home|localdomain|corp)$/.test(host) &&
    host.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    new URL("https://" + host).hostname === host;
}

function target(raw, base, domain, image = false) {
  if (!raw || raw.length > 2048 || /[\x00-\x1f\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        (url.hostname !== domain && url.hostname !== "www." + domain && !(image && IMAGE_CDNS.has(url.hostname)))) return null;
    url.hash = "";
    return url.href;
  } catch { return null; }
}

// Bound decoded bytes even for compressed or chunked responses without Content-Length.
async function read(response, limit, prefixOnly = false) {
  if (!response.body) throw new Error("missing body");
  const reader = response.body.getReader();
  const out = new Uint8Array(limit);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return out.subarray(0, used);
      if (used + value.length > limit && !prefixOnly) throw new Error("size limit");
      const chunk = value.subarray(0, limit - used);
      out.set(chunk, used);
      used += chunk.length;
      if (prefixOnly && used === limit) return out;
    }
  } finally { await reader.cancel().catch(() => {}); }
}

async function eligibleDomains(board, directory, signal) {
  const source = directory ? DIRECTORY + (board ? "?board=" + board : "") : API + board;
  const response = await fetch(source, { redirect: "manual", signal });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("list unavailable");
  }
  const { ranking, businesses } = JSON.parse(new TextDecoder().decode(await read(response, directory ? 512 * 1024 : 128 * 1024)));
  if (directory) return businesses.map(row => row.domain);
  return ranking.slice(0, 100).filter(row => Number.isSafeInteger(row.cents) && row.cents >= 100)
    .map(row => row.domain);
}

async function download(url, domain, image, signal) {
  const accept = image ? "image/jpeg,image/png,image/webp" : "text/html";
  for (let hop = 0; url && hop <= 2; hop++) {
    const res = await fetch(url, { headers: { Accept: accept, "User-Agent": UA }, redirect: "manual", signal });
    const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (res.status === 200 && accept.split(",").includes(type)) {
      // Site builders such as Wix put their <head> metadata after large inline scripts.
      const bytes = await read(res, image ? 256 * 1024 : 1024 * 1024, !image);
      return { bytes, type, url };
    }
    await res.body?.cancel();
    if (![301, 302, 303, 307, 308].includes(res.status)) break;
    url = target(res.headers.get("location"), url, domain, image);
  }
  return null;
}

function decode(text) {
  return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (match, key) => {
    if (key[0] !== "#") return ({ amp:"&", quot:'"', apos:"'", lt:"<", gt:">", nbsp:" " })[key.toLowerCase()];
    const n = Number(key.slice(1).replace(/^x/i, "0x"));
    return n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

const clean = (value, max) => decode(value || "").replace(/[\s\p{Cc}\p{Bidi_Control}<>]+/gu, " ").trim().slice(0, max);

async function metadata(bytes) {
  const data = new Map();
  let title = "";
  const parsed = new HTMLRewriter()
    .on("title", { text(t) { if (title.length < 512) title += t.text.slice(0, 512); } })
    .on("meta", { element(el) {
      const key = (el.getAttribute("property") || el.getAttribute("name") || "").toLowerCase();
      const value = el.getAttribute("content");
      if (value && !data.has(key) && /^(?:(?:og|twitter):(?:title|description|image(?::(?:url|secure_url|src))?)|description)$/.test(key)) {
        data.set(key, value.slice(0, 2048));
      }
    } })
    .on("link", { element(el) {
      if (!data.has("icon") && /(?:^|\s)(?:apple-touch-)?icon(?:\s|$)/i.test(el.getAttribute("rel") || "")) {
        const href = el.getAttribute("href");
        if (href && href.length <= 2048 && !/\.(?:svg|ico)(?:[?#]|$)/i.test(href)) data.set("icon", href);
      }
    } })
    .transform(new Response(bytes));
  await parsed.body.pipeTo(new WritableStream());
  return {
    title: clean(data.get("og:title") || data.get("twitter:title") || title, 120),
    description: clean(data.get("og:description") || data.get("twitter:description") || data.get("description"), 260),
    images: ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "icon"]
      .map(key => decode(data.get(key) || "")),
  };
}

function organizationLogo(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { return ""; }
  const nodes = Array.isArray(doc) ? doc : [doc];
  for (const node of nodes) {
    const graph = Array.isArray(node?.["@graph"]) ? node["@graph"] : [];
    for (const item of [node, ...graph]) {
      const types = [item?.["@type"]].flat();
      if (!types.includes("Organization") && !types.includes("LocalBusiness")) continue;
      const logo = item.logo?.url || item.logo?.contentUrl || item.logo;
      if (typeof logo === "string") return logo;
    }
  }
  return "";
}

// Only brand-specific sources. Social sharing artwork belongs to /preview.
async function logoSources(bytes) {
  let json = "", organization = "", apple = "", icon = "", largeIcon = "", marked = "";
  const parsed = new HTMLRewriter()
    .on('script[type="application/ld+json"]', { text(t) {
      if (organization) return;
      if (json.length <= 32768) json += t.text;
      if (t.lastInTextNode) {
        if (json.length <= 32768) organization = organizationLogo(json);
        json = "";
      }
    } })
    .on("link", { element(el) {
      const rel = (el.getAttribute("rel") || "").toLowerCase().split(/\s+/);
      const href = el.getAttribute("href");
      if (!href || /\.(?:ico|svg)(?:[?#]|$)/i.test(href)) return;
      if (rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed")) apple ||= href;
      else if (rel.includes("icon")) {
        icon ||= href;
        if (/\b192x192\b/i.test(el.getAttribute("sizes") || "")) largeIcon ||= href;
      }
    } })
    .on("img", { element(el) {
      if (!marked && ["itemprop", "alt", "id", "class", "src"].some(key =>
        /(?:^|[^a-z])logo(?:[^a-z]|$)/i.test(el.getAttribute(key) || ""))) marked = el.getAttribute("src");
    } })
    .transform(new Response(bytes));
  await parsed.body.pipeTo(new WritableStream());
  return [organization, largeIcon, apple, icon, marked, "/apple-touch-icon.png", "/favicon.png"]
    .filter(raw => raw && !/\.(?:ico|svg)(?:[?#]|$)/i.test(raw)).map(decode);
}

function raster({ type, bytes }) {
  if (bytes.length < 32) return "";
  const has = (offset, ...magic) => magic.every((b, i) => bytes[offset + i] === b);
  const valid = (type === "image/png" && has(0,137,80,78,71,13,10,26,10) && has(12,73,72,68,82) && has(bytes.length-8,73,69,78,68)) ||
    (type === "image/jpeg" && has(0,255,216,255) && has(bytes.length-2,255,217)) ||
    (type === "image/webp" && has(0,82,73,70,70) && has(8,87,69,66,80,86,80,56) &&
      [32,76,88].includes(bytes[15]) && new DataView(bytes.buffer).getUint32(4, true) === bytes.length - 8);
  if (!valid) return "";
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:" + type + ";base64," + btoa(binary);
}

async function preview(domain, signal, logoOnly) {
  // Verified official Cyberbotics product artwork, independent of homepage metadata.
  if (domain === "cyberbotics.com") {
    const assetPath = logoOnly ? "/assets/images/webots.png" : "/assets/images/screenshots/abb.jpg";
    const asset = await download("https://" + domain + assetPath, domain, true, signal).catch(() => null);
    const image = asset && raster(asset);
    if (image) return logoOnly ? { image } : {
      title: "Cyberbotics — Webots",
      description: "Open-source robot simulation for industry, education and research.",
      image
    };
  }
  const page = await download("https://" + domain + "/", domain, false, signal);
  if (!page) return logoOnly ? { image: "" } : empty;
  const { images, ...result } = logoOnly ? { images: await logoSources(page.bytes) } : await metadata(page.bytes);
  const candidates = [...new Set(images.map(raw => target(raw, page.url, domain, true)).filter(Boolean))];
  for (const url of candidates.slice(0, logoOnly ? 4 : 2)) {
    if (signal.aborted) break;
    const asset = await download(url, domain, true, signal).catch(() => null);
    const image = asset && raster(asset);
    if (image) return { ...result, image };
  }
  return { ...result, image: "" };
}

// The checkout gateway drops the viewer's country header. Sign only the
// detected country and a short-lived request ID, without passing the raw IP.
async function bidOrigin(request, url, env) {
  if (request.method === "OPTIONS") return new Response(null, {status:204, headers});
  if (request.method !== "GET" || request.headers.get("Origin") !== ORIGIN) return reply({},403);
  const id = url.searchParams.get("requestId") || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return reply({},400);
  const country = BOARDS.has(request.cf?.country) ? request.cf.country : "XX";
  const expires = Math.floor(Date.now()/1000) + 120;
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(env.BID_ORIGIN_SIGNER), c => c.charCodeAt(0)), "Ed25519", false, ["sign"]);
  const message = new TextEncoder().encode(`topten-bid:${id}:${country}:${expires}`);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("Ed25519", key, message))));
  return reply({country, expires, signature});
}

async function visit(request, env) {
  const done = status => new Response(null, { status, headers: {
    "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store"
  } });
  const h = request.headers;
  if (h.get("Origin") !== ORIGIN) return done(403);
  if (request.method === "OPTIONS") return done(204);
  if (request.method !== "POST") return done(405);
  if (!/^text\/plain(?:;|$)/i.test(h.get("Content-Type") || "")) return done(415);
  const ip = h.get("CF-Connecting-IP"), ua = h.get("User-Agent") || "";
  if (!ip || !ua || h.get("DNT") === "1" || h.get("Sec-GPC") === "1" ||
      /bot\b|crawler|spider|headless|facebookexternalhit|preview/i.test(ua)) return done(204);
  let event;
  try { event = JSON.parse(new TextDecoder().decode(await read(request, 1024))); }
  catch { return done(400); }
  const { page, seq, elapsed, visible, source } = event || {};
  if (typeof page !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(page) ||
      !Number.isInteger(seq) || seq < 1 || seq > 2147483647 || !Number.isInteger(elapsed) ||
      elapsed < 0 || elapsed > 86400000 || typeof visible !== "boolean") return done(400);
  const key = env.TT_VISIT_KEY?.trim();
  if (!key) return done(503);
  const host = typeof source === "string" ? source.toLowerCase().replace(/^www\./,"") : "";
  const { country, city } = request.cf || {};
  try {
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich" }).format(new Date());
    const encoder = new TextEncoder();
    const signingKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(["visit", day, ip, ua].join("\n")));
    const visitor = Array.from(new Uint8Array(mac), b => b.toString(16).padStart(2, "0")).join("");
    const result = await fetch("https://iezclmijwrtjibgflfqj.supabase.co/rest/v1/rpc/tt_visit_ping", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", apikey: "sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL" },
      body: JSON.stringify({
        p_key: key, p_visitor: visitor, p_page: page, p_seq: seq, p_elapsed: elapsed, p_visible: visible,
        p_country: /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : null,
        p_city: city?.trim().slice(0, 100) || null, p_source: host !== "topten.one" && domainOK(host) ? host : null
      })
    });
    await result.body?.cancel();
    return done(result.ok ? 204 : 503);
  } catch { return done(503); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/visit") return visit(request, env);
    if (url.pathname === "/bid-origin") return bidOrigin(request, url, env);
    const logoOnly = url.pathname === "/logo";
    const blank = logoOnly ? { image: "" } : empty;
    if (!logoOnly && url.pathname !== "/preview") return reply(empty, 404);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET") return reply(blank, 405);
    if (request.headers.has("Origin") && request.headers.get("Origin") !== ORIGIN) return reply(blank, 403);
    const board = url.searchParams.get("board"), domain = url.searchParams.get("domain");
    const subscribersOnly = logoOnly && board === null;
    try {
      if ((!subscribersOnly && !BOARDS.has(board)) || !domainOK(domain)) return reply(blank, 400);
    } catch { return reply(blank, 400); }
    const signal = AbortSignal.timeout(7000);
    async function cached(path, load, ttl) {
      const key = new URL("/_preview/v5/" + path, url).href;
      const hit = await caches.default.match(key).catch(() => null);
      if (hit) return hit.json();
      const data = await load();
      const response = Response.json(data, { headers: { "Cache-Control": "public, max-age=" + ttl(data) } });
      await caches.default.put(key, response).catch(() => {});
      return data;
    }
    let domains;
    try {
      // Always check eligibility in this context before using a domain's cached image.
      const list = logoOnly ? "directory/" + (board ?? "subscribers") : "board/" + board;
      domains = await cached(list, () => eligibleDomains(board, logoOnly, signal), () => 5);
    } catch { return reply(blank, 503); }
    if (!domains.includes(domain)) return reply(blank, 403);
    const data = await cached((logoOnly ? "logo/" : "site/") + domain, () => preview(domain, signal, logoOnly).catch(() => blank),
      p => p.image ? 3600 : 60);
    return reply(data);
  },
};
