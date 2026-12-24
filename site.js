"use strict";
const api="https://iezclmijwrtjibgflfqj.supabase.co/functions/v1/topten-bid";
const codes=["AL","DZ","AD","AG","AR","AM","AU","AT","AZ","BS","BH","BB","BE","BZ","BA","BW","BR","BN","BG","CV","CA","CL","CN","CO","CR","HR","CY","CZ","DK","DO","EC","EE","FI","FR","GE","DE","GR","GD","GY","HU","IS","ID","IE","IL","IT","JM","JP","KZ","KW","LV","LI","LT","LU","MY","MV","MT","MU","MX","MD","MC","ME","NR","NL","NZ","MK","NO","OM","PW","PA","PY","PE","PH","PL","PT","QA","RO","SM","SA","RS","SC","SG","SK","SI","ZA","KR","ES","KN","LC","VC","SE","CH","TH","TT","TR","UA","AE","GB","US","UY","VN"];
const $=id=>document.getElementById(id);
// The same footer link on every language page, independent of the leaderboard.
const tanlasLink=el("a","Tanlas.ch","tanlas-link");
Object.assign(tanlasLink,{href:"https://tanlas.ch/",target:"_blank",rel:"noopener noreferrer",dir:"ltr",translate:false});
tanlasLink.prepend(Object.assign(el("img"),{src:"/tanlas.svg",alt:"",width:24,height:24}));
$("languageMenu").before(tanlasLink);
const params=new URLSearchParams(location.search);
const english={
 a:"A country bid counts once there and once globally. A direct global bid also counts in the country detected from your IP address if it has a ranking. The language does not affect the ranking.",
 b:"Enter the business name and website. For each domain, the global total combines confirmed bids from every country and direct global bids. Anyone can promote a business, even without its endorsement.",
 c:"Stripe handles a single payment from $1 to $9,999 USD. A confirmed payment adds its full amount. Highest totals rank first. For ties, the first to reach the amount wins.",
 global:"Global Top 10",country:"Choose a country",local:"Bid for a Spot",placeGlobal:"Bid for a Global Spot",bid:"Bid",open:"Spot available",empty:"Be the first to bid",loading:"Loading rankings…",retry:"Retry",problem:"We couldn’t load the rankings.",wait:"Waiting for Stripe to confirm the payment. Please do not pay again.",paid:"Payment confirmed. Your bid has been counted.",cancelled:"Checkout cancelled. You can start a new bid.",invalid_website:"Enter the public website of a business, such as velo.ch.",invalid_name:"Enter a business name of up to 80 characters.",invalid_amount:"Enter $1 to $9,999 with at most two decimal places.",not_ready:"Payments are not yet available. No charge has been made.",failed:"Couldn’t start Checkout. Please try again or contact topten.one.ch@gmail.com.",sending:"Opening Stripe…",limited:"Rankings are open for preview. Stripe checkout is awaiting activation.", countryRank:"Top 10",rank:"Rank"};
