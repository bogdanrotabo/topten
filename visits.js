"use strict";
// The visitor total, under the logo beside "Swiss made". Two aggregate numbers
// come back from the database; no visitor row ever leaves it.
(() => {
 const brand=document.querySelector("header .brand .swiss");
 if(!brand||brand.querySelector(".tt-visitors"))return;
 const words={en:"visitors",ro:"vizitatori",de:"Besucher",it:"visitatori",fr:"visiteurs",es:"visitantes",pt:"visitantes",zh:"位访客",ar:"زائر",ja:"人の訪問者",ko:"명 방문",ru:"посетителей",ms:"pelawat",hi:"आगंतुक",sw:"wageni",vi:"lượt khách",th:"ผู้เยี่ยมชม",id:"pengunjung",tr:"ziyaretçi",bn:"দর্শক",ur:"زائرین",bg:"посетители",cs:"návštěvníků",hr:"posjetitelja",da:"besøgende",et:"külastajat",fi:"kävijää",el:"επισκέπτες",ga:"cuairteoirí",lv:"apmeklētāji",lt:"lankytojų",hu:"látogató",mt:"viżitaturi",nl:"bezoekers",pl:"odwiedzających",sk:"návštevníkov",sl:"obiskovalcev",sv:"besökare"};
 const pill=document.createElement("span");
 pill.className="tt-visitors";pill.hidden=true;
 pill.innerHTML='<b dir="ltr"></b> <span></span>';
 brand.append(pill);
 const lang=()=>(document.documentElement.lang||"en").toLowerCase().split("-")[0];
 let last=null;
 function paint(){
   if(last===null)return;
   let n;try{n=new Intl.NumberFormat(lang()).format(last)}catch{n=String(last)}
   pill.firstChild.textContent=n;pill.lastChild.textContent=words[lang()]||words.en;pill.hidden=false;
 }
 function load(){
   if(document.hidden)return;
   fetch("https://iezclmijwrtjibgflfqj.supabase.co/rest/v1/rpc/footer_visit_counts",{
     method:"POST",credentials:"omit",cache:"no-store",
     headers:{apikey:"sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL","Content-Type":"application/json"},body:"{}"
   }).then(r=>r.ok?r.json():null).then(d=>{
     if(d&&Number.isSafeInteger(d.total)&&d.total>=0){last=d.total;paint();}
   }).catch(()=>{});
 }
 load();setInterval(load,60000);
 new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
})();
(() => {
 const query=new URLSearchParams(location.search);
 if(navigator.webdriver||navigator.doNotTrack==="1"||window.doNotTrack==="1"||navigator.globalPrivacyControl||
    !crypto.randomUUID||["code","error","session_id"].some(name=>query.has(name)))return;
 const admin=document.getElementById("adminPanel");
 const calendar=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zurich"});
 let source=null;
 if(document.referrer){
   const ref=new URL(document.referrer);
   if(/^https?:$/.test(ref.protocol)&&ref.hostname.replace(/^www\./,"")!=="topten.one")source=ref.hostname;
 }
 let page,day,seq=0,elapsed=0,last=0,active=false,timer;
 function record(visible){
   const now=performance.now(),today=calendar.format(new Date());
   if(!page||day!==today||now-last>=1800000){
     page=crypto.randomUUID();day=today;seq=0;elapsed=0;
   }else if(active)elapsed+=now-last;
   last=now;active=visible;
   fetch("https://tt-one-site-preview.bogdan-tanase-ch.workers.dev/visit",{
     method:"POST",keepalive:true,credentials:"omit",referrerPolicy:"no-referrer",
     body:JSON.stringify({page,seq:++seq,visible,elapsed:Math.round(elapsed),source})
   }).catch(()=>{});
 }
 function sync(event){
   const visible=event?.type!=="pagehide"&&document.visibilityState==="visible"&&location.hash!=="#admin"&&!admin?.open;
   if(visible===active)return;
   clearInterval(timer);
   record(visible);
   if(visible)timer=setInterval(()=>record(true),20000);
 }
 document.addEventListener("visibilitychange",sync);
 for(const name of ["pagehide","pageshow","hashchange"])window.addEventListener(name,sync);
 if(admin)new MutationObserver(()=>sync()).observe(admin,{attributes:true,attributeFilter:["open"]});
 sync();
})();
