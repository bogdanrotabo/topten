"use strict";
(() => {
 const T=ui;
 const dialog=$("sample");
 const stores={
  alpen:{name:"Alpen Studio",market:"CH",city:"Bern",code:"ALPEN25",pct:25,amount:120,id:"615 825",desc:["25% off selected outdoor clothing.","25% reducere la articolele outdoor selectate."],item:["Outdoor jacket","Jachetă outdoor"]},
  velo:{name:"Velo Atelier",market:"CH",city:"Zürich",code:"VELO17",pct:17,amount:100,id:"482 961",desc:["17% off your bike service.","17% reducere la revizia bicicletei."],item:["Bike service","Revizie bicicletă"]},
  maison:{name:"Maison Cacao",market:"CH",city:"Genève",code:"CACAO15",pct:15,amount:40,id:"904 215",desc:["15% off praline boxes.","15% reducere la cutiile de praline."],item:["Pralines","Praline"]},
  casa:{name:"Casa Norte",market:"ES",city:"Valencia",code:"CASA15",pct:15,amount:60,id:"351 679",desc:["15% off handmade ceramics.","15% reducere la ceramica lucrată manual."],item:["Ceramic set","Set de ceramică"]},
  sora:{name:"Studio Sora",market:"JP",city:"Tokyo",code:"SORA25",pct:25,amount:80,id:"739 205",desc:["25% off selected shirts.","25% reducere la cămășile selectate."],item:["Cotton shirt","Cămașă de bumbac"]}
 };
 const D=id=>stores[id];
 const cacheKey="tt-sample-wallet";
 let wallet={};
 try{const stored=JSON.parse(localStorage.getItem(cacheKey));if(stored&&typeof stored==="object")wallet=stored}catch{}
 function save(id,v){if(v)wallet[id]=v;else delete wallet[id];try{localStorage.setItem(cacheKey,JSON.stringify(wallet))}catch{}}
 const countryName=code=>regionNames().of(code);
 const txt=a=>T(...a);
 function btn(text,act,cls="action"){const b=el("button",text,cls);b.type="button";b.onclick=act;return b}
 function photo(id,demo=false){
   const f=el("span",null,"shop-photo "+(id==="velo"&&board==="CH"?"veloch":id));
   if(demo)f.append(el("span",T("Example","Exemplu"),"demo-mark"),el("span",D(id).code,"code-mark"));return f
 }
 function card(id){
   const s=D(id),b=btn(null,()=>profile(id),"show-card"),meta=el("span",null,"shop-meta");
   const title=el("span",null,"shop-title");
   title.append(el("strong",s.name),el("small",board!=="GLOBAL"?s.city:countryName(s.market)));
   meta.append(title,el("span","−"+s.pct+"%","percent"));
   b.append(photo(id,true),meta);b.title=s.code+" · "+txt(s.desc);return b
 }
 function shell(title){
   const header=el("div",null,"sample-header"),body=el("div",null,"sample-body");
   const h=el("h2",title);h.id="sampleHead";
   const close=btn("×",()=>dialog.close(),"x");close.setAttribute("aria-label",T("Close","Închide"));
   header.append(el("small",T("TopTen.one   /   Example","TopTen.one   /   Exemplu")),h,close);
   dialog.replaceChildren(header,body);if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
   return body
 }
 const textButton=(t,a)=>btn(t,a,"text-link");
 const disclaimer=()=>el("p",T("Example only. This voucher has no cash value and cannot be used in a real shop.","Exemplu demonstrativ. Acest voucher nu are valoare comercială și nu poate fi folosit într-un magazin real."),"note");
 const line=(label,amount,final=false)=>{const box=el("div",null,"sample-line"+(final?" final":""));box.append(el("span",label),el("strong",amount));return box};
 function profile(id){
   const s=D(id),body=shell(s.name);
   const summary=el("div",null,"sample-desc");
   summary.append(el("strong","−"+s.pct+"%","percent"),el("span",txt(s.desc)));
   const copy=btn(T("Copy code","Copiază codul"),async()=>{
     try{await navigator.clipboard.writeText(s.code);copy.textContent=T("Copied","Copiat")}catch{copy.textContent=s.code}
   },"");
   const code=el("div",null,"promo-code");code.append(el("strong",s.code),copy);
   body.append(photo(id),el("strong",s.city+", "+countryName(s.market)),summary,code);
   body.append(btn(wallet[id]?T("Show voucher","Arată voucherul"):T("Get voucher","Ia voucherul"),()=>{if(!wallet[id])save(id,"ready");ticket(id)}));
   if(id==="alpen")body.append(textButton(T("Try ALPEN25 on a CHF 120 jacket","Aplică ALPEN25 la o jachetă de 120 CHF"),()=>basket(id)));
   body.append(disclaimer(),textButton(T("Create an offer for your business","Creează o ofertă pentru firma ta"),()=>{dialog.close();window.ttBusiness.open("business")}),textButton(T("Explore examples","Vezi exemplele"),examples));
 }
 function totals(body,s){
   const format=n=>"CHF "+n.toLocaleString(lang,{minimumFractionDigits:2,maximumFractionDigits:2});
   const discount=s.amount*s.pct/100;
   body.append(line(txt(s.item),format(s.amount)),line(s.code+" · "+s.pct+"%","−"+format(discount)),line(T("Total after discount","Total cu reducere"),format(s.amount-discount),true));
 }
 function basket(id){
   const s=D(id),body=shell(s.name);
   body.append(photo(id),el("strong",T("Discount applied","Reducere aplicată")));
   totals(body,s);body.append(disclaimer(),btn(T("Back to the offer","Înapoi la ofertă"),()=>profile(id)))
 }
 function ticket(id){
   const s=D(id),used=wallet[id]==="used",body=shell(T("My vouchers","Voucherele mele"));
   body.append(el("h3",s.name+" · "+s.code),line("−"+s.pct+"%",used?T("Used","Folosit"):T("Ready to use","Gata de utilizare"),true));
   if(!used){
    const pic=el("div",null,"qr-pic");window.drawTicket(pic,"DEMO-"+s.code+"-"+s.id.replace(" ",""));pic.append(el("strong",s.id));
    body.append(pic,el("p",T("Show this code at the counter.","Arată acest cod la casă.")));
   }else{body.append(line(T("Voucher ID","Serie voucher"),s.id));totals(body,s)}
   body.append(btn(used?T("Scan again at checkout","Scanează din nou la casă"):T("Check at the counter","Verifică la casă"),()=>register(id)),disclaimer(),textButton(T("My example vouchers","Voucherele mele demonstrative"),demoWallet))
 }
 function register(id){
   const s=D(id),used=wallet[id]==="used",body=shell(used?T("Already used","Deja folosit"):T("Check voucher","Verifică voucherul"));
   body.append(el("h3",s.name+" · "+s.code),line(T("Voucher ID","Serie voucher"),s.id));
   if(used){
     body.append(el("p",T("This voucher has already been redeemed. No second discount applies.","Acest voucher a fost deja folosit. Nu se acordă o a doua reducere."),"warn"),
       btn(T("View receipt","Vezi detaliile"),()=>ticket(id)),textButton(T("Reset this example","Reia exemplul"),()=>{save(id,null);profile(id)}));
   }else{
     body.append(line(T("Status","Stare"),T("Valid","Valid"),true));totals(body,s);
     body.append(btn(T("Mark as used","Marchează ca folosit"),()=>{save(id,"used");ticket(id)}),textButton(T("Back to voucher","Înapoi la voucher"),()=>ticket(id)))
   }
   body.append(disclaimer());
 }
 function mini(id,inWallet){
  const s=D(id),b=btn(null,()=>inWallet?ticket(id):profile(id),"mini");
  b.append(photo(id),el("span",s.name+" · "+s.code),el("strong",inWallet&&wallet[id]==="used"?T("Used","Folosit"):"−"+s.pct+"%"));return b
 }
 function examples(){
   const body=shell(T("Sample offers","Exemple de oferte"));
   for(const id of Object.keys(stores))body.append(mini(id,false));
   body.append(textButton(T("My example vouchers","Voucherele mele demonstrative"),demoWallet),disclaimer());
 }
 function demoWallet(){
   const body=shell(T("Example vouchers","Vouchere demonstrative"));
   const owned=Object.keys(stores).filter(id=>wallet[id]);
   if(!owned.length)body.append(el("p",T("Choose an example offer, then select Get voucher.","Alege un exemplu de ofertă și apasă pe „Ia voucherul”.")));
   owned.forEach(id=>body.append(mini(id,true)));
   body.append(btn(T("Explore sample offers","Vezi exemplele de oferte"),examples),disclaimer());
 }
 function remaining(o){
   const count=Math.max(0,o.cap-o.issued);
   if(!count)return T("All claimed","Epuizat");
   if(count===1)return T("1 voucher left","Un voucher disponibil");
   return count.toLocaleString(lang)+T(" vouchers left",count%100>=20||count%100===0?" de vouchere disponibile":" vouchere disponibile")
 }
 function offerCard(offer,preview=false){
   const {id,company,description,city,country,percent,domain,issued,cap,code}=offer;
   const article=el("article",null,"real-offer");
   const head=el("div",null,"offer-head");
   const name=el("div"),site=preview?el("span",domain):businessLink(domain);
   name.append(el("h3",company),site);
   head.append(name,el("strong","−"+percent+"%"));
   const terms=el("div",null,"offer-stock");
   terms.append(el("b",code),el("small",remaining(offer)));
   article.append(head,el("span",city+" · "+countryName(country),"offer-location"),el("p",description),terms);
   if(!preview){
     const take=btn(issued<cap?T("Get voucher","Ia voucherul"):T("All claimed","Epuizat"),()=>{
       if($("offerDetails").open)$("offerDetails").close();
       window.ttBusiness.claim(id);
     });
     take.disabled=issued>=cap;
     article.append(take,btn(T("Promote this business","Promovează firma"),()=>{
       if($("offerDetails").open)$("offerDetails").close();
       start(offer);
     },"offer-bid"));
   }
   return article
 }
 function showOffers(list,preview=false){
   const box=$("offerDetails");
   $("offerHeading").textContent=preview?T("Offer preview","Previzualizarea ofertei"):T("Business offers","Ofertele firmei");
   const content=$("offerContent");
   content.replaceChildren(...list.map(o=>offerCard(o,preview)));
   if(preview){
     content.append(el("p",T("Only you can see this preview. No vouchers have been issued.","Doar tu vezi această previzualizare. Nu s-a emis niciun voucher.")),
       btn(T("Back to editing","Înapoi la formular"),()=>box.close(),"tt-primary"));
   }
   box.showModal();
   box.scrollTop=0;
 }
 window.addOfferPreview=(form,fields)=>{
   const preview=btn(T("Preview offer","Vezi oferta ca un client"),()=>{
     for(const input of Object.values(fields))if(!input.reportValidity())return;
     const values=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
     showOffers([{...values,description:values.desc,domain:values.website,cap:Number(values.cap),issued:0}],true);
   },"offer-preview");
   form.append(preview);
 };
 // The two requests can finish in either order. Only join an approved listing to its exact domain.
 const byDomain=new Map();
 function attachRankedOffers(){
   for(const title of document.querySelectorAll("#rows [data-domain]")){
     title.querySelector(".rank-offer")?.remove();
     const matches=byDomain.get(title.dataset.domain);
     if(!matches)continue;
     const label=matches.length===1?"−"+matches[0].percent+"%":matches.length+T(" offers"," oferte");
     const badge=btn(label,()=>showOffers(matches),"rank-offer");
     badge.setAttribute("aria-label",T("View offers","Vezi ofertele")+" · "+title.dataset.domain+" · "+label);
     title.append(badge);
   }
 }
 // Editorial notices follow the website across boards. They never issue a voucher.
 function notice(domain){
   if(domain==="tanlas.ch")return T("10% off in February","10% reducere în februarie");
   if(domain==="selfies.lol")return T("20% off in December and January","20% reducere în decembrie și ianuarie");
   if(domain==="selfish.now")return T("15% off","15% reducere");
   if(domain==="rotabo.app")return T("Free","Gratis").toLocaleUpperCase(lang);
   return "";
 }
 function rankedCard(r,index){
   const a=businessLink(r.domain),meta=el("span",null,"shop-meta");
   const card=el("span",null,"show-card"),text=notice(r.domain);
   a.className="ranked-card";
   a.setAttribute("aria-label",[r.company,text,a.getAttribute("aria-label")].filter(Boolean).join(" · "));
   const title=el("span",null,"shop-title"),photo=el("span",r.company.slice(0,1).toUpperCase(),"site-photo");
   title.append(el("strong",r.company),el("small",r.domain));
   meta.append(el("span",String(index+1).padStart(2,"0"),"shop-no"),title,el("span","↗","visit"));
   card.append(photo,meta);
   a.replaceChildren(card);
   if(text)a.append(el("span",text,"deal-note"));
   sitePreview(r,photo,title,index);
   return a
 }
 const linkedDomain=params.get("business")?.toLowerCase();
 let positioned=false;
 function rankedCards(offset){
   const box=$("showcards"),pages=$("cardPages");
   const rows=rankedBusinesses();
   const index=rows.findIndex(r=>r.domain===linkedDomain);
   if(offset===undefined)offset=phone.matches||index<0?0:Math.floor(index/3)*3;
   pages.hidden=phone.matches||rows.length<=3;
   if(pages.hidden)pages.replaceChildren();
   const visible=phone.matches?rows:rows.slice(offset,offset+3);
   box.replaceChildren(...visible.map((r,i)=>rankedCard(r,i+offset)));
   const linked=box.children[index-offset];
   if(linked){
     linked.setAttribute("aria-current","location");
     if(!positioned&&!document.querySelector("dialog[open]")){
       positioned=true;
       linked.focus({preventScroll:true});
       linked.scrollIntoView({block:"center"});
     }
   }
   if(pages.hidden)return;
   const last=Math.floor((rows.length-1)/3)*3;
   const prev=btn("←",()=>rankedCards(offset?offset-3:last),"page-step");
   const next=btn("→",()=>rankedCards(offset===last?0:offset+3),"page-step");
   prev.setAttribute("aria-label",T("Previous businesses","Firmele anterioare"));
   next.setAttribute("aria-label",T("Next businesses","Firmele următoare"));
   const range=el("span",(offset+1)+"–"+Math.min(rows.length,offset+3)+" / "+rows.length);
   range.setAttribute("role","status");
   const focused=pages.contains(document.activeElement)?document.activeElement.textContent:"";
   pages.replaceChildren(prev,range,next);
   if(focused)(focused==="←"?prev:next).focus({preventScroll:true});
 }
 window.renderRankedCards=rankedCards;
 let generation=0;
 async function render(){
   const n=++generation;
   const ids=board==="GLOBAL"?["velo","casa","alpen"]:["velo","maison","alpen","sora","casa"].filter(id=>D(id).market===board);
   $("sampleCards").replaceChildren(...ids.map(card));
   rankedCards();
   byDomain.clear();
   attachRankedOffers();
   $("voucherLink").hidden=$("publicOffers").hidden=true;
   $("actualOffers").replaceChildren();
   try{
    const available=await window.ttBusiness.offers(board);
    if(n!==generation)return;
    const current=available.filter(o=>o.status==="approved"&&(board==="GLOBAL"||o.country===board)&&o.issued<o.cap);
    if(!current.length)return;
    for(const o of current){
      if(!byDomain.has(o.domain))byDomain.set(o.domain,[]);
      byDomain.get(o.domain).push(o);
    }
    attachRankedOffers();
    $("actualOffers").replaceChildren(...current.map(o=>offerCard(o)));
    $("voucherLink").hidden=$("publicOffers").hidden=false;
   }catch{
    if(n!==generation)return;
    $("publicOffers").hidden=false;
    $("actualOffers").append(el("p",T("Couldn’t load available offers.","Ofertele disponibile nu au putut fi încărcate.")),textButton(T("Retry","Reîncearcă"),render));
   }
 }
 window.attachRankedOffers=attachRankedOffers;
 window.onTopTenClaim=render;
 window.renderTopOffers=render;window.ttDemoWallet=demoWallet;
 $("demoList").onclick=examples;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>window.ttBusiness.open(b.dataset.view));
 const deep=window.initialTopTenView;
 window.ttReady.then(()=>{
 if(!generation)render();
 if(Object.hasOwn(stores,deep))profile(deep);
 else if(["business","wallet","scan"].includes(deep))window.ttBusiness.open(deep);
 else if(deep==="examples")examples();
 window.ttAuth.resume();
 });
})();