document.querySelectorAll("[data-t]").forEach(el=>{if(el.textContent) english[el.dataset.t]=el.dataset.en||el.textContent});
const ro={
 how:"Cum funcționează",promo:"Clasament cu promovare plătită",headline:"Adu o firmă",em:"în Top 10.",lead:"Licitează între 1 și 9.999 USD în clasamentul global sau într-o țară. Fiecare plată confirmată se adună la total.",global:"Top 10 mondial",world:"Global",country:"Alege o țară",local:"Licitează în clasament",placeGlobal:"Licitează în topul global",rank:"Loc",firm:"Firmă",sum:"Total · USD",bid:"Licitează",open:"Loc disponibil",empty:"Licitează primul",explain:"Poziția reflectă promovarea plătită. Oricine poate licita fără cont pentru o firmă. Numele plătitorilor nu sunt publice.",terms:"Condiții",privacy:"Confidențialitate",swiss:"Creat în Elveția · Disponibil în întreaga lume",place:"Promovează o firmă",guest:"O singură plată. Nu ai nevoie de cont TopTen.one.",market:"Clasament",name:"Numele firmei",web:"Site-ul firmei",value:"Suma licitată · USD",tax:"Între 1 și 9.999 USD pe plată, cu taxele aplicabile incluse. Din adresă afișăm doar domeniul. Licitația nu îți dă controlul profilului firmei.",agreement:"Continuând, accepți",pay:"Continuă la Stripe",step1:"1. Alege clasamentul",step2:"2. Alege o firmă",step3:"3. Licitează prin Stripe",
 a:"O licitație națională contează o dată în țara aleasă și o dată în Global. O licitație directă în Global contează și în țara detectată după adresa ta IP, dacă are clasament. Limba aleasă nu afectează clasamentul.",
 b:"Introdu numele firmei și site-ul ei. Pentru fiecare domeniu, totalul mondial adună licitațiile confirmate din toate țările și pe cele făcute direct în Global. Oricine poate promova o firmă, chiar dacă firma nu participă.",
 c:"Plătești o singură dată între 1 și 9.999 USD. Suma confirmată intră integral în clasament. Totalul cel mai mare ocupă primul loc. La egalitate are prioritate firma care a atins prima suma.",
 loading:"Se încarcă clasamentul…",retry:"Reîncearcă",problem:"Clasamentul nu a putut fi încărcat.",wait:"Așteptăm confirmarea plății de la Stripe. Te rugăm să nu mai plătești o dată.",paid:"Plata a fost confirmată. Suma a intrat în clasament.",cancelled:"Plata a fost anulată. Poți începe o nouă licitație.",invalid_website:"Introdu site-ul public al firmei, de exemplu velo.ch.",invalid_name:"Introdu un nume de cel mult 80 de caractere.",invalid_amount:"Introdu între 1 și 9.999 USD, cu maximum două zecimale.",not_ready:"Plățile nu sunt încă disponibile. Nu s-a debitat nicio sumă.",failed:"Plata nu a putut fi inițiată. Reîncearcă sau scrie la topten.one.ch@gmail.com.",sending:"Se deschide Stripe…",limited:"Poți consulta clasamentele. Plata prin Stripe este în curs de activare.",countryRank:"Top 10"};
