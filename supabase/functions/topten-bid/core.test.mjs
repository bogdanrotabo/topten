import assert from "node:assert/strict";
import test from "node:test";
import { BOARDS } from "./boards.ts";
import { buildCheckout, paidBid } from "./core.ts";

const product = "prod_TestBid";
const requestId = "62d83574-e584-4095-b35c-d1513465805b";
const input = {
  name: "  Vélo Zürich  ",
  website: "https://WWW.Velo.CH/offers?campaign=1#top",
  board: "CH", amount: "12,09", lang: "en", requestId,
};
const metadata = {
  flow: "topten_bid_v1", board: "CH", company: "Vélo Zürich",
  domain: "velo.ch", cents: "1209", request_id: requestId,
};
const session = {
  id: "cs_test_Bid123", object: "checkout.session", status: "complete",
  mode: "payment", payment_status: "paid", currency: "usd", amount_total: 1209,
  metadata, client_reference_id: requestId,
};
const checkout = (changes = {}) => buildCheckout({ ...input, ...changes }, product);

test("only the gateway country follows a global payment to its local ranking", () => {
  const global = { ...input, board: "GLOBAL", origin_country: "FR", country: "FR", lang: "ro" };
  const params = buildCheckout(global, product, "CH");
  assert.equal(params.metadata.board, "GLOBAL");
  assert.equal(params.metadata.origin_country, "CH");
  assert.equal(paidBid({ ...session, metadata: params.metadata }).origin_country, "CH");
  assert.equal(paidBid({ ...session, payment_status: "unpaid", metadata: params.metadata }), null);
  assert.equal(buildCheckout(input, product, "FR").metadata.origin_country, undefined);
  assert.equal(paidBid({ ...session, metadata: { ...metadata, origin_country: "FR" } }).origin_country, undefined);
  for (const origin of [null, "GLOBAL", "RU", "XX", "T1", "CH, US", ""]) {
    assert.equal(buildCheckout(global, product, origin).metadata.origin_country, undefined);
  }
});

test("builds one USD line item with fixed product and tax included", () => {
  const params = checkout({ product: "other", currency: "eur", email: "ignore@velo.ch" });
  assert.equal(params.mode, "payment");
  assert.equal(params.customer_creation, "if_required");
  assert.deepEqual(params.managed_payments, { enabled: false });
  assert.deepEqual(params.automatic_tax, { enabled: true });
  assert.deepEqual(params.adaptive_pricing, { enabled: false });
  assert.deepEqual(params.line_items, [{
    quantity: 1,
    price_data: { product, currency: "usd", unit_amount: 1209, tax_behavior: "inclusive" },
  }]);
  assert.deepEqual(params.metadata, metadata);
  assert.equal(params.client_reference_id, requestId);
  assert.match(params.payment_intent_data.description, /Vélo Zürich.*velo\.ch/);
  assert.match(params.integration_identifier, /_[a-z]{8}$/);
  assert.equal(params.integration_identifier, checkout({ board: "GLOBAL" }).integration_identifier);
  assert.equal(params.payment_method_types, undefined);
  assert.doesNotMatch(JSON.stringify(params), /ignore@velo.ch|campaign=1/);
  assert.deepEqual(params, checkout());
});

test("uses the TopTen wallet configuration and Stripe Tax address collection for guest bids", () => {
  const first = checkout({board:"GLOBAL", shipping_address_collection:null, payment_method_configuration:"pmc_untrusted"});
  const countries = first.shipping_address_collection.allowed_countries;
  assert.equal(first.payment_method_configuration, "pmc_1UmLA82eIfG2oegbKADatM4P");
  assert.equal(first.automatic_tax.enabled,true);
  assert.equal(first.customer,undefined);
  assert.equal(first.shipping_options,undefined);
  assert.equal(new Set(countries).size,countries.length);
  for(const code of ["CH","RO","US","GB","ES","JP"]) assert.ok(countries.includes(code));
  for(const code of ["GLOBAL","RU","PW","ZZ"]) assert.ok(!countries.includes(code));
  assert.deepEqual(countries,checkout({board:"PW"}).shipping_address_collection.allowed_countries);
});

test("all 38 languages survive bid returns, including Stripe's browser fallback", () => {
  const native = "en it ro es fr de pt zh ja ko ru ms vi th id tr bg cs hr da et fi el lv lt hu mt nl pl sk sl sv".split(" ");
  const fallback = "ar hi sw bn ur ga".split(" ");
  assert.equal(new Set([...native, ...fallback]).size, 38);
  for (const lang of [...native, ...fallback]) {
    const board = lang === "en" ? "CH" : "GLOBAL";
    const params = checkout({ lang, board, locale: "auto", success_url: "https://elsewhere.ch", cancel_url: "https://elsewhere.ch" });
    const root = "https://topten.one/?lang=" + lang + "&board=" + board + "&payment=";
    assert.equal(params.locale, fallback.includes(lang) ? "auto" : lang);
    assert.equal(params.success_url, root + "success&session_id={CHECKOUT_SESSION_ID}");
    assert.equal(params.cancel_url, root + "cancelled");
    if (lang === "en" || lang === "ro") assert.match(params.custom_text.submit.message, /topten\.one\.ch@gmail\.com/);
    else assert.equal(Object.hasOwn(params, "custom_text"), false);
  }
  assert.notEqual(checkout().custom_text.submit.message, checkout({ lang: "ro" }).custom_text.submit.message);
});

