"use strict";
window.TTLocale = (() => {
  const languages = {"en":"English","it":"Italiano","ro":"Română","es":"Español","fr":"Français","de":"Deutsch","pt":"Português","zh":"中文","ar":"العربية","ja":"日本語","ko":"한국어","ru":"Русский","ms":"Bahasa Melayu","hi":"हिन्दी","sw":"Kiswahili","vi":"Tiếng Việt","th":"ไทย","id":"Bahasa Indonesia","tr":"Türkçe","bn":"বাংলা","ur":"اردو","bg":"Български","cs":"Čeština","hr":"Hrvatski","da":"Dansk","et":"Eesti","fi":"Suomi","el":"Ελληνικά","ga":"Gaeilge","lv":"Latviešu","lt":"Lietuvių","hu":"Magyar","mt":"Malti","nl":"Nederlands","pl":"Polski","sk":"Slovenčina","sl":"Slovenščina","sv":"Svenska"};
  const regions = {"CH":["de","fr","it"],"LI":["de"],"DE":["de"],"AT":["de"],"LU":["fr","de"],"BE":["nl","fr","de"],"NL":["nl"],"FR":["fr"],"MC":["fr"],"IT":["it"],"SM":["it"],"VA":["it"],"ES":["es"],"AD":["es","fr"],"PT":["pt"],"GB":["en"],"IE":["en","ga"],"MT":["mt","en"],"GI":["en","es"],"IM":["en"],"JE":["en"],"GG":["en"],"RO":["ro"],"MD":["ro","ru"],"BG":["bg"],"GR":["el"],"CY":["el","tr"],"HR":["hr"],"BA":["hr"],"SI":["sl"],"HU":["hu"],"CZ":["cs"],"SK":["sk"],"PL":["pl"],"LT":["lt"],"LV":["lv"],"EE":["et"],"FI":["fi","sv"],"AX":["sv"],"SE":["sv"],"DK":["da"],"FO":["da"],"GL":["da"],"RU":["ru"],"BY":["ru"],"KZ":["ru"],"KG":["ru"],"TR":["tr"],"US":["en","es"],"CA":["en","fr"],"AU":["en"],"NZ":["en"],"MX":["es"],"GT":["es"],"SV":["es"],"HN":["es"],"NI":["es"],"CR":["es"],"PA":["es"],"CU":["es"],"DO":["es"],"PR":["es","en"],"CO":["es"],"VE":["es"],"EC":["es"],"PE":["es"],"BO":["es"],"PY":["es"],"UY":["es"],"AR":["es"],"CL":["es"],"BR":["pt"],"SR":["nl"],"AW":["nl"],"CW":["nl"],"SX":["nl","en"],"BQ":["nl"],"BZ":["en","es"],"GY":["en"],"JM":["en"],"TT":["en"],"BB":["en"],"BS":["en"],"BM":["en"],"KY":["en"],"AG":["en"],"DM":["en"],"GD":["en"],"KN":["en"],"LC":["en"],"VC":["en"],"VG":["en"],"VI":["en"],"AI":["en"],"TC":["en"],"MS":["en"],"FK":["en"],"HT":["fr"],"GP":["fr"],"MQ":["fr"],"GF":["fr"],"BL":["fr"],"MF":["fr"],"PM":["fr"],"RE":["fr"],"YT":["fr"],"NC":["fr"],"PF":["fr"],"WF":["fr"],"SA":["ar"],"AE":["ar","en"],"QA":["ar"],"KW":["ar"],"BH":["ar"],"OM":["ar"],"YE":["ar"],"IQ":["ar"],"JO":["ar"],"LB":["ar","fr"],"SY":["ar"],"PS":["ar"],"EG":["ar"],"LY":["ar"],"TN":["ar","fr"],"DZ":["ar","fr"],"MA":["ar","fr"],"MR":["ar","fr"],"SD":["ar"],"TD":["fr","ar"],"DJ":["fr","ar"],"KM":["fr","ar"],"CN":["zh"],"TW":["zh"],"HK":["zh","en"],"MO":["zh","pt"],"JP":["ja"],"KR":["ko"],"KP":["ko"],"VN":["vi"],"TH":["th"],"ID":["id"],"MY":["ms","en","zh"],"BN":["ms","en"],"SG":["en","zh","ms"],"PH":["en"],"IN":["hi","en","bn","ur"],"BD":["bn"],"PK":["ur","en"],"TL":["pt"],"PG":["en"],"FJ":["en","hi"],"GU":["en"],"SB":["en"],"VU":["en","fr"],"KE":["sw","en"],"TZ":["sw","en"],"UG":["en","sw"],"RW":["en","fr","sw"],"BI":["fr","sw"],"CD":["fr","sw"],"CG":["fr"],"CF":["fr"],"CM":["fr","en"],"GA":["fr"],"GN":["fr"],"CI":["fr"],"SN":["fr"],"ML":["fr"],"NE":["fr"],"BF":["fr"],"BJ":["fr"],"TG":["fr"],"MG":["fr"],"SC":["en","fr"],"MU":["en","fr"],"GQ":["es","fr","pt"],"AO":["pt"],"MZ":["pt"],"CV":["pt"],"GW":["pt"],"ST":["pt"],"NG":["en"],"GH":["en"],"SL":["en"],"LR":["en"],"GM":["en"],"ZA":["en"],"ZW":["en"],"ZM":["en"],"MW":["en"],"BW":["en"],"NA":["en"],"LS":["en"],"SZ":["en"],"SS":["en"]};
  const valid = code => typeof code === "string" && Object.hasOwn(languages,code);
  const direction = code => code === "ar" || code === "ur" ? "rtl" : "ltr";
  function save(code) {
    try {
      if (valid(code)) localStorage.setItem("tt-lang",code);
      else localStorage.removeItem("tt-lang");
    } catch {}
  }
  // Cloudflare reports the country of this connection on the site's own origin.
  // Read only the two-letter location. Never persist an automatic language.
  async function detect() {
    const browser = [...(navigator.languages || []),navigator.language]
      .map(tag => tag?.split("-")[0].toLowerCase()).filter(valid);
    try {
      const response = await fetch("/cdn-cgi/trace", {
        credentials:"omit", cache:"no-store", signal:AbortSignal.timeout(1600)
      });
      const country = response.ok && (await response.text()).match(/^loc=([A-Z]{2})\s*$/m)?.[1];
      const local = regions[country];
      if (local) return browser.find(code => local.includes(code)) || local[0];
    } catch {}
    return browser[0] || "en";
  }
  function requested() {
    const query = new URLSearchParams(location.search).get("lang");
    if (valid(query)) return query;
    const code = location.pathname.split("/")[1];
    return valid(code) ? code : "";
  }
  function path(code, file = "") {
    return (valid(code) ? "/" + code + "/" : "/") + file;
  }
  function metadata(pathname, title, description) {
    const canonical = "https://topten.one" + pathname;
    document.title = title;
    document.querySelector('link[rel="canonical"]').href = canonical;
    document.querySelector('meta[property="og:url"]').content = canonical;
    for (const tag of document.querySelectorAll('meta[property="og:title"], meta[name="twitter:title"]')) tag.content = title;
    for (const tag of document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]')) tag.content = description;
  }
  async function initial() {
    if (requested()) return requested();
    try {
      const chosen = localStorage.getItem("tt-lang");
      if (valid(chosen)) return chosen;
    } catch {}
    return detect();
  }
  return {languages,valid,direction,initial,detect,save,requested,path,metadata};
})();