Object.assign(ro,{business:"Înscrie firma",wallet:"Voucherele mele",examples:"Vezi exemplele de oferte",verify:"Verifică un voucher",available:"Vouchere disponibile",country:"Țară",placeGlobal:"Licitează mondial"});
Object.assign(english,{country:"Country"});
Object.assign(ro,{share:"Distribuie TopTen.one",copyLink:"Copiază linkul",shareMore:"Alte opțiuni",copied:"Link copiat.",paste:"Link copiat. Lipește-l în Instagram."});
Object.assign(english,{copied:"Link copied.",paste:"Link copied. Paste it in Instagram."});
ro.walletPay="Stripe cere adresa pentru taxe. Nu se expediază niciun produs. Poți plăti cu cardul, Apple Pay, Google Pay sau Link, în funcție de disponibilitate.";
Object.assign(ro,{
 seeOffers:"Vezi ofertele",howFirm:"Publică o ofertă",howVoucher:"Folosește un voucher",
 howFirmText:"Conectează-te cu emailul firmei, de pe domeniul site-ului. Introdu o singură dată procentul, codul, condițiile și numărul de vouchere. Verifică previzualizarea și autorizează emiterea. Înainte de publicare verificăm firma și dreptul tău de reprezentare.",
 howVoucherText:"Alege o ofertă și conectează-te ca să obții voucherul. Arată la casă codul QR sau seria unică. Magazinul verifică voucherul și confirmă folosirea o singură dată. Ofertele marcate „Exemplu” sunt demonstrative."
});
const field=$("form").elements;
let lang="en",dictionary={},languageRequest=0,explicitLanguage=!!TTLocale.requested();
function regionNames(){
 return dictionary.regions?{of:code=>dictionary.regions[code]}:new Intl.DisplayNames([lang],{type:"region"});
}
const options=Object.entries(TTLocale.languages).map(([code,name])=>new Option(name,code));
$("lang").replaceChildren(new Option("Automatic",""),...options);
const ui=(en,roText)=>lang==="ro"?(roText??en):(dictionary[en]??en);
async function setLanguage(selection,remember=false){
 const n=++languageRequest;
 const code=await selection;
 let strings={};
 if(code!=="en"&&code!=="ro"){
   try{
     const resp=await fetch("/locales/"+code+".json?v=7",{signal:AbortSignal.timeout(7000)});
     if(!resp.ok)throw Error();
     strings=await resp.json();
   }catch{
     if(n!==languageRequest)return false;
     $("lang").value=lang;
     return false;
   }
 }
 if(n!==languageRequest)return false;
 if(remember)TTLocale.save(code);
 lang=code;dictionary=strings;
 return true;
}
let board=codes.includes(params.get("board"))?params.get("board"):"GLOBAL";
document.querySelector(".hero").classList.toggle("swissArt",board==="CH");
let result=params.get("payment"),receipt=params.get("session_id"),tries=0,sequence=0;
let rows=[],ready=null,confirmed=false,timer,requestId;
const phone=matchMedia("(max-width:640px), (max-height:500px) and (pointer:coarse)");
const rankedBusinesses=()=>rows.slice(0,phone.matches?100:10);
phone.addEventListener("change",()=>{if(rows.length)paint()});
function rankingTitle(){
 const global=board==="GLOBAL";
 let title=tr(global?"global":"countryRank");
 if(phone.matches&&rows.length>10){
   title=title.replace("10","100").replace("১০","১০০").replace("۱۰","۱۰۰").replace("十","百");
   if(lang==="et")title=global?"Maailma esisada":"Esisada";
 }
 return global?title:title+" · "+regionNames().of(board);
}
const tr=k=>ui(english[k],ro[k]);
function note(key){$("note").hidden=!key;$("note").textContent=key?tr(key):""}
function link(){
 const url=new URL(TTLocale.path(explicitLanguage?lang:""),location.origin);
 if(board!=="GLOBAL")url.searchParams.set("board",board);
 if(params.has("business"))url.searchParams.set("business",params.get("business"));
 history.replaceState(null,"",url.pathname+url.search);
 document.querySelectorAll('a[href$="/terms.html"],a[href$="/privacy.html"]').forEach(a=>a.href=TTLocale.path(lang,a.pathname.split("/").pop()));
 document.querySelector(".logo").href=TTLocale.path(explicitLanguage?lang:"");
 document.querySelector("#languageMenu summary").textContent=ui("Language","Limbă");
 for(const a of document.querySelectorAll("#languageMenu nav a")){
   a.href=TTLocale.path(a.hreflang)+url.search;
 }
}
const shareBar=$("shareBar"),manual=shareBar.querySelector("[data-share-manual]");
function shareData(){
 const url=new URL("https://topten.one/?card=business2");
 if(explicitLanguage&&(lang!=="en"||board!=="GLOBAL"))url.searchParams.set("lang",lang);
 if(board!=="GLOBAL"||url.searchParams.has("lang"))url.searchParams.set("board",board);
 const text=ui("Discover businesses and vouchers in the Top 10.","Descoperă firme și vouchere în Top 10.");
 return {title:document.title,text,url:url.href};
}
function shareLinks(){
 const {text,url,title}=shareData();
 const u=encodeURIComponent(url),t=encodeURIComponent(text),post=t+"%20"+u;
 const urls={
   x:"https://x.com/intent/post?text="+t+"&url="+u,
   whatsapp:"https://wa.me/?text="+post,
   telegram:"https://t.me/share/url?url="+u+"&text="+t,
   snapchat:"https://www.snapchat.com/scan?attachmentUrl="+u,
   facebook:"https://www.facebook.com/sharer/sharer.php?u="+u,
   linkedin:"https://www.linkedin.com/sharing/share-offsite/?url="+u,
   threads:"https://www.threads.com/intent/post?text="+post,
   reddit:"https://www.reddit.com/submit?url="+u+"&title="+encodeURIComponent(title),
   pinterest:"https://www.pinterest.com/pin/create/button/?url="+u+"&media="+encodeURIComponent(document.querySelector('meta[property="og:image"]').content),
   email:"mailto:?subject="+encodeURIComponent(title)+"&body="+t+"%0A%0A"+u
 };
 shareBar.querySelectorAll("[data-share-to]").forEach(a=>a.href=urls[a.dataset.shareTo]);
 $("shareStatus").textContent="";manual.hidden=true;manual.querySelector("input").value=url;
}
function selectShareUrl(){
 manual.hidden=false;const input=manual.querySelector("input");input.focus();input.select();
}
async function copyShare(key){
 manual.hidden=true;$("shareStatus").textContent="";
 try{await navigator.clipboard.writeText(shareData().url);$("shareStatus").textContent=tr(key)}
 catch{selectShareUrl()}
}
shareBar.querySelector("[data-share-copy]").onclick=()=>copyShare("copied");
shareBar.querySelector("[data-share-instagram]").onclick=()=>copyShare("paste");
const sheet=shareBar.querySelector("[data-share-sheet]");
sheet.hidden=!navigator.share;
sheet.onclick=async()=>{try{await navigator.share(shareData())}catch(e){if(e.name!=="AbortError")selectShareUrl()}};
function translate(){
 document.documentElement.lang=lang;document.documentElement.dir=TTLocale.direction(lang);
 $("lang").value=lang;$("lang").options[0].text=ui("Automatic","Automat");
 $("lang").title=TTLocale.languages[lang];
 $("lang").setAttribute("aria-label",ui("Language","Limbă"));
 $("country").setAttribute("aria-label",tr("country"));
 $("offers").setAttribute("aria-label",ui("Offers","Oferte"));
 document.querySelectorAll(".x").forEach(x=>x.setAttribute("aria-label",ui("Close","Închide")));
 document.querySelectorAll("[data-t]").forEach(el=>el.textContent=tr(el.dataset.t));
 const names=regionNames();
 const list=codes.map(c=>[names.of(c),c]).sort((a,b)=>a[0].localeCompare(b[0],lang));
 $("country").replaceChildren(new Option(tr("country"),""),new Option(tr("world"),"GLOBAL"));$("country").options[0].disabled=true;
 field.board.replaceChildren(new Option(tr("world"),"GLOBAL"));
 for(const [name,code] of list){$("country").add(new Option(name,code));field.board.add(new Option(name,code))}
 const global=board==="GLOBAL";
 $("country").value=global?"":board;
 $("country").title=global?tr("country"):names.of(board);
 $("country").parentNode.classList.toggle("chosen",!global);
 $("world").setAttribute("aria-pressed",String(global));
 $("title").textContent=rankingTitle();
 const nation=global?"":names.of(board);
 const copy=TTSeo[lang];
 TTLocale.metadata(TTLocale.path(explicitLanguage?lang:""),(global?"":nation+" · ")+copy.title+" · TopTen.one",copy.description);
 $("summary").textContent=copy.description;
 $("rankingLimit").textContent=copy.limit;
 $("cta").textContent=global?tr("placeGlobal"):board==="CH"?ui("Bid in Switzerland","Licitează în Elveția"):tr("local");
 $("heroFirst").textContent=global?(lang==="ro"?"Top 10":tr("world")):(lang==="ro"?"Top 10":board==="CH"&&lang==="en"?"Switzerland’s":nation);
 $("heroLast").textContent=lang==="ro"?(global?"mondial":nation):tr("countryRank");
 if(global&&lang!=="en"&&lang!=="ro"){
   const title=tr("global"),top=tr("countryRank");
   const at=title.toLocaleLowerCase(lang).indexOf(top.toLocaleLowerCase(lang));
   if(at>=0){
     $("heroFirst").textContent=at===0?top:title.slice(0,at).trim();
     $("heroLast").textContent=at===0?title.slice(top.length).trim():top;
   }
 }
 const hero=document.querySelector(".hero");
 hero.classList.toggle("swissArt",board==="CH");hero.classList.toggle("national",!global);
 const len=Math.max($("heroFirst").textContent.length,$("heroLast").textContent.length);
 hero.classList.toggle("mediumName",len>=8);hero.classList.toggle("longName",len>13);hero.classList.toggle("longestName",len>20);
 window.renderTopOffers?.();
 window.translatePromotion?.();
 field.amount.placeholder="1 – "+(9999).toLocaleString(lang);
 link();shareLinks();
}
function el(tag,text,cls){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function businessLink(domain){
 const a=el("a",domain);
 a.href="https://"+domain;a.target="_blank";a.rel="noopener noreferrer sponsored nofollow";
 a.setAttribute("aria-label",ui("Visit","Deschide site-ul")+" "+domain+" "+ui("in a new tab","într-o filă nouă"));
 return a;
}
const previews=new Map();
function sitePreview(r,photo,title,index){
 if(index>=10 && "IntersectionObserver" in window){
   const observer=new IntersectionObserver(entries=>{
     if(!entries.some(e=>e.isIntersecting))return;
     observer.disconnect();
     if(photo.isConnected)sitePreview(r,photo,title);
   },{rootMargin:"600px"});
   observer.observe(photo);
   return;
 }
 const domain=r.domain;
 if(!previews.has(domain)){
   const url=new URL("https://tt-one-site-preview.bogdan-tanase-ch.workers.dev/preview");
   url.search=new URLSearchParams({board,domain});
   const request=async()=>{
     const get=()=>fetch(url,{credentials:"omit",signal:AbortSignal.timeout(11000)});
     let res=await get();
     // A newly confirmed bid can arrive just before the five-second board cache expires.
     if(res.status===403){
       await new Promise(resolve=>setTimeout(resolve,5200));
       if(url.searchParams.get("board")!==board)return null;
       res=await get();
     }
     return res.ok?res.json():null;
   };
   previews.set(domain,request().catch(()=>null));
 }
 previews.get(domain).then(data=>{
   if(!data||!photo.isConnected)return;
   const detail=data.title&&data.title!==r.company?data.title:data.description;
   if(detail){
     const summary=el("span",detail,"site-summary");summary.dir="auto";summary.title=detail;
     title.append(summary);
   }
   if(!/^data:image\/(?:png|jpeg|webp);base64,/.test(data.image))return;
   const img=new Image();img.alt="";img.decoding="async";
   img.onload=()=>{
     if(img.naturalWidth<200||img.naturalWidth<=img.naturalHeight*1.2)img.className="site-icon";
     photo.replaceChildren(img);
   };
   img.src=data.image;
 });
}
function paint(){
 const body=$("rows");body.replaceChildren();
 const list=rankedBusinesses();
 $("title").textContent=rankingTitle();
 const money=new Intl.NumberFormat(lang==="en"?"en-US":lang,{style:"currency",currency:"USD",currencyDisplay:"narrowSymbol",minimumFractionDigits:0,maximumFractionDigits:2});
 for(let i=0;i<Math.max(10,list.length);i++){
   const r=list[i];const line=el("div",null,"row"),biz=el("div",null,"biz");
   if(r){
     line.classList.add("ranked");
     const title=el("span"),photo=el("span",r.company.slice(0,1).toUpperCase(),"initial");
     title.dataset.domain=r.domain;
     title.append(el("strong",r.company),businessLink(r.domain));
     biz.append(photo,title);sitePreview(r,photo,title,i);
   }else biz.append(el("span",i===0?tr("empty"):tr("open"),"open"));
   const btn=el("button",tr("bid"));btn.setAttribute("aria-label",tr("bid")+" · "+(r?.company||tr("rank")+" "+(i+1)));
   btn.onclick=()=>start(r);
   line.append(el("span",i+1,"medal"),biz,el("strong",r?money.format(r.cents/100):"—"),btn);body.append(line);
 }
 window.renderRankedCards?.();
 window.attachRankedOffers?.();
}
async function load(){
 clearTimeout(timer);const current=++sequence;
 if(!tries)$("rows").replaceChildren(el("p",tr("loading"),"blank"));
 try{
   const url=new URL(api);url.searchParams.set("board",board);
   if(receipt)url.searchParams.set("session_id",receipt);
   const res=await fetch(url,{signal:AbortSignal.timeout(10500)});
   if(!res.ok)throw Error();const data=await res.json();if(current!==sequence)return;
   rows=data.ranking;ready=data.ready;paint();
   if(!confirmed&&data.confirmed)window.refreshPromotion?.();
   confirmed=confirmed||data.confirmed;
   if(result==="success"&&receipt){
     note(confirmed?"paid":"wait");
     if(!confirmed&&tries++<10)timer=setTimeout(load,3000);
   }else note(result==="cancelled"?"cancelled":ready?null:"limited");
 }catch{
   if(current!==sequence)return;
   const p=el("p",tr("problem"),"blank"),button=el("button",tr("retry"));button.onclick=load;p.append(button);$("rows").replaceChildren(p);
 }
}
function choose(c){rows=[];previews.clear();board=c;result=null;receipt=null;tries=0;note(null);translate();load()}
$("world").onclick=()=>choose("GLOBAL");
$("country").onchange=e=>choose(e.target.value);
$("lang").onchange=async e=>{
 const code=e.target.value;
 explicitLanguage=!!code;
 if(!code)TTLocale.save("");
 if(await setLanguage(code||TTLocale.detect(),!!code)){translate();load()}
};
function start(row){
 $("form").reset();field.board.value=board;
 field.company.value=row?.company||"";field.website.value=row?.domain||"";
 field.company.readOnly=field.website.readOnly=!!row;
 $("err").hidden=true;requestId=crypto.randomUUID();$("bid").showModal();
 if(ready===false)fail("not_ready");
 (row?field.amount:field.company).focus()
}
document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>b.dataset.open==="bid"?start():$("help").showModal());
document.querySelectorAll(".x").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll(".quick button").forEach(b=>b.onclick=()=>{field.amount.value=b.textContent.slice(1);field.amount.dispatchEvent(new Event("input"));field.amount.focus()});
function fail(key){$("err").textContent=tr(key)||tr("failed");$("err").hidden=false}
$("form").oninput=()=>{requestId=crypto.randomUUID();$("err").hidden=true};
$("form").onsubmit=async e=>{
 e.preventDefault();if($("pay").disabled)return;
 const data={name:field.company.value.trim(),website:field.website.value.trim(),amount:field.amount.value.trim(),board:field.board.value,lang,requestId};
 if(!/^\d{1,4}([.,]\d{1,2})?$/.test(data.amount)||Number(data.amount.replace(",","."))<1||Number(data.amount.replace(",","."))>9999)return fail("invalid_amount");
 const pay=$("pay");pay.disabled=true;pay.firstElementChild.textContent=tr("sending");$("err").hidden=true;
 try{
  if(data.board==="GLOBAL"){
   const origin=await fetch("https://tt-one-site-preview.bogdan-tanase-ch.workers.dev/bid-origin?requestId="+data.requestId,{cache:"no-store",signal:AbortSignal.timeout(7500)});
   if(!origin.ok)throw Error();
   data.originProof=await origin.json();
  }
  const res=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(22000)});
  const response=await res.json();
  if(!res.ok||!response.url?.startsWith("https://checkout.stripe.com/")){fail(response.error||"failed");return}
  if($("bid").open && requestId===data.requestId)location.assign(response.url);
 }catch{fail("failed")}finally{pay.disabled=false;pay.firstElementChild.textContent=tr("pay")}
};
window.initialTopTenView=location.hash.slice(1);
const deep=location.hash==="#bid";
window.ttReady=setLanguage(TTLocale.initial()).then(()=>{
 translate();load();if(deep)start()
});
