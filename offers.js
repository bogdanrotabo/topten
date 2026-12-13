"use strict";
(() => {
 const T=(en,ro)=>lang==="ro"?ro:en;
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
 const countryName=code=>new Intl.DisplayNames([lang],{type:"region"}).of(code);
 const txt=a=>a[lang==="ro"?1:0];
 function btn(text,act,cls="action"){const b=el("button",text,cls);b.type="button";b.onclick=act;return b}
 function photo(id,demo=false){
   const f=el("span",null,"shop-photo "+(id==="velo"&&board==="CH"?"veloch":id));
   if(demo)f.append(el("span",T("Example","Exemplu"),"demo-mark"),el("span",D(id).code,"code-mark"));return f
 }
 function card(id,i){
   const s=D(id),b=btn(null,()=>profile(id),"show-card"),meta=el("span",null,"shop-meta");
   const title=el("span",null,"shop-title");
   title.append(el("strong",s.name),el("small",board!=="GLOBAL"?s.city:countryName(s.market)));
   meta.append(el("span","0"+(i+1),"shop-no"),title,el("span","−"+s.pct+"%","percent"));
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
   body.append(disclaimer(),textButton(T("Explore examples","Vezi exemplele"),examples));
 }
 function totals(body,s){
   const format=n=>"CHF "+n.toFixed(2).replace(".",lang==="ro"?",":".");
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
 function offerCard(offer){
   const {id,company,description,city,country,percent,domain,issued,cap}=offer;
   const article=el("article",null,"real-offer"),site=el("a",domain);
   site.href="https://"+domain;site.rel="noopener noreferrer nofollow";site.target="_blank";
   const take=btn(issued<cap?T("Get voucher","Ia voucherul"):T("All claimed","Epuizat"),()=>window.ttBusiness.claim(id));
   take.disabled=issued>=cap;
   article.append(el("h3",company),el("span",city+", "+countryName(country)),site,el("strong","−"+percent+"%"),el("p",description),el("small",String(cap-issued)+T(" vouchers left"," vouchere disponibile")),take);
   return article
 }
 let generation=0;
 async function render(){
   const n=++generation;
   const ids=board==="GLOBAL"?["velo","casa","alpen"]:["velo","maison","alpen","sora","casa"].filter(id=>D(id).market===board);
   $("showcards").replaceChildren(...ids.map(card));
   $("publicOffers").hidden=true;$("actualOffers").replaceChildren();
   try{
    const available=await window.ttBusiness.offers(board);
    if(n!==generation||!available.length)return;
    $("actualOffers").replaceChildren(...available.map(offerCard));$("publicOffers").hidden=false;
   }catch{
    if(n!==generation)return;
    $("publicOffers").hidden=false;
    $("actualOffers").append(el("p",T("Couldn’t load available offers.","Ofertele disponibile nu au putut fi încărcate.")),textButton(T("Retry","Reîncearcă"),render));
   }
 }
 window.renderTopOffers=render;window.ttDemoWallet=demoWallet;
 $("demoList").onclick=examples;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>window.ttBusiness.open(b.dataset.view));
 const deep=window.initialTopTenView;
 render();
 if(Object.hasOwn(stores,deep))profile(deep);
 else if(["business","wallet","scan"].includes(deep))window.ttBusiness.open(deep);
 else if(deep==="examples")examples();
 window.ttAuth.resume();
})();
