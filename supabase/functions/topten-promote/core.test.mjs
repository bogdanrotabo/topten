import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotion, promotionEvent } from "./core.ts";

const price = "price_1UmLQi2eIfG2oegbQ8CnARYQ";
const requestId = "62d83574-e584-4095-b35c-d1513465805b";
const input = {
  company: "  Vélo Zürich  ", website: "https://WWW.Velo.CH/shop?campaign=summer",
  country: "CH", lang: "en", requestId, consent: true,
};
const metadata = {
  flow: "topten_promote_v1", company: "Vélo Zürich", domain: "velo.ch", country: "CH", request_id: requestId,
};
const checkout = (changes = {}) => buildPromotion({ ...input, ...changes });

test("Checkout fixes one recurring price and copies only validated metadata to the subscription", () => {
  const params = checkout({
    price: "price_other", quantity: 10, amount: "1", email: "payer@velo.ch",
    metadata: { flow: "topten_bid_v1" }, subscription_data: { trial_period_days: 90 },
  });
  assert.equal(params.mode, "subscription");
  assert.deepEqual(params.line_items, [{ price, quantity: 1 }]);
  assert.deepEqual(params.metadata, metadata);
  assert.deepEqual(params.subscription_data.metadata, metadata);
  assert.doesNotMatch(JSON.stringify(params), /campaign=summer|payer@velo\.ch|trial_period_days/);
  assert.deepEqual(params, checkout());
});

test("all 38 promotion languages preserve selection on both return paths independent of country", () => {
  const languages = "en it ro es fr de pt zh ar ja ko ru ms hi sw vi th id tr bn ur bg cs hr da et fi el ga lv lt hu mt nl pl sk sl sv".split(" ");
  assert.equal(new Set(languages).size, 38);
  for (const lang of languages) {
    const country = lang === "en" ? "RO" : "CH";
    const params = checkout({ lang, country, locale: "en", success_url: "https://other.ch", cancel_url: "https://other.ch" });
    const root = "https://topten.one/?lang=" + lang + "&promotion=";
    assert.equal(params.locale, ["ar", "hi", "sw", "bn", "ur", "ga"].includes(lang) ? "auto" : lang);
    assert.equal(params.metadata.country, country);
    assert.equal(params.success_url, root + "success&promo_session={CHECKOUT_SESSION_ID}");
    assert.equal(params.cancel_url, root + "cancelled");
    if (lang === "en") assert.match(params.custom_text.submit.message, /USD 9\.99 each month/);
    else if (lang === "ro") assert.match(params.custom_text.submit.message, /9,99 USD/);
    else assert.equal(Object.hasOwn(params, "custom_text"), false);
  }
});

test("requires explicit consent, a country, valid company details and a request UUID", () => {
  for (const value of [null, false, [], ""]) assert.throws(() => buildPromotion(value), TypeError);
  for (const changes of [
    { consent: false }, { consent: undefined }, { consent: "true" }, { consent: 1 },
    { country: "GLOBAL" }, { country: "ch" }, { country: "XX" }, { country: null },
    { lang: "de-DE" }, { lang: "auto" }, { lang: "ar&promotion=success" }, { lang: ["en"] }, { lang: null },
    { requestId: "invalid" }, { company: " " }, { company: "x".repeat(81) },
    { website: "localhost" }, { website: "https://owner@velo.ch" }, { website: "127.0.0.1" },
    { website: "javascript:alert(1)" }, { website: "https://velo.ch:8080" },
  ]) assert.throws(() => checkout(changes), TypeError, JSON.stringify(changes));
});

const subscription = "sub_TestMonthly12345678901234";
const period = { start: 1767225600, end: 1769904000 };
const created = period.start + 60;
const subscriptionDetails = { subscription, metadata };
const line = {
  quantity: 1, period, currency: "usd", amount: 999,
  pricing: { type: "price_details", price_details: { price } },
};
const invoice = {
  id: "in_TestMonthly12345678901234", object: "invoice", livemode: true, status: "paid",
  currency: "usd", total: 999, amount_paid: 999, customer_email: "payer@velo.ch",
  parent: { type: "subscription_details", subscription_details: subscriptionDetails },
  lines: { data: [line], has_more: false },
};
const event = {
  id: "evt_TestMonthly1234567890123", object: "event", type: "invoice.paid",
  livemode: true, created, data: { object: invoice },
};
const expected = {
  p_action: "paid", p_event: event.id, p_subscription: subscription, p_created: created,
  p_domain: metadata.domain, p_company: metadata.company, p_country: metadata.country, p_until: period.end,
};
const paid = (changes = {}) => promotionEvent({ ...event, data: { object: { ...invoice, ...changes } } });
const withLine = changes => paid({ lines: { data: [{ ...line, ...changes }], has_more: false } });
const withDetails = changes => paid({
  parent: { ...invoice.parent, subscription_details: { ...subscriptionDetails, ...changes } },
});

