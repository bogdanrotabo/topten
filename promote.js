(() => {
  "use strict";
  const API = "https://iezclmijwrtjibgflfqj.supabase.co/functions/v1/topten-promote";
  const LOGO = "https://tt-one-site-preview.bogdan-tanase-ch.workers.dev/logo";
  const bar = $("promotion"), dialog = $("promoteDialog");
  const t = ui;
  const price = () => t("$9.99/month", "9,99 USD/lună");
  const planText = () => t("A promotion subscription is required to offer vouchers. It includes your business in the scrolling strip. One subscription covers all offers on your website.",
    "Pentru a oferi vouchere ai nevoie de un abonament de promovare. Firma apare în banda derulantă. Un singur abonament acoperă toate ofertele site-ului tău.");
  const billingConsent = () => t("I agree to an automatic charge of USD 9.99 every month, including applicable taxes, until I cancel.",
    "Accept plata automată prin Stripe de 9,99 USD pe lună, cu taxele aplicabile incluse, până când anulez abonamentul.");
  const subscribeLabel = () => t("Subscribe via Stripe · ", "Abonează-te · ") + price();
  const line = el("div", null, "promo-line");
  const start = el("button"), pause = el("button"), status = el("p");
  const viewport = el("div", null, "promo-window"), track = el("div", null, "promo-track");
  const group = el("div", null, "promo-group"), copies = el("div", null, "promo-group");
  start.id = "promoteButton";
  pause.id = "promoPause";
  status.id = "promoStatus";
  status.setAttribute("role", "status");
  copies.setAttribute("aria-hidden", "true");
  track.append(group, copies);
  viewport.append(track);
  line.append(start, viewport, pause);
  bar.append(line, status);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const logos = new Map();
  let businesses = [], available = null, portal = "", paused = false, animation;
  let language, currentBoard, generation = 0, retry, payment = params.get("promotion");
  const receipt = params.get("promo_session") || "";
  const messages = () => ({
    cancelled: t("Checkout cancelled. No subscription started.", "Plata a fost anulată. Abonamentul nu a început."),
    pending: t("Waiting for Stripe to confirm. Please don’t pay again.", "Așteptăm confirmarea Stripe. Nu plăti din nou."),
    delayed: t("Confirmation is still pending. Check your Stripe receipt before trying again.",
      "Plata încă nu este confirmată. Verifică chitanța Stripe înainte de a încerca din nou."),
    confirmed: t("Subscription confirmed. Your business is now in the promotion strip.",
      "Abonament confirmat. Firma ta apare acum în banda de promovare."),
    invalid_website: t("Enter a valid business website.", "Introdu un site valid al firmei."),
    invalid_name: t("Enter the company name.", "Introdu numele firmei."),
    invalid_country: t("Select the company’s country.", "Alege țara firmei."),
    already_active: t("This website already has an active subscription.", "Acest site are deja un abonament activ."),
    not_ready: t("Subscriptions are not available yet.", "Abonamentele nu sunt disponibile încă."),
    checkout_unavailable: t("Couldn’t open Stripe. Please try again.", "Nu am putut deschide Stripe. Încearcă din nou.")
  });
  function showStatus() {
    status.textContent = messages()[payment] || "";
    status.hidden = !status.textContent;
  }
  async function checkout(data) {
    if (payment === "pending" || payment === "delayed") throw Error(payment);
    const result = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({...data, lang}), signal: AbortSignal.timeout(22000) });
    const response = await result.json();
    if (!result.ok || !/^https:\/\/checkout\.stripe\.com\//.test(response.url)) {
      throw Error(response.error === "already_active" ? "already_active" : "checkout_unavailable");
    }
    return response.url;
  }
  const issuerReturn = "tt-issuer-return";
  function resumeIssuer() {
    if (!["confirmed","cancelled"].includes(payment)) return;
    try {
      if (!sessionStorage.getItem(issuerReturn)) return;
      sessionStorage.removeItem(issuerReturn);
    } catch { return; }
    window.ttBusiness.open("business");
  }
  window.ttPromotion = {
    price, planText, billingConsent, subscribeLabel, messages, portal: () => portal,
    async subscribe(data, panel) {
      const url = await checkout(data);
      if (!panel.isConnected) return;
      try { sessionStorage.setItem(issuerReturn,"1"); } catch {}
      location.assign(url);
    }
  };

  // Only fetch a mark when the company approaches the visible part of the strip.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const mark = entry.target, domain = mark.dataset.logo;
      observer.unobserve(mark);
      if (!logos.has(domain)) {
        const image = fetch(LOGO + "?" + new URLSearchParams({board,domain}), {
          credentials: "omit", signal: AbortSignal.timeout(8000)
        }).then(r => r.ok ? r.json() : null).then(data => data?.image).catch(() => "");
        logos.set(domain, image);
      }
      logos.get(domain).then(src => {
        if (!/^data:image\/(png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,/i.test(src)) return;
        const img = new Image();
        img.alt = "";
        img.onload = () => { if (mark.isConnected) mark.replaceChildren(img); };
        img.src = src;
      });
    }
  }, { root: viewport, rootMargin: "0px 120px" });

  function item(business, names) {
    const { company, country, domain } = business || { company: "TopTen.one", country: "CH" };
    const link = el(domain ? "a" : "button", null, "promo-link");
    if (domain) {
      link.href = "https://" + domain + "/";
      link.target = "_blank";
      link.rel = "noopener noreferrer sponsored nofollow";
      link.title = domain;
    }
    let flag;
    if (country === "GLOBAL") {
      flag = el("span", null, "promo-flag");
      flag.setAttribute("role", "img");
      flag.setAttribute("aria-label", tr("world"));
      flag.append($("world").querySelector("svg").cloneNode(true));
    } else {
      flag = el("img", null, "promo-flag");
      flag.src = "/flags/" + country.toLowerCase() + ".svg";
      flag.alt = names.of(country);
    }
    const mark = el("span", Array.from(company)[0].toUpperCase(), "promo-mark");
    mark.setAttribute("aria-hidden", "true");
    if (domain) mark.dataset.logo = domain;
    else mark.replaceChildren(Object.assign(new Image(), { src: "/mark.svg?v=2", alt: "" }));
    link.append(flag, mark, el("bdi", company));
    if (!domain) link.append(el("span", t("Your business could be here", "Aici poate apărea firma ta"), "promo-invite"));
    return link;
  }
  function playback() {
    if (!animation) return;
    if (paused || viewport.matches(":hover, :focus-within") || document.hidden) animation.pause();
    else animation.play();
  }
  function pauseLabel() {
    const text = paused ? t("Resume scrolling", "Reia derularea") : t("Pause scrolling", "Oprește derularea");
    pause.title = text;
    pause.setAttribute("aria-label", text);
    pause.setAttribute("aria-pressed", String(paused));
  }
  function loop() {
    animation?.cancel();
    animation = null;
    copies.querySelectorAll("[data-logo]").forEach(mark => observer.unobserve(mark));
    copies.replaceChildren();
    pause.hidden = motion.matches;
    const width = group.getBoundingClientRect().width;
    if (!width || !viewport.clientWidth || motion.matches) return;
    // Add just enough of the beginning to cover the window at the loop boundary.
    let extra = 0, index = 0;
    while (extra < viewport.clientWidth + 1) {
      const source = group.children[index++ % group.children.length];
      const copy = source.cloneNode(true);
      copy.tabIndex = -1;
      copies.append(copy);
      extra += Math.max(1, source.getBoundingClientRect().width);
      const mark = copy.querySelector("[data-logo]");
      if (mark && !mark.firstElementChild) observer.observe(mark);
    }
    animation = track.animate([{ transform: "translateX(0)" }, { transform: "translateX(-" + width + "px)" }],
      { duration: Math.max(6000, width * 28), iterations: Infinity, easing: "linear" });
    playback();
  }
  function render() {
    observer.disconnect();
    const names = regionNames();
    group.replaceChildren(...(businesses.length ? businesses : [null]).map(b => item(b, names)));
    group.querySelectorAll("[data-logo]").forEach(mark => observer.observe(mark));
    loop();
  }
  const size = new ResizeObserver(loop);
  size.observe(viewport);
  size.observe(group);
  motion.addEventListener("change", loop);
  pause.onclick = () => { paused = !paused; pauseLabel(); playback(); };
  document.addEventListener("visibilitychange", playback);
  viewport.onpointerenter = viewport.onpointerleave = playback;
  viewport.onfocusin = e => {
    playback();
    if (e.target.matches(":focus-visible") && animation) {
      animation.currentTime = 0;
      e.target.scrollIntoView({ inline: "center", block: "nearest" });
    }
  };
  viewport.onfocusout = () => requestAnimationFrame(() => {
    if (!viewport.matches(":focus-within") && animation) viewport.scrollLeft = 0;
    playback();
  });
  window.translatePromotion = () => {
    const switched = currentBoard !== board;
    if (!switched && language === lang) return;
    language = lang;
    if (switched) {
      currentBoard = board;
      businesses = [];
      logos.clear();
      load();
    }
    bar.setAttribute("aria-label", t("Sponsored businesses", "Firme promovate"));
    start.replaceChildren(el("strong", t("Promote me", "Promovează-mă")), el("span", price()));
    $("issuerHelp").textContent = price() + " · " + planText();
    showStatus();
    pauseLabel();
    render();
  };

  function refreshForm() {
    if (!dialog.open) return;
    $("promotePay").disabled = available !== true || payment === "pending" || $("promoteForm").inert;
    const manage = $("promoManage");
    manage.hidden = !portal;
    if (portal) manage.href = portal;
    const error = $("promoteError");
    if (available === false) error.textContent = messages().not_ready;
    else if (payment === "pending") error.textContent = messages().pending;
    else if (error.textContent === messages().pending) error.textContent = "";
  }
  function open() {
    if (dialog.open) return;
    const close = el("button", "×", "x");
    close.setAttribute("aria-label", t("Close", "Închide"));
    close.onclick = () => dialog.close();
    const title = el("h2", t("Promote me", "Promovează-mă"));
    title.id = "promoteTitle";
    const intro = el("p", t("Show your business in the scrolling strip across all countries. This subscription is separate from ranking bids.",
      "Afișează firma în banda derulantă din toate țările. Abonamentul este separat de licitațiile pentru clasament."));
    const form = el("form");
    form.id = "promoteForm";
    function field(text, name, options, tag = "input") {
      const label = el("label", text);
      const input = Object.assign(el(tag), { name, required: true }, options);
      label.append(input);
      form.append(label);
      return input;
    }
    const company = field(t("Business name", "Numele firmei"), "company", { maxLength: 80, autocomplete: "organization" });
    const website = field(t("Business website", "Site-ul firmei"), "website", { maxLength: 300, placeholder: "alpen.ch", inputMode: "url", autocomplete: "url" });
    const country = field(t("Business country", "Țara firmei"), "country", {}, "select");
    const names = regionNames();
    country.add(new Option(t("Choose a country", "Alege o țară"), ""));
    for (const c of [...codes].sort((a,b) => names.of(a).localeCompare(names.of(b), lang))) country.add(new Option(names.of(c), c));
    country.value = board === "GLOBAL" ? "" : board;
    form.append(el("small", t("We automatically use your website logo or company initial and the flag of the country you select.",
      "Preluăm automat sigla site-ului sau inițiala firmei și afișăm steagul țării alese.")));
    const consent = el("label", null, "promo-consent");
    consent.append(Object.assign(el("input"), { type: "checkbox", name: "consent", required: true, autocomplete: "off" }),
      el("span", billingConsent()));
    const pay = el("button", subscribeLabel(), "action");
    pay.id = "promotePay";
    pay.type = "submit";
    const error = el("p");
    error.id = "promoteError";
    error.setAttribute("role", "alert");
    const manage = el("a", t("Manage or cancel subscription", "Gestionează sau anulează abonamentul"));
    manage.id = "promoManage";
    manage.target = "_blank";
    manage.rel = "noopener noreferrer";
    form.append(consent, error, pay, manage);
    dialog.replaceChildren(close, title, intro, form);
    dialog.showModal();
    refreshForm();
    company.focus();
    let requestId = crypto.randomUUID();
    form.oninput = () => { requestId = crypto.randomUUID(); error.textContent = ""; refreshForm(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (pay.disabled || !form.elements.consent.checked) return;
      const data = { website: website.value.trim(), company: company.value.trim(), country: country.value, lang, requestId, consent: true };
      pay.disabled = form.inert = true;
      error.textContent = "";
      try {
        const url = await checkout(data);
        if (dialog.open && form.isConnected) location.assign(url);
      } catch (err) { error.textContent = messages()[err.message] || messages().checkout_unavailable; }
      finally { form.inert = false; refreshForm(); }
    };
  }
  start.onclick = open;
  track.onclick = event => { if (event.target.closest("button")) open(); };
  async function load(attempt = 0) {
    clearTimeout(retry);
    const request = ++generation;
    const url = new URL(API);
    url.searchParams.set("board", board);
    if (payment === "pending") url.searchParams.set("session_id", receipt);
    try {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (request !== generation) return;
      available = data.ready === true;
      portal = /^https:\/\/billing\.stripe\.com\/p\/login\//.test(data.portal) ? data.portal : "";
      const next = data.businesses.filter(b => (b?.country === "GLOBAL" || codes.includes(b?.country)) && typeof b.company === "string" && b.company.trim() &&
        typeof b.domain === "string" && /^(?:[a-z0-9-]+\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/i.test(b.domain));
      if (JSON.stringify(next) !== JSON.stringify(businesses)) { businesses = next; render(); }
      if (payment === "pending" && data.confirmed === true) payment = "confirmed";
    } catch {
      if (request !== generation) return;
      if (available === null) available = false;
    }
    if (payment === "pending") {
      if (attempt < 4) retry = setTimeout(() => load(attempt + 1), 2400);
      else payment = "delayed";
    }
    showStatus();
    refreshForm();
    resumeIssuer();
  }
  if (payment === "success") payment = /^cs_(live|test)_[a-zA-Z0-9_]+$/.test(receipt) ? "pending" : "delayed";
  else if (payment !== "cancelled") payment = null;
  window.refreshPromotion = () => load();
  window.ttReady.then(() => {
    window.translatePromotion();
    if (window.initialTopTenView === "promote") open();
  });
})();
