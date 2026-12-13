import { BOARDS } from "../topten-bid/boards.ts";
import { checkoutLanguage } from "../topten-bid/locales.ts";
import { ADDRESS_COUNTRIES, UUID_V4, companyName, isRecord, websiteDomain } from "../topten-bid/core.ts";

export const FLOW = "topten_promote_v1";
export const PRICE = "price_1UmLQi2eIfG2oegbQ8CnARYQ";
export const PORTAL = "https://billing.stripe.com/p/login/eVqaEQ5oO4wJbSSfoM0co00";

function countryCode(value: unknown): value is string {
  return typeof value === "string" && value !== "GLOBAL" && BOARDS.includes(value);
}

export function buildPromotion(input: unknown) {
  if (!isRecord(input) || input.consent !== true) throw new TypeError("invalid_consent");
  const { country, requestId } = input;
  const domain = websiteDomain(input.website);
  const company = companyName(input.company);
  if (!domain) throw new TypeError("invalid_website");
  if (!company) throw new TypeError("invalid_name");
  if (!countryCode(country)) throw new TypeError("invalid_country");
  const { lang, locale } = checkoutLanguage(input.lang);
  if (typeof requestId !== "string" || !UUID_V4.test(requestId)) throw new TypeError("invalid_requestId");

  const metadata = { flow: FLOW, company, country, domain, request_id: requestId };
  const base = "https://topten.one/?lang=" + lang + "&promotion=";
  const message = lang === "ro"
    ? "Promovare pentru " + domain + ". Abonament lunar de 9,99 USD până la anulare. Fără livrare fizică."
    : lang === "en" ? "Advertising for " + domain + ". USD 9.99 each month until cancelled. No physical delivery." : null;
  return {
    mode: "subscription" as const,
    locale,
    client_reference_id: "tt_promo_" + requestId,
    integration_identifier: "hosted_web_0002_qapxznvb",
    line_items: [{ price: PRICE, quantity: 1 }],
    metadata,
    subscription_data: { metadata, billing_mode: { type: "flexible" as const } },
    automatic_tax: { enabled: true },
    adaptive_pricing: { enabled: false },
    managed_payments: { enabled: false },
    payment_method_configuration: "pmc_1UmLA82eIfG2oegbKADatM4P",
    shipping_address_collection: { allowed_countries: [...ADDRESS_COUNTRIES] },
    ...(message ? { custom_text: { submit: { message } } } : {}),
    success_url: base + "success&promo_session={CHECKOUT_SESSION_ID}",
    cancel_url: base + "cancelled",
  };
}

const obj = (x: unknown) => isRecord(x) ? x : {};
const timestamp = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const subId = (x: unknown): x is string => typeof x === "string" && /^sub_[A-Za-z0-9_-]+$/.test(x);

// Only the signed Stripe webhook calls this. Never grant access on a browser redirect.
export function promotionEvent(event: unknown) {
  if (!isRecord(event) || event.livemode !== true || typeof event.id !== "string" ||
      !/^evt_[A-Za-z0-9_-]+$/.test(event.id) || !timestamp(event.created)) return null;
  const data = obj(obj(event.data).object);
  if (data.livemode !== true) return null;
  const common = { p_event: event.id, p_created: event.created };
  if (event.type === "customer.subscription.deleted") {
    if (data.object !== "subscription" || obj(data.metadata).flow !== FLOW || !subId(data.id)) return null;
    return { ...common, p_subscription: data.id, p_action: "ended", p_until: null,
      p_domain: null, p_country: null, p_company: null };
  }
  if (event.type !== "invoice.paid" || data.object !== "invoice" || data.status !== "paid" ||
      data.currency !== "usd" || data.total !== 999 || data.amount_paid !== 999) return null;
  // Newer Stripe revisions keep invoice metadata and line pricing under parent/pricing.
  const details = obj(obj(data.parent).subscription_details ?? data.subscription_details);
  const sub = details.subscription ?? data.subscription;
  const meta = obj(details.metadata);
  if (!subId(sub) || meta.flow !== FLOW || typeof meta.request_id !== "string" || !UUID_V4.test(meta.request_id)) return null;
  const company = companyName(meta.company), domain = websiteDomain(meta.domain);
  if (!company || company !== meta.company || !domain || domain !== meta.domain || !countryCode(meta.country)) return null;
  const lines = obj(data.lines);
  if (!Array.isArray(lines.data) || lines.data.length !== 1 || lines.has_more === true) return null;
  const line = obj(lines.data[0]), period = obj(line.period);
  const price = obj(obj(line.pricing).price_details).price ?? obj(line.price).id;
  if (price !== PRICE || line.quantity !== 1 || !timestamp(period.start) ||
      !timestamp(period.end) || period.end <= period.start) return null;
  return { ...common, p_subscription: sub, p_action: "paid", p_until: period.end,
    p_company: company, p_domain: domain, p_country: meta.country };
}
