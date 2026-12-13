import Stripe from "npm:stripe@23.2.0";
import { buildCheckout } from "./core.ts";
import { verifiedCountry } from "./origin.ts";
import { BOARDS } from "./boards.ts";

const project = Deno.env.get("SUPABASE_URL");
const serverKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const key = Deno.env.get("TOPTEN_CHECKOUT_KEY") ?? "";
const product = "prod_VnvsMOAd6BHIDn";
const origin = "https://topten.one";
const headers = {
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const reply = (body:unknown,status=200) => Response.json(body, {status,headers});
const dbHeaders = {apikey:serverKey, Authorization:"Bearer " + serverKey,"Content-Type":"application/json"};
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, {status:204,headers});
  const url = new URL(req.url);
  if (req.method === "GET") {
    const board = url.searchParams.get("board") || "GLOBAL";
    if (!BOARDS.includes(board)) return reply({error:"invalid_board"},400);
    const res = await fetch(project + "/rest/v1/rpc/topten_ranking", {
      method:"POST",headers:dbHeaders,body:JSON.stringify({p_board:board})
    });
    if (!res.ok) return reply({error:"unavailable"},503);
    const session = url.searchParams.get("session_id");
    let confirmed = false;
    if (session && /^cs_live_[a-zA-Z0-9]{10,150}$/.test(session)) {
      const receipt = await fetch(project + "/rest/v1/topten_bid_payments?select=cents&board=eq." + board + "&session_id=eq." + session, {headers:dbHeaders});
      confirmed = receipt.ok && (await receipt.json()).length === 1;
    }
    return reply({ranking:await res.json(),confirmed,ready:key.startsWith("rk_live_")});
  }
  if (req.method !== "POST") return reply({error:"method"},405);
  if (req.headers.get("origin") !== origin) return reply({error:"origin"},403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return reply({error:"type"},415);
  const raw = await req.text();
  if (raw.length > 2400) return reply({error:"size"},413);
  let params: ReturnType<typeof buildCheckout>;
  try {
    const input = JSON.parse(raw);
    const country = input?.board === "GLOBAL" ? await verifiedCountry(input.requestId,input.originProof) : null;
    params=buildCheckout(input,product,country);
  }
  catch(err) { return reply({error:err instanceof TypeError ? err.message : "invalid_input"},400); }
  if (!key.startsWith("rk_live_")) return reply({error:"not_ready"},503);
  try {
    const stripe = new Stripe(key, {apiVersion:"2026-11-18.endive", maxNetworkRetries:1, timeout:8500});
    const session = await stripe.checkout.sessions.create(params, {idempotencyKey:"topten-v1-" + params.client_reference_id});
    if (!session.livemode || !session.url?.startsWith("https://checkout.stripe.com/") ||
       session.currency !== "usd" || session.amount_total !== Number(params.metadata.cents)) {
      return reply({error:"checkout_unavailable"},502);
    }
    return reply({url:session.url});
  } catch(err) {
    if (err instanceof Stripe.errors.StripeError) console.error("checkout",err.type,err.code,err.param,err.requestId);
    return reply({error:"checkout_unavailable"},502);
  }
});
