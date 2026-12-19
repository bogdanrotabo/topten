// Render the public language variants for GitHub Pages. All requests stay offline.
// Reuse the site's translation code. Only copy public labels, never application state.
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require(require.resolve("playwright",{paths:[__dirname, path.join(process.env.APPDATA || "", "npm")]}));
const root = path.resolve(__dirname,"..");
const origin = "https://topten.one";
const pages = ["index.html","terms.html","privacy.html"];
const source = Object.fromEntries(pages.map(name => [name,fs.readFileSync(path.join(root,name),"utf8")]));
const url = (code,name) => origin + (code ? "/" + code : "") + "/" + (name==="index.html" ? "" : name);
async function render(page,name,code) {
  await page.goto(url("",name)+"?lang="+code);
  if(name==="index.html") await page.evaluate(()=>window.ttReady);
  else await page.waitForFunction(code=>document.querySelector("main article:not([hidden])")?.lang===code &&
      document.documentElement.dir && document.documentElement.lang===code, code, {timeout:5000});
  return page.evaluate(({html,name,code,origin})=>{
    if(document.documentElement.lang!==code || !TTSeo[code]) throw Error("Failed translation "+code);
    const doc = new DOMParser().parseFromString(html,"text/html");
    const one = selector=>doc.querySelector(selector);
    const live = selector=>document.querySelector(selector);
    const home = name==="index.html";
    const file = home ? "" : name;
    while(doc.body.lastChild?.nodeType===Node.TEXT_NODE && !doc.body.lastChild.textContent.trim())
      doc.body.lastChild.remove();
    doc.body.append("\n");
    if(home){
      for(const label of doc.querySelectorAll("[data-t]")){
        const english=label.dataset.en || label.textContent;
        const text=live('[data-t="'+label.dataset.t+'"]').textContent;
        if(!text) throw Error("Empty "+label.dataset.t+" in "+code);
        if(english && text!==english) label.dataset.en=english;
        label.textContent=text;
      }
      for(const id of ["#heroFirst","#heroLast","#cta","#title","#summary","#rankingLimit","#languageMenu summary"])
        one(id).textContent=live(id).textContent;
      const links=one("#languageMenu nav");
      links.replaceChildren();
      for(const [language,label] of Object.entries(TTLocale.languages)){
        const a=doc.createElement("a");
        a.href=TTLocale.path(language);
        a.lang=a.hreflang=language;
        a.dir=TTLocale.direction(language);
        a.textContent=label;
        links.append(a);
      }
    }else{
      for(const a of doc.querySelectorAll("article footer a,#home")){
        const language=a.closest("article")?.lang || "en";
        a.href=TTLocale.path(language,a.pathname.split("/").pop());
      }
    }
    function metadata(language){
      const canonical=origin+TTLocale.path(language,file);
      one('link[rel="canonical"]').href=canonical;
      one('meta[property="og:url"]').content=canonical;
      doc.title=document.title;
      const summary=TTSeo[code][home?"description":document.body.dataset.page];
      one('meta[name="description"]').content=summary;
      for(const item of doc.querySelectorAll('meta[property="og:description"],meta[name="twitter:description"]'))
        item.content=summary;
      for(const item of doc.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"]'))
        item.content=doc.title;
    }
    const serialize=()=>"<!doctype html>\n"+doc.documentElement.outerHTML.trim()+"\n";
    let fallback;
    if(code==="en"){
      metadata("");
      fallback=serialize();
    }
    doc.documentElement.lang=code;
    doc.documentElement.dir=TTLocale.direction(code);
    metadata(code);
    const label=live("#lang").getAttribute("aria-label");
    one("#lang").setAttribute("aria-label",label);
    one("#lang").replaceChildren(new Option(TTLocale.languages[code],code,true,true));
    if(home){
      one('script[type="application/ld+json"]')?.remove();
      one(".logo").href=TTLocale.path(code);
      for(const a of doc.querySelectorAll('a[href$="/terms.html"],a[href$="/privacy.html"]'))
        a.href=TTLocale.path(code,a.pathname.split("/").pop());
      for(const id of ["#country","#offers"]) one(id).setAttribute("aria-label",live(id).getAttribute("aria-label"));
      one("#country").replaceChildren(live("#country option").cloneNode(true));
      for(const x of doc.querySelectorAll(".x")) x.setAttribute("aria-label",live(".x").getAttribute("aria-label"));
    }else{
      one("#home").href=TTLocale.path(code);
      one("nav").setAttribute("aria-label",label);
      const article=live("main article:not([hidden])").cloneNode(true);
      article.removeAttribute("data-translated");
      one("main").setAttribute("data-localized","");
      one("main").replaceChildren("\n  ",article,"\n");
    }
    return {fallback,localized:serialize()};
  },{html:source[name],name,code,origin});
}
async function build(){
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const results=new Map();
  let codes;
  try {
    const context=await browser.newContext({serviceWorkers:"block"});
    await context.route("**/*",route=>{
      const u=new URL(route.request().url());
      if(u.origin!==origin)return route.abort();
      const file=u.pathname.slice(1)||"index.html";
      if(pages.includes(file))return route.fulfill({contentType:"text/html; charset=utf-8",body:source[file]});
      if(/^(?:(?:site|locale|seo-copy|legal)\.js|(?:locales|legal)\/[a-z]{2}\.json)$/.test(file))
        return route.fulfill({path:path.join(root,file)});
      return route.abort();
    });
    const probe=await context.newPage();
    await probe.goto(origin+"/?lang=en");
    codes=await probe.evaluate(()=>Object.keys(TTLocale.languages));
    if(!codes.every(c=>/^[a-z]{2}$/.test(c)))throw Error("Bad language code");
    const queue=codes.flatMap(code=>pages.map(name=>({code,name})));
    await Promise.all(Array.from({length:4},async()=>{
      const page=await context.newPage();
      while(queue.length){
        const {code,name}=queue.shift();
        const {fallback,localized}=await render(page,name,code);
        if(fallback)results.set(name,fallback);
        results.set(code+"/"+name,localized);
      }
    }));
  } finally {await browser.close()}
  const variants=["",...codes];
  const xml=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
  for(const name of pages){
    const links=variants.map(code=>'    <xhtml:link rel="alternate" hreflang="'+(code||"x-default")+'" href="'+url(code,name)+'"/>');
    for(const code of variants)xml.push("  <url>","    <loc>"+url(code,name)+"</loc>",...links,"  </url>");
  }
  for(const [file,html] of results){
    const dest=path.join(root,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    const name=path.basename(file);
    const alternates=variants.map(code=>'<link rel="alternate" hreflang="'+(code||"x-default")+'" href="'+url(code,name)+'">').join("\n");
    const clean=html.replace(/<link rel="alternate" hreflang="[^"]+" href="[^"]+">\n?/g,"");
    fs.writeFileSync(dest,clean.replace("</head>",alternates+"\n</head>"));
  }
  fs.writeFileSync(path.join(root,"sitemap.xml"),[...xml,"</urlset>",""].join("\n"));
  console.log(results.size,"pages,",codes.length,"languages plus automatic selection");
}
build().catch(error=>{console.error(error);process.exitCode=1});