test("preserves every configured board independent of language", () => {
  for (const board of BOARDS) assert.equal(checkout({ board }).metadata.board, board);
});

test("maps exact decimal amounts to cents, including both limits", () => {
  for (const [amount, cents] of [["1", 100], ["1,1", 110], ["1.15", 115], ["9998.99", 999899], ["9999,00", 999900]]) {
    const params = checkout({ amount });
    assert.equal(params.metadata.cents, String(cents));
    assert.equal(params.line_items[0].price_data.unit_amount, cents);
    assert.equal(paidBid({ ...session, metadata: params.metadata, amount_total: cents }).cents, cents);
  }
});

test("rejects malformed, out-of-range or non-string amounts", () => {
  for (const amount of [null, 1, [], "", "0.99", "-1", "1.", "1.999", "9999.01", "10000", "1e3", "1,000.00", "0xFF"]) {
    assert.throws(() => checkout({ amount }), /invalid_amount/);
  }
});

test("keeps subdomains and converts international hostnames to ASCII", () => {
  for (const [website, domain] of [["www.Velo.ch", "velo.ch"], ["http://Shop.Velo.ch", "shop.velo.ch"], ["https://bücher.ch/", "xn--bcher-kva.ch"]]) {
    const params = checkout({ website });
    assert.equal(params.metadata.domain, domain);
    assert.equal(paidBid({ ...session, metadata: params.metadata }).domain, domain);
  }
});

test("blocks credentials, ports, IPs, nonpublic domains and malformed URLs", () => {
  for (const website of [
    null, "", "localhost", "https://a.local", "a.test", "a.home.arpa", "a.internal",
    "ftp://velo.ch", "file:///velo.ch", "javascript:alert(1)", "//velo.ch", "https:///velo.ch",
    "https://a:b@velo.ch/", "https://@velo.ch", "https://velo.ch:443", "http://velo.ch:80",
    "velo.ch:1234", "127.0.0.1", "127.1", "0x7f000001", "https://[::1]", "a..ch", "-bad.ch",
    "a_.ch", "velo.ch\\@elsewhere.ch", "bad\nname.ch", "a".repeat(64) + ".ch",
  ]) assert.throws(() => checkout({ website }), /invalid_website/, String(website));
});

test("validates name length, request shape, locale, board and UUID v4", () => {
  assert.equal(checkout({ name: "é".repeat(80) }).metadata.company.length, 80);
  for (const value of [null, false, [], ""]) assert.throws(() => buildCheckout(value, product), TypeError);
  for (const changes of [
    { name: " " }, { name: "a".repeat(81) }, { name: "x\nY" }, { name: 2 },
    { lang: "EN" }, { lang: "auto" }, { lang: "fr&board=GB" }, { lang: ["ro"] }, { lang: null },
    { board: "ch" }, { board: "XX" }, { board: null },
    { requestId: requestId.replace("4095", "1095") }, { requestId: requestId.replace("b35c", "735c") },
  ]) assert.throws(() => checkout(changes), TypeError);
});

test("extracts only public bid fields and identifiers from a paid session", () => {
  assert.deepEqual(paidBid({ ...session, customer_details: { email: "ignore@velo.ch" } }), {
    session_id: session.id, company: "Vélo Zürich", domain: "velo.ch",
    board: "CH", cents: 1209, request_id: requestId,
  });
});

test("ignores unrelated, unpaid, incomplete or inconsistent sessions", () => {
  for (const value of [null, false, {}, []]) assert.equal(paidBid(value), null);
  for (const fields of [
    { id: "pi_wrong" }, { object: "payment_intent" }, { payment_status: "unpaid" },
    { payment_status: "no_payment_required" }, { status: "open" }, { mode: "subscription" },
    { currency: "eur" }, { amount_total: 1208 }, { amount_total: "1209" },
    { metadata: null }, { client_reference_id: "other" },
  ]) assert.equal(paidBid({ ...session, ...fields }), null);
  for (const changes of [
    { flow: "other" }, { board: "XX" }, { company: "" }, { domain: "www.velo.ch" },
    { domain: "velo.ch/path" }, { cents: "01209" }, { cents: 1209 }, { request_id: "other" },
  ]) assert.equal(paidBid({ ...session, metadata: { ...metadata, ...changes } }), null);
  for (const cents of [99, 999901, 1209.1]) {
    assert.equal(paidBid({ ...session, amount_total: cents, metadata: { ...metadata, cents: String(cents) } }), null);
  }
});
