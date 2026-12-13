import { BOARDS } from "./boards.ts";
import { checkoutLanguage } from "./locales.ts";

const FLOW = "topten_bid_v1";
export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIN_CENTS = 100;
const MAX_CENTS = 999900;
// A payer's address is independent of the business leaderboard. Stripe Checkout
// uses the shipping field to offer Google Pay with automatic tax on guest payments.
export const ADDRESS_COUNTRIES = ["AC","AD","AE","AF","AG","AI","AL","AM","AO","AQ","AR","AT","AU","AW","AX","AZ","BA","BB","BD","BE","BF","BG","BH","BI","BJ","BL","BM","BN","BO","BQ","BR","BS","BT","BV","BW","BY","BZ","CA","CD","CF","CG","CH","CI","CK","CL","CM","CN","CO","CR","CV","CW","CY","CZ","DE","DJ","DK","DM","DO","DZ","EC","EE","EG","EH","ER","ES","ET","FI","FJ","FK","FO","FR","GA","GB","GD","GE","GF","GG","GH","GI","GL","GM","GN","GP","GQ","GR","GS","GT","GU","GW","GY","HK","HN","HR","HT","HU","ID","IE","IL","IM","IN","IO","IQ","IS","IT","JE","JM","JO","JP","KE","KG","KH","KI","KM","KN","KR","KW","KY","KZ","LA","LB","LC","LI","LK","LR","LS","LT","LU","LV","LY","MA","MC","MD","ME","MF","MG","MK","ML","MM","MN","MO","MQ","MR","MS","MT","MU","MV","MW","MX","MY","MZ","NA","NC","NE","NG","NI","NL","NO","NP","NR","NU","NZ","OM","PA","PE","PF","PG","PH","PK","PL","PM","PN","PR","PS","PT","PY","QA","RE","RO","RS","RW","SA","SB","SC","SD","SE","SG","SH","SI","SJ","SK","SL","SM","SN","SO","SR","SS","ST","SV","SX","SZ","TA","TC","TD","TF","TG","TH","TJ","TK","TL","TM","TN","TO","TR","TT","TV","TW","TZ","UA","UG","US","UY","UZ","VA","VC","VE","VG","VN","VU","WF","WS","XK","YE","YT","ZA","ZM","ZW"] as const;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function companyName(value: unknown) {
  if (typeof value !== "string" || /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}<>]/u.test(value)) return null;
  const name = value.trim();
  return name && Array.from(name).length <= 80 ? name : null;
}

export function websiteDomain(value: unknown) {
  if (typeof value !== "string" || /[\p{Cc}\\]/u.test(value)) return null;
  const address = value.trim().replace(/^https?:\/\//i, "");
  const [authority] = address.split(/[/?#]/, 1);
  // URL silently removes default ports and empty credentials. Check them first.
  if (!authority || /[@:%\s]/.test(authority)) return null;
  let domain: string;
  try {
    domain = new URL("https://" + address).hostname.replace(/^(?:www\.)+/, "").replace(/\.$/, "");
  } catch {
    return null;
  }
  if (domain.length > 253 || !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(domain)) return null;
  if (/\.(?:arpa|example|internal|invalid|lan|local|localhost|onion|test)$/.test(domain)) return null;
  const validLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  return domain.split(".").every(label => validLabel.test(label)) ? domain : null;
}

function bidCents(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,4}(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [dollars, fraction = ""] = value.split(/[.,]/);
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
  return cents >= MIN_CENTS && cents <= MAX_CENTS ? cents : null;
}

export function bidOrigin(board: string, country: unknown) {
  return board === "GLOBAL" && typeof country === "string" && country !== "GLOBAL" && BOARDS.includes(country)
    ? country : null;
}

export function buildCheckout(input: unknown, productId: string, gatewayCountry?: string | null) {
  if (!isRecord(input)) throw new TypeError("invalid_input");
  const { board, requestId } = input;
  const company = companyName(input.name);
  const domain = websiteDomain(input.website);
  const cents = bidCents(input.amount);
  if (!company) throw new TypeError("invalid_name");
  if (!domain) throw new TypeError("invalid_website");
  if (!cents) throw new TypeError("invalid_amount");
  if (typeof board !== "string" || !BOARDS.includes(board)) throw new TypeError("invalid_board");
  const origin = bidOrigin(board, gatewayCountry);
  const { lang, locale } = checkoutLanguage(input.lang);
  if (typeof requestId !== "string" || !UUID_V4.test(requestId)) throw new TypeError("invalid_requestId");

  const returnUrl = "https://topten.one/?lang=" + lang + "&board=" + board + "&payment=";
  const message = lang === "ro"
    ? "Promovare în clasamentul " + board + ". Asistență la topten.one.ch@gmail.com"
    : lang === "en" ? "Promotion in the " + board + " ranking. Contact topten.one.ch@gmail.com for help." : null;
  return {
    mode: "payment" as const,
    locale,
    customer_creation: "if_required" as const,
    client_reference_id: requestId,
    integration_identifier: "topten_bid_rgsmjjyk",
    // Website Advertising uses direct Stripe Checkout with Rotabo as the seller.
    managed_payments: { enabled: false },
    payment_method_configuration: "pmc_1UmLA82eIfG2oegbKADatM4P",
    shipping_address_collection: { allowed_countries: [...ADDRESS_COUNTRIES] },
    automatic_tax: { enabled: true },
    adaptive_pricing: { enabled: false },
    line_items: [{
      quantity: 1,
      price_data: {
        product: productId, currency: "usd", unit_amount: cents, tax_behavior: "inclusive" as const,
      },
    }],
    metadata: { flow: FLOW, board, company, domain, cents: String(cents), request_id: requestId,
      ...(origin ? { origin_country: origin } : {}) },
    payment_intent_data: { description: "TopTen.one " + board + " · " + company + " (" + domain + ")" },
    ...(message ? { custom_text: { submit: { message } } } : {}),
    success_url: returnUrl + "success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: returnUrl + "cancelled",
  };
}

// Only call with a verified Stripe event or a session retrieved directly from Stripe.
export function paidBid(session: unknown) {
  if (!isRecord(session) || session.object !== "checkout.session" ||
      session.mode !== "payment" || session.status !== "complete" ||
      session.payment_status !== "paid" || session.currency !== "usd") return null;
  const { id, metadata, amount_total: cents } = session;
  if (typeof id !== "string" || !/^cs_(test|live)_[a-zA-Z0-9]+$/.test(id)) return null;
  if (typeof cents !== "number" || !Number.isInteger(cents) ||
      cents < MIN_CENTS || cents > MAX_CENTS) return null;
  if (!isRecord(metadata) || metadata.flow !== FLOW || metadata.cents !== String(cents)) return null;
  const { board, company, domain, request_id } = metadata;
  if (typeof request_id !== "string" || !UUID_V4.test(request_id) ||
      request_id !== session.client_reference_id) return null;
  if (typeof board !== "string" || !BOARDS.includes(board)) return null;
  if (typeof company !== "string" || companyName(company) !== company) return null;
  if (typeof domain !== "string" || websiteDomain(domain) !== domain) return null;
  const origin = bidOrigin(board, metadata.origin_country);
  return { session_id: id, company, domain, board, cents, request_id, ...(origin ? { origin_country: origin } : {}) };
}
