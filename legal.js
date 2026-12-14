"use strict";
(() => {
  const locale = window.TTLocale;
  const picker = document.getElementById("lang");
  const home = document.getElementById("home");
  const main = document.querySelector("main");
  const name = document.body.dataset.page;
  const file = name + ".html";
  const originals = {
    en: main.querySelector('[lang="en"]'),
    ro: main.querySelector('[lang="ro"]'),
  };
  let sequence = 0;

  picker.replaceChildren();
  for (const [code, label] of Object.entries(locale.languages)) {
    const option = new Option(label, code);
    option.lang = code;
    option.dir = locale.direction(code);
    picker.add(option);
  }

  // Each translated paragraph alternates plain text with labels for its original
  // strong/link elements. Only the trusted English template supplies tags and URLs.
  function translated(code, strings) {
    const article = originals.en.cloneNode(true);
    article.lang = code;
    const blocks = article.querySelectorAll("h1,h2,p,footer a");
    if (!Array.isArray(strings) || strings.length !== blocks.length) throw Error("invalid_translation");
    blocks.forEach((block, index) => {
      const parts = Array.isArray(strings[index]) ? strings[index] : [strings[index]];
      const children = [...block.children];
      if (parts.length !== 2 * children.length + 1 || parts.some(part => typeof part !== "string")) {
        throw Error("invalid_translation");
      }
      block.replaceChildren(...parts.map((text, i) => {
        if (i % 2 === 0) return text;
        const child = children[(i - 1) / 2];
        if (!child.matches('a[href^="mailto:"]')) child.textContent = text;
        return child;
      }));
    });
    const back = article.querySelector("footer a");
    back.prepend(locale.direction(code) === "rtl" ? "→ " : "← ");
    return article;
  }

  async function show(code, manual = false) {
    if (!Object.hasOwn(locale.languages, code)) return;
    if (manual) {
      locale.save(code);
      location.assign(locale.path(code,file));
      return;
    }
    if (main.hasAttribute("data-localized")) {
      if (code !== document.documentElement.lang) location.replace(locale.path(code,file));
      return;
    }
    const request = ++sequence;
    let article = originals[code];
    let label = code === "ro" ? "Limbă" : "Language";
    if (!article) {
      try {
        const response = await fetch("/legal/" + code + ".json?v=5");
        if (!response.ok) throw Error("unavailable");
        const copy = await response.json();
        article = translated(code, copy[name]);
        label = copy.language;
      } catch {
        if (request === sequence) picker.value = document.documentElement.lang;
        return;
      }
    }
    if (request !== sequence) return;
    main.querySelector("article[data-translated]")?.remove();
    if (!originals[code]) {
      article.dataset.translated = "";
      main.append(article);
    }
    for (const page of main.children) page.hidden = page !== article;
    document.documentElement.lang = code;
    document.documentElement.dir = locale.direction(code);
    locale.metadata(locale.path(locale.requested(),file),article.querySelector("h1").textContent+" · TopTen.one",TTSeo[code][name]);
    picker.value = code;
    picker.setAttribute("aria-label", label);
    picker.parentElement.setAttribute("aria-label", label);
    for (const link of [home, ...article.querySelectorAll("footer a")]) {
      link.href = locale.path(code,link.pathname.split("/").pop());
    }
    if (locale.requested()) history.replaceState(null, "", locale.path(code,file));
  }

  picker.onchange = () => show(picker.value, true);
  picker.value = document.documentElement.lang;
  locale.initial().then(code => { if (!sequence) show(code); });
})();