test("maps a live paid invoice to the service RPC using the purchased period end", () => {
  assert.deepEqual(promotionEvent(event), expected);
  assert.deepEqual(promotionEvent(event), expected);
});

test("accepts legacy invoice shape only with the matching subscription and price", () => {
  const legacy = { parent: undefined, subscription, subscription_details: { metadata } };
  const legacyLine = id => ({ data: [{ ...line, pricing: undefined, price: { id } }], has_more: false });
  assert.deepEqual(paid({ ...legacy, lines: legacyLine(price) }), expected);
  assert.equal(paid({ ...legacy, lines: legacyLine("price_other") }), null);
  assert.equal(paid({ ...legacy, subscription: null, lines: legacyLine(price) }), null);
});

test("ignores unrelated event types, missing IDs and test-mode data on either layer", () => {
  for (const value of [null, false, {}, [], { ...event, data: null }, { ...event, data: { object: null } }]) {
    assert.equal(promotionEvent(value), null);
  }
  for (const fields of [
    { id: "in_wrong" }, { created: undefined }, { created: "1" }, { livemode: false }, { livemode: undefined },
    { type: "checkout.session.completed" }, { type: "invoice.payment_failed" }, { type: "customer.subscription.updated" },
  ]) assert.equal(promotionEvent({ ...event, ...fields }), null, JSON.stringify(fields));
  for (const fields of [
    { object: "checkout.session" }, { livemode: false }, { livemode: undefined }, { status: "open" },
    { currency: "eur" }, { total: 998 }, { amount_paid: 0 }, { amount_paid: 1000 }, { total: "999" },
  ]) assert.equal(paid(fields), null, JSON.stringify(fields));
});

test("rejects unrelated or malformed subscription metadata", () => {
  assert.equal(paid({ parent: null, metadata }), null);
  assert.equal(withDetails({ subscription: "cus_other" }), null);
  assert.equal(withDetails({ metadata: null }), null);
  for (const changes of [
    { flow: "topten_bid_v1" }, { company: "" }, { country: "GLOBAL" }, { country: "XX" },
    { domain: "www.velo.ch" }, { domain: "velo.ch/path" }, { request_id: "bad" },
  ]) assert.equal(withDetails({ metadata: { ...metadata, ...changes } }), null, JSON.stringify(changes));
});

test("requires one complete line for the fixed price, quantity and a valid period", () => {
  for (const lines of [null, {}, { data: [] }, { data: [null] }, { data: [line, line] }, { data: [line], has_more: true }]) {
    assert.equal(paid({ lines }), null, JSON.stringify(lines));
  }
  for (const changes of [
    { pricing: null }, { pricing: { price_details: { price: "price_other" } } },
    { quantity: 2 }, { quantity: null }, { period: null }, { period: { start: period.start } },
    { period: { end: period.end } }, { period: { start: period.end, end: period.start } },
    { period: { start: period.start, end: period.start } },
  ]) assert.equal(withLine(changes), null, JSON.stringify(changes));
});

test("only a live deletion of this promotion subscription ends its display", () => {
  const deleted = {
    id: subscription, object: "subscription", livemode: true, status: "canceled", metadata,
    items: { data: [{ price: { id: price }, quantity: 1 }] },
  };
  const ended = (fields = {}, envelope = {}) => promotionEvent({
    ...event, type: "customer.subscription.deleted", data: { object: { ...deleted, ...fields } }, ...envelope,
  });
  const result = ended();
  // PostgREST needs all named arguments, even if a deletion has null listing fields.
  assert.deepEqual(Object.keys(result).sort(), Object.keys(expected).sort());
  assert.equal(result.p_action, "ended");
  assert.equal(result.p_event, event.id);
  assert.equal(result.p_subscription, subscription);
  assert.equal(result.p_created, created);
  assert.equal(result.p_until, null);
  assert.equal(ended({}, { livemode: false }), null);
  for (const fields of [
    { livemode: false }, { object: "invoice" }, { id: "cus_wrong" },
    { metadata: null }, { metadata: { ...metadata, flow: "topten_bid_v1" } },
  ]) assert.equal(ended(fields), null, JSON.stringify(fields));
});
