// TopTen.one's language remains in the return URLs even when Checkout uses the browser locale.
// https://docs.stripe.com/api/checkout/sessions/create#create_checkout_session-locale
const native = [
  "en", "it", "ro", "es", "fr", "de", "pt", "zh", "ja", "ko", "ru", "ms", "vi", "th", "id", "tr",
  "bg", "cs", "hr", "da", "et", "fi", "el", "lv", "lt", "hu", "mt", "nl", "pl", "sk", "sl", "sv",
] as const;
const fallback = ["ar", "hi", "sw", "bn", "ur", "ga"] as const;

export function checkoutLanguage(value: unknown) {
  const locale = native.find(code => code === value);
  const lang = locale ?? fallback.find(code => code === value);
  if (!lang) throw new TypeError("invalid_lang");
  return { lang, locale: locale ?? "auto" } as const;
}
