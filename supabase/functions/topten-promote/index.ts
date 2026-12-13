import { BOARDS } from "../topten-bid/boards.ts";
import Stripe from "npm:stripe@23.2.0";
import { buildPromotion, FLOW, PORTAL } from "./core.ts";

const project = Deno.env.get("SUPABASE_URL");
const dbKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const key = Deno.env.get("TOPTEN_CHECKOUT_KEY") ?? "";
const ready = key.startsWith("rk_live_");
const stripe = ready ? new Stripe(key, { apiVersion: "2026-11-18.endive", maxNetworkRetries: 1, timeout: 8500 }) : null;
const origin = "https://topten.one";
const headers = {
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const reply = (data: unknown, status=200) => Response.json(data,{status, headers});
async function rpc(name: string, args: Record<string,string> = {}) {
  const res = await fetch(project + "/rest/v1/rpc/" + name, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(5000),
    headers: { apikey: dbKey, Authorization: "Bearer " + dbKey, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error("Database unavailable");
  return res.json();
}
async function confirmed(id: string | null) {
  if (!stripe || !id || !/^cs_live_[a-zA-Z0-9]{10,150}$/.test(id)) return false;
  const session = await stripe.checkout.sessions.retrieve(id);
  if (!session.livemode || session.mode !== "subscription" || session.metadata?.flow !== FLOW ||
      session.payment_status !== "paid" || typeof session.subscription !== "string") return false;
  return await rpc("tt_promotion_confirmed", { p_subscription:session.subscription }) === true;
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  try {
    if (req.method === "GET") {
      const params = new URL(req.url).searchParams;
      const id = params.get("session_id"), board = params.get("board");
      if (board !== null && !BOARDS.includes(board)) return reply({error:"invalid_board"},400);
      const paid = id && await confirmed(id).catch(() => false);
      const businesses = board ? await rpc("tt_promotion_band",{ p_board: board }) : await rpc("tt_promotion_list");
      return reply({ businesses, ready, portal: PORTAL, confirmed: !!paid });
    }
    if (req.method !== "POST") return reply({error:"method"},405);
    if (req.headers.get("origin") !== origin) return reply({error:"origin"},403);
    if (!req.headers.get("content-type")?.startsWith("application/json")) return reply({error:"type"},415);
    if (!stripe) return reply({error:"not_ready"},503);
    const raw = await req.text();
    if (raw.length > 2400) return reply({error:"size"},413);
    let params: ReturnType<typeof buildPromotion>;
    try { params = buildPromotion(JSON.parse(raw)); }
    catch (err) { return reply({error:err instanceof TypeError ? err.message : "invalid_input"},400); }
    const active: {domain:string}[] = await rpc("tt_promotion_list");
    if (active.some(b => b.domain === params.metadata.domain)) return reply({error:"already_active"},409);
    const session = await stripe.checkout.sessions.create(params, {
      idempotencyKey: "topten-promote-" + params.metadata.request_id,
    });
    if (!session.livemode || session.mode !== "subscription" || session.currency !== "usd" ||
        session.amount_total !== 999 || !session.url?.startsWith("https://checkout.stripe.com/")) {
      return reply({error:"checkout_unavailable"},502);
    }
    return reply({url:session.url});
  } catch (err) {
    if (err instanceof Stripe.errors.StripeError) console.error("promotion",err.type,err.code,err.param,err.requestId);
    return reply({error:"checkout_unavailable"},502);
  }
});
