// Supabase "Send Email" hook for TopTen.one, deployed as the tt-one-auth-mail Worker.
// Bindings: EMAIL (send_email, login@topten.one) and the WEBHOOK_KEY secret.
const actions = new Map([
  ["magiclink", ["Sign in", "Autentifică-te"]],
  ["signup", ["Confirm your email", "Confirmă adresa de e-mail"]],
  ["invite", ["Accept invitation", "Acceptă invitația"]],
  ["recovery", ["Reset your password", "Resetează parola"]],
  ["email_change", ["Confirm email change", "Confirmă schimbarea adresei de e-mail"]]
]);
// Sign-in links go straight to the site with a one-time token hash, so they work in any browser or mail app.
const direct = new Set(["magiclink", "signup"]);
const bytes = base64 => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const fail = (status, message) => Response.json({ error: { http_code: status, message } }, { status });

async function verify(headers, body, secret) {
  const id = headers.get("webhook-id");
  const time = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !/^[!-~]{1,256}$/.test(id) || !signatures || !/^\d{10}$/.test(time) ||
      Math.abs(Math.floor(Date.now() / 1000) - Number(time)) > 300) return false;
  const prefix = new TextEncoder().encode(id + "." + time + ".");
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const part of signatures.split(/\s+/)) {
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(part)) continue;
    if (await crypto.subtle.verify("HMAC", key, bytes(part.slice(3)), signed)) return true;
  }
  return false;
}

function adminRequested(redirect) {
  try {
    const url = new URL(redirect);
    return url.origin === "https://topten.one" && url.searchParams.get("view") === "admin";
  } catch { return false; }
}

function message(to, type, hash, redirect) {
  if (typeof to !== "string" || to.length > 254 || !/^[^\s@<>,;:"\\\x00-\x1f]+@[^\s@<>,;:"\\\x00-\x1f]+$/.test(to) ||
      typeof hash !== "string" || !/^[A-Za-z0-9_-]{1,512}$/.test(hash)) throw new Error("Invalid payload");
  const [en, ro] = actions.get(type);
  let link;
  if (direct.has(type)) {
    link = new URL("https://topten.one/");
    link.search = new URLSearchParams({ token_hash: hash, type, ...(adminRequested(redirect) ? { view: "admin" } : {}) });
  } else {
    link = new URL("https://iezclmijwrtjibgflfqj.supabase.co/auth/v1/verify");
    link.search = new URLSearchParams({ token: hash, type, redirect_to: "https://topten.one/" });
  }
  const subject = `TopTen.one · ${en} / ${ro}`;
  const warning = "If you didn’t request this, ignore this email. Keep this link private.";
  const warningRo = "Dacă nu ai cerut acest mesaj, ignoră-l. Păstrează linkul doar pentru tine.";
  const signature = "Swiss made · Available worldwide";
  return {
    from: { email: "login@topten.one", name: "TopTen.one" },
    replyTo: "topten.one.ch@gmail.com",
    to,
    subject,
    text: `${subject}\n\n${link.href}\n\n${warning}\n${warningRo}\n\n🇨🇭 ${signature}`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f5f4ff;color:#151531;font:16px/1.55 Arial,sans-serif">
<div style="max-width:520px;margin:24px auto;padding:28px;background:white;border-radius:18px">
<div style="font-size:25px;font-weight:bold">TopTen<span style="color:#ff633e">.</span>one</div>
<p style="margin:24px 0"><a href="${link.href.replaceAll("&", "&amp;")}" style="display:inline-block;background:#ff7958;color:#151531;padding:13px 20px;border-radius:12px;text-decoration:none;font-weight:bold">${en} / <span lang="ro">${ro}</span></a></p>
<p>${warning}</p><p lang="ro">${warningRo}</p>
<div style="margin-top:24px;font-size:14px"><img src="https://kissmyass.online/brand/swiss-flag.png" alt="Swiss flag" width="20" height="20" style="vertical-align:middle"> <strong>${signature}</strong></div>
</div></body></html>`
  };
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/auth-mail") return fail(404, "Not found");
    if (request.method !== "POST") return fail(405, "Method not allowed");
    if (!env.WEBHOOK_KEY || !env.EMAIL?.send) return fail(500, "Email service unavailable");
    const body = new Uint8Array(await request.arrayBuffer());
    try {
      if (!(await verify(request.headers, body, env.WEBHOOK_KEY))) return fail(401, "Invalid webhook");
    } catch { return fail(500, "Email service unavailable"); }
    let mail;
    try {
      const { user, email_data: data } = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
      const type = data.email_action_type;
      if (!actions.has(type)) return fail(400, "Unsupported email action");
      mail = type === "email_change"
        ? [message(user.new_email, type, data.token_hash)]
        : [message(user.email, type, data.token_hash, data.redirect_to)];
      if (type === "email_change" && data.token_hash_new) mail.push(message(user.email, type, data.token_hash_new));
    } catch { return fail(400, "Invalid email request"); }
    try {
      await Promise.all(mail.map(item => env.EMAIL.send(item)));
      return Response.json({});
    } catch { return fail(502, "Email delivery failed"); }
  }
};
