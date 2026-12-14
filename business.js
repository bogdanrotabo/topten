(() => {
  "use strict";
  const t = ui;
  const rpc = (name, args = {}) => window.ttAuth.rpc(name, args);
  const offers = country => rpc("tt_public_offers", { p_country: country });
  const sharedDomains = new Set(["privaterelay.appleid.com","icloud.com","me.com","mac.com","gmail.com","googlemail.com","outlook.com","hotmail.com","live.com","yahoo.com","msn.com","ymail.com","aol.com","proton.me","protonmail.com","pm.me","mail.com","gmx.com","gmx.de","web.de"]);
  const pendingKey = "tt-requested-offer";
  function clearPending(id) {
    try { if (sessionStorage.getItem(pendingKey) === id) sessionStorage.removeItem(pendingKey); } catch {}
  }
  function websiteHost(input) {
    try {
      const url = new URL(/^https?:\/\//i.test(input) ? input : "https://" + input);
      if (!url.username && !url.password && url.hostname.includes(".")) return url.hostname.replace(/^www\./, "");
    } catch {}
    return "";
  }
  const box = el("dialog", null, "tt-panel");
  box.setAttribute("aria-labelledby", "tt-heading");
  document.body.append(box);
  box.onclose = () => { if (!box.open) box.replaceChildren(); };

  function button(label, action, cls = "tt-link") {
    const b = el("button", label, cls);
    b.type = action ? "button" : "submit";
    if (action) b.onclick = action;
    return b;
  }
  function field(parent, text, props, tag = "input") {
    const label = el("label", text);
    const control = Object.assign(el(tag), { required: true }, props);
    label.append(control);
    parent.append(label);
    return control;
  }
  function message(err) {
    const reason = err?.message || err;
    const errors = {
      domain_mismatch: t("Your email must match your website domain.", "E-mailul trebuie să fie pe domeniul site-ului firmei."),
      invalid_domain: t("Enter a valid business website.", "Introdu site-ul valid al firmei."),
      consent_required: t("Confirm your authority to issue these vouchers.", "Confirmă dreptul de a emite aceste vouchere."),
      invalid_offer: t("Check the offer details and try again.", "Verifică datele ofertei și încearcă din nou."),
      offer_unavailable: t("This offer is no longer available.", "Oferta nu mai este disponibilă."),
      sold_out: t("All vouchers have been claimed.", "Toate voucherele au fost alocate."),
      voucher_not_found: t("No matching voucher for this business.", "Nu am găsit acest voucher pentru firma ta."),
      already_used: t("Already redeemed. No second discount was applied.", "Voucher deja folosit. Nu se acordă o nouă reducere."),
      verified_email_required: t("Sign in with a verified email.", "Conectează-te cu o adresă de email verificată."),
      invalid_email: t("Enter a valid email address.", "Introdu o adresă de email validă."),
      business_email_required: t("Use an email on your company's own domain.", "Folosește o adresă de pe domeniul propriu al firmei."),
      rate_limit: t("Wait before requesting another link.", "Așteaptă puțin înainte să ceri alt link."),
      camera: t("No voucher detected. Try a clearer photo or type the reference.", "Nu am detectat voucherul. Încearcă o poză mai clară sau introdu seria.")
    };
    const billing = window.ttPromotion?.messages();
    if (billing && Object.hasOwn(billing, reason)) return billing[reason];
    if (reason === "subscription_required") return t("This offer is no longer available.", "Oferta nu mai este disponibilă.");
    return Object.hasOwn(errors, reason) ? errors[reason] :
      t("Couldn’t complete this request. Please try again.", "Cererea nu a putut fi finalizată. Încearcă din nou.");
  }
  function report(parent, err) {
    parent.querySelector(".tt-error")?.remove();
    const p = el("p", message(err), "tt-error");
    p.setAttribute("role", "alert");
    parent.append(p);
    p.scrollIntoView({ block: "nearest" });
  }
  async function run(b, action) {
    if (b.disabled) return;
    const parent = b.parentElement;
    parent.querySelector(".tt-error")?.remove();
    b.disabled = true;
    try { await action(); }
    catch (err) { if (parent.isConnected) report(parent, err); }
    finally { b.disabled = false; }
  }
  function submit(form, text, action) {
    const b = button(text, null, "tt-primary");
    form.append(b);
    form.onsubmit = ev => { ev.preventDefault(); return run(b, action); };
  }
  async function login(main, view, draft) {
    const business = view !== "wallet";
    if (view === "business") main.append(planNotice(false));
    const group = el("div", null, "tt-signin");
    main.append(el("p", business ?
      t("Use your official work email on your website domain. For example, lena@alpen.example for alpen.example.",
        "Folosește adresa oficială de pe domeniul firmei. De exemplu, lena@alpen.example pentru alpen.example.") :
      t("Sign in to save your vouchers. You can use your iCloud email address.",
        "Conectează-te ca să păstrezi voucherele. Poți folosi și adresa ta de iCloud.")), group);
    const snapshot = view === "business" ? application(main, "", [], draft) : () => undefined;
    const methods = await window.ttAuth.providers();
    if (!group.isConnected) return;
    for (const provider of ["google","apple"]) {
      if (!methods[provider]) continue;
      const name = provider === "google" ? "Google" : "Apple";
      const connect = button(t("Continue with ", "Continuă cu ") + name, () =>
        run(connect, () => window.ttAuth.login(provider, view, snapshot())), "tt-primary tt-" + provider);
      group.append(connect);
    }
    if (methods.email) {
      const form = el("form", null, "tt-email-form");
      if (group.childElementCount) group.append(el("span", t("or", "sau"), "tt-divider"));
      group.append(form);
      const address = field(form, business ? t("Business email", "Emailul firmei") : t("Email address", "Adresa de email"),
        {type:"email", autocomplete:"email", inputMode:"email", maxLength:254, placeholder:business ? "lena@alpen.example" : "alex@icloud.com"});
      const send = button(t("Email me a sign-in link", "Trimite-mi linkul de conectare"), null, "tt-primary tt-email-submit");
      form.append(send);
      form.onsubmit = ev => {
        ev.preventDefault();
        return run(send, async () => {
          const email = address.value.trim().toLowerCase();
          const domain = email.slice(email.lastIndexOf("@") + 1);
          const data = snapshot();
          if (!domain.includes(".")) throw Error("invalid_email");
          if (business && sharedDomains.has(domain)) throw Error("business_email_required");
          if (data?.website?.trim() && websiteHost(data.website.trim()) !== domain) throw Error("domain_mismatch");
          await window.ttAuth.login("email", view, data, email);
          const status = el("p", t("Check your inbox. Open the link in this browser on this device. Keep this tab open.",
            "Verifică mesajele primite. Deschide linkul în acest browser, pe același dispozitiv. Păstrează fila deschisă."), "tt-mail-status tt-success");
          status.setAttribute("role", "status");
          const change = button(t("Use a different address", "Folosește altă adresă"), () => {
            form.hidden = false;
            status.remove();
            change.remove();
            address.focus();
          });
          form.hidden = true;
          group.append(status, change);
        });
      };
    }
    if (!methods.email && business) {
      const contact = el("a", t("Need help signing in? Contact TopTen.one", "Probleme la conectare? Scrie echipei TopTen.one"), "tt-contact");
      contact.href = "mailto:topten.one.ch@gmail.com";
      group.append(contact);
    }
  }
  function card(item) {
    const status = {
      unpaid: t("Payment required", "Plată necesară"),
      approved: t("Approved", "Aprobată"), pending: t("In review", "În verificare"),
      rejected: t("Rejected", "Respinsă"), suspended: t("Suspended", "Suspendată"),
      active: t("Active", "Activ"), used: t("Redeemed", "Folosit"), inactive: t("Inactive", "Inactiv")
    };
    const article = el("article", null, "tt-ticket");
    const line = el("div", null, "tt-line");
    line.append(el("strong", item.company), el("span", status[item.status], "tt-state tt-" + item.status));
    article.append(line, el("small", [item.domain, item.city, item.country].filter(Boolean).join(" · ")),
      el("strong", "−" + item.percent + "% · " + item.code, "tt-discount"), el("p", item.description));
    if (item.reference) article.append(el("code", item.reference));
    if (item.used_at) article.append(el("small", t("Redeemed on ", "Folosit la ") + new Date(item.used_at).toLocaleString(lang)));
    return article;
  }
  function planNotice(active) {
    const panel = el("section", null, "tt-plan");
    panel.append(el("strong", window.ttPromotion.price()), el("p", active ?
      t("Your promotion subscription is active. All offers on this website are covered.",
        "Abonamentul de promovare este activ. Acoperă toate ofertele acestui site.") :
      window.ttPromotion.planText()));
    const portal = window.ttPromotion.portal();
    if (active && portal) {
      const link = el("a", t("Manage or cancel subscription", "Gestionează sau anulează abonamentul"));
      Object.assign(link, { href: portal, target: "_blank", rel: "noopener noreferrer" });
      panel.append(link);
    }
    return panel;
  }
  function billingBox(form) {
    const label = el("label", null, "tt-consent");
    const agree = Object.assign(el("input"), {type:"checkbox", name:"billingConsent", required:true, autocomplete:"off"});
    label.append(agree, el("span", window.ttPromotion.billingConsent()));
    form.append(label);
    return agree;
  }
  async function subscribe(main, data, requestId) {
    try {
      await window.ttPromotion.subscribe({...data, requestId, consent:true}, main);
    } catch (err) {
      if (!main.isConnected) return;
      if (err.message === "already_active") return open("business");
      throw Error(["pending","delayed"].includes(err.message) ? err.message : "checkout_unavailable");
    }
  }
  function application(main, email, list, draft, active = false) {
    const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase().replace(/^www\./, "");
    const expected = draft && websiteHost(draft.website?.trim() || "");
    if (email && (sharedDomains.has(domain) || (expected && expected !== domain))) {
      const retry = button(t("Sign in with your work email", "Conectează-te cu emailul firmei"),
        () => run(retry, async () => { await window.ttAuth.logout(); await open("business", draft); }), "tt-primary");
      main.append(el("p", message(sharedDomains.has(domain) ? "business_email_required" : "domain_mismatch"), "tt-error"), retry);
      if (draft) main.append(button(t("Discard draft", "Renunță la ciornă"), () => open("business")));
      return;
    }
    if (email) main.append(planNotice(active));
    const unpaid = item => !active && item.domain === domain && ["pending","approved"].includes(item.status);
    const saved = list.find(unpaid);
    if (saved) {
      const payment = el("form", null, "tt-resume");
      payment.append(el("strong", saved.company + " · " + domain));
      if (saved.status === "pending") payment.append(el("p",
        t("Your offer is saved. After payment, we will verify your business and your authority to issue vouchers.",
          "Oferta este salvată. După plată vom verifica firma și dreptul tău de a emite vouchere.")));
      const agree = billingBox(payment), requestId = crypto.randomUUID();
      submit(payment, window.ttPromotion.subscribeLabel(), () => {
        if (agree.checked) return subscribe(main, {company:saved.company, website:domain, country:saved.country}, requestId);
      });
      main.append(payment);
    }
    for (const item of list) {
      const article = card(unpaid(item) ? {...item, status:"unpaid"} : item);
      article.append(el("small", item.issued + " / " + item.cap + t(" vouchers issued", " vouchere emise")));
      main.append(article);
    }
    const form = el("form");
    const details = el("details");
    details.open = !list.length;
    details.append(el("summary", t("New voucher offer", "Ofertă nouă de vouchere")),
      el("p", t("TopTen.one manually reviews your business and your authority to issue vouchers before publication.",
        "TopTen.one verifică manual firma și dreptul tău de a emite vouchere înainte de publicare.")), form);
    main.append(details);
    if (email) main.append(button(t("Check a voucher", "Verifică un voucher"), () => open("scan")));
    const pair = () => { const group = el("div", null, "tt-pair"); form.append(group); return group; };
    const business = pair();
    const company = field(business, t("Company", "Numele firmei"), { maxLength: 80, autocomplete: "organization", placeholder: "Alpen Studio" });
    const website = field(business, t("Website", "Site-ul firmei"), { value: domain, placeholder: "alpen.example", maxLength: 300, inputMode: "url", autocomplete: "url" });
    const location = pair();
    const country = field(location, t("Country", "Țara"), {}, "select");
    country.add(new Option(t("Select country", "Alege țara"), ""));
    const names = regionNames();
    for (const iso of [...codes].sort((a,b) => names.of(a).localeCompare(names.of(b), lang))) country.add(new Option(names.of(iso), iso));
    country.value = board === "GLOBAL" ? "" : board;
    const city = field(location, t("City", "Oraș"), { maxLength: 80, placeholder: "Bern", autocomplete: "address-level2" });
    const desc = field(form, t("Offer and conditions", "Oferta și condițiile"), { rows: 3,
      placeholder: t("25% off selected outdoor clothing in our Bern store.", "25% reducere la articolele outdoor selectate în magazinul nostru din Bern.") }, "textarea");
    const counter = el("small", null, "tt-count");
    desc.parentElement.append(counter);
    desc.oninput = () => {
      const chars = Array.from(desc.value);
      if (chars.length > 1000) desc.value = chars.slice(0,1000).join("");
      counter.textContent = Math.min(chars.length,1000) + t(" / 1,000", " / 1.000");
    };
    desc.oninput();
    const limits = pair();
    const percent = field(limits, t("Discount (%)", "Reducere (%)"), { type: "number", min: 1, max: 100, step: 1, placeholder: "25", inputMode: "numeric" });
    const cap = field(limits, t("Voucher limit", "Număr de vouchere"), { type: "number", min: 1, max: 2147483647, step: 1, placeholder: "100", inputMode: "numeric" });
    const code = field(form, t("Offer code", "Codul ofertei"), { maxLength: 32, pattern: "[A-Z0-9_\\-]+", placeholder: "ALPEN25", autocomplete: "off" });
    code.oninput = () => { code.value = code.value.toUpperCase(); };
    const fields = { company, website, country, city, desc, percent, cap, code };
    window.addOfferPreview?.(form, fields);
    if (draft) {
      for (const [key, input] of Object.entries(fields)) input.value = draft[key] || "";
      if (!website.value) website.value = domain;
      desc.oninput();
      details.open = true;
    }
    if (!email) {
      submit(form, t("Choose how to sign in", "Alege metoda de conectare"), () => {
        const group = main.querySelector(".tt-signin");
        group.scrollIntoView({ block:"center" });
        group.querySelector("input,button")?.focus({preventScroll:true});
      });
      return () => {
        const data = Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,v.value]));
        const edited = Object.keys(data).some(k => k !== "country" && data[k]);
        return edited || data.country !== (board === "GLOBAL" ? "" : board) ? data : undefined;
      };
    }
    const label = el("label", null, "tt-consent");
    const consent = Object.assign(el("input"), { type: "checkbox", required: true, autocomplete: "off" });
    const terms = el("span");
    label.append(consent, terms);
    form.append(label);
    function updateConsent() {
      consent.checked = false;
      const offer = [company.value.trim(), code.value, percent.value && percent.value + "%"].filter(Boolean).join(" · ");
      terms.textContent = t("I represent this business and authorize TopTen.one to issue up to " + (cap.value || "the specified number of") + " vouchers for this offer",
        "Reprezint firma și autorizez TopTen.one să emită " + (cap.value ? "cel mult " + cap.value + " vouchere" : "numărul specificat de vouchere") + " pentru această ofertă") + (offer ? " (" + offer + ")" : "") + ".";
    }
    const billing = active ? null : billingBox(form);
    form.oninput = e => {
      if (e.target !== consent && e.target !== billing) {
        updateConsent();
        if (billing) billing.checked = false;
      }
    };
    updateConsent();
    submit(form, active ? t("Submit for review", "Trimite pentru verificare") : window.ttPromotion.subscribeLabel(), async () => {
      if (billing && !billing.checked) return;
      const host = websiteHost(website.value.trim());
      if (!host) throw Error("invalid_domain");
      if (host !== domain) throw Error("domain_mismatch");
      const data = { p_company: company.value.trim(), p_domain: host, p_city: city.value.trim(), p_country: country.value,
        p_description: desc.value, p_code: code.value, p_cap: cap.valueAsNumber, p_percent: percent.valueAsNumber, p_consent: consent.checked };
      if (!data.p_company || !data.p_city || !data.p_description.trim()) throw Error("invalid_offer");
      await rpc("tt_submit_offer", data);
      if (!main.isConnected || window.ttAuth.user() !== email) return;
      if (billing) {
        try {
          await subscribe(main, {company:data.p_company,website:host,country:data.p_country}, crypto.randomUUID());
        } catch (err) {
          await open("business");
          const target = box.querySelector(".tt-resume");
          if (target) report(target, err);
        }
        return;
      }
      if (main.isConnected) await show("business", null, t("Offer submitted for manual review.", "Oferta a fost trimisă pentru verificare manuală."));
    });
  }
  function wallet(main, list) {
    if (!list.length) main.append(el("p", t("Claim an offer to add your first voucher here.", "Alege o ofertă pentru a primi primul voucher.")));
    for (const ticket of list) {
      const article = card(ticket);
      if (ticket.status === "active") {
        const qr = el("div", null, "tt-qr");
        article.append(qr, el("small", t("Show this QR or your unique reference at checkout.", "Arată codul QR sau seria unică la casă.")));
        main.append(article);
        try { window.drawTicket(qr, ticket.token); } catch { qr.remove(); }
      } else main.append(article);
    }
    main.append(button(t("Refresh wallet", "Actualizează portofelul"), () => open("wallet")));
  }
  function scan(main) {
    const form = el("form");
    const result = el("section");
    result.setAttribute("aria-live", "polite");
    main.append(el("p", t("Use the account that submitted the approved offer. Check the voucher before accepting it.",
      "Folosește contul care a trimis oferta aprobată. Verifică voucherul înainte de a-l accepta.")), form, result);
    const token = field(form, t("Voucher reference or token", "Seria sau identificatorul voucherului"), { autocomplete: "off", maxLength: 40, placeholder: "A71C63E2F905B428" });
    token.oninput = () => { result.replaceChildren(); form.querySelector(".tt-error")?.remove(); };
    const check = (value, redeem) => rpc("tt_check", { p_token: value, p_redeem: redeem });
    submit(form, t("Check voucher", "Verifică voucherul"), async () => {
      result.replaceChildren();
      const value = token.value.trim();
      const ticket = await check(value, false);
      if (value !== token.value.trim() || !main.isConnected) return;
      const article = card(ticket);
      result.append(article);
      if (ticket.status !== "active") return result.scrollIntoView({block: "start"});
      const redeem = button(t("Confirm redemption", "Confirmă folosirea"), () => run(redeem, async () => {
        form.inert = true;
        try {
          const used = await check(value, true);
          result.replaceChildren(el("p", t("Voucher redeemed.", "Voucher folosit."), "tt-success"), card(used));
          if (main.isConnected) result.scrollIntoView({block: "start"});
        } catch (err) {
          result.replaceChildren();
          report(result, err);
        } finally { form.inert = false; }
      }), "tt-primary");
      article.append(redeem);
      result.scrollIntoView({block: "end"});
    });
    if (!window.jsQR) return;
    const photo = field(form, t("Scan from a QR photo", "Scanează o poză cu codul QR"),
      { type: "file", accept: "image/*", required: false });
    photo.setAttribute("capture", "environment");
    photo.onchange = () => run(photo, async () => {
      const file = photo.files[0];
      if (!file) return;
      token.value = "";
      result.replaceChildren();
      let picture;
      try {
        picture = await createImageBitmap(file);
        const ratio = Math.min(1, 1600 / Math.max(picture.width, picture.height));
        const canvas = el("canvas");
        const w = canvas.width = Math.round(picture.width * ratio);
        const h = canvas.height = Math.round(picture.height * ratio);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(picture, 0, 0, w, h);
        const hit = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
        if (!hit || !/^(?:[a-f0-9]{16}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(hit.data)) throw Error("camera");
        if (!main.isConnected || token.value) return;
        token.value = hit.data;
        form.requestSubmit();
      } catch { throw Error("camera"); }
      finally { picture?.close(); photo.value = ""; }
    });
  }
  async function show(view, offerId, notice, draft) {
    const headings = { business: t("Business offers", "Ofertele firmei"), wallet: t("My vouchers", "Voucherele mele"), scan: t("Check a voucher", "Verifică un voucher") };
    const header = el("div", null, "tt-head");
    const title = el("h2", headings[view]);
    title.id = "tt-heading";
    const close = button("×", () => box.close(), "x");
    close.setAttribute("aria-label", t("Close", "Închide"));
    header.append(el("strong", "TopTen.one"), title, close);
    const main = el("div", null, "tt-content");
    box.replaceChildren(header, main);
    if (!box.open) box.showModal();
    box.scrollTop = 0;
    if (view === "wallet") {
      const demo = button(t("Example vouchers", "Exemple de vouchere"), () => { box.close(); window.ttDemoWallet(); }, "tt-link tt-demo");
      box.append(demo);
    }
    const loading = el("p", t("Loading…", "Se încarcă…"));
    main.append(loading);
    await window.ttAuth.ready;
    loading.remove();
    if (!main.isConnected || !box.open) return;
    const email = window.ttAuth.user();
    if (!email) {
      if (offerId) try { sessionStorage.setItem(pendingKey, offerId); } catch {}
      return login(main, view, draft);
    }
    const account = el("div", null, "tt-line");
    const logout = button(t("Sign out", "Deconectare"), () => run(logout, async () => {
      await window.ttAuth.logout();
      if (main.isConnected) await open(view);
    }));
    account.append(el("small", email), logout);
    main.append(account);
    if (notice) main.append(el("p", notice, "tt-success"));
    if (view === "scan") return scan(main);
    main.append(loading);
    try {
      if (view === "business") {
        const [list, active] = await Promise.all([rpc("tt_my_offers"),rpc("tt_issuer_subscribed")]);
        if (main.isConnected && window.ttAuth.user() === email) application(main, email, list, draft, active === true);
      } else if (offerId) {
        const ticket = await rpc("tt_claim", { p_offer: offerId });
        clearPending(offerId);
        // A failed background refresh must not make a successful claim look unsuccessful.
        Promise.resolve().then(() => window.onTopTenClaim?.(ticket)).catch(() => {});
        if (main.isConnected) wallet(main, [ticket]);
      } else {
        const list = await rpc("tt_wallet");
        if (!main.isConnected) return;
        wallet(main, list);
        let pending;
        try { pending = sessionStorage.getItem(pendingKey); } catch {}
        if (pending && list.some(ticket => ticket.offer_id === pending)) clearPending(pending);
        else if (pending) {
          const item = (await offers("GLOBAL")).find(o => o.id === pending);
          if (item && main.isConnected) {
            const article = card(item);
            article.append(button(t("Claim voucher", "Obține voucherul"), () => claim(item.id), "tt-primary"));
            account.after(article);
          } else if (!item && main.isConnected) {
            clearPending(pending);
            report(main, "offer_unavailable");
          }
        }
      }
    } catch (err) {
      if (offerId && ["offer_unavailable", "sold_out"].includes(err?.message || err)) clearPending(offerId);
      if (main.isConnected) {
        report(main, err);
        main.append(button(t("Refresh", "Actualizează"), () => open(view, window.ttAuth.user() === email ? draft : undefined)));
      }
    } finally { loading.remove(); }
  }
  const open = (view, draft) => show(view, null, null, draft);
  const claim = offerId => show("wallet", offerId);
  window.ttBusiness = { open, offers, claim };
})();
