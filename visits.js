"use strict";
// The visitor total, under the logo beside "Swiss made". Two aggregate numbers
// come back from the database; no visitor row ever leaves it.
(() => {
 const brand=document.querySelector("header .brand .swiss");
 if(!brand||brand.querySelector(".tt-visitors"))return;
 const words={en:"visitors",ro:"vizitatori",de:"Besucher",it:"visitatori",fr:"visiteurs",es:"visitantes",pt:"visitantes",zh:"位访客",ar:"زائر",ja:"人の訪問者",ko:"명 방문",ru:"посетителей",ms:"pelawat",hi:"आगंतुक",sw:"wageni",vi:"lượt khách",th:"ผู้เยี่ยมชม",id:"pengunjung",tr:"ziyaretçi",bn:"দর্শক",ur:"زائرین",bg:"посетители",cs:"návštěvníků",hr:"posjetitelja",da:"besøgende",et:"külastajat",fi:"kävijää",el:"επισκέπτες",ga:"cuairteoirí",lv:"apmeklētāji",lt:"lankytojų",hu:"látogató",mt:"viżitaturi",nl:"bezoekers",pl:"odwiedzających",sk:"návštevníkov",sl:"obiskovalcev",sv:"besökare"};
 const live={en:"online",ro:"online acum",de:"online",it:"online ora",fr:"en ligne",es:"en línea",pt:"online agora",zh:"人在线",ar:"متصل الآن",ja:"人がオンライン",ko:"명 접속 중",ru:"онлайн",ms:"dalam talian",hi:"ऑनलाइन",sw:"mtandaoni",vi:"đang trực tuyến",th:"ออนไลน์",id:"online",tr:"çevrimiçi",bn:"অনলাইনে",ur:"آن لائن",bg:"онлайн",cs:"online",hr:"online",da:"online",et:"võrgus",fi:"paikalla",el:"συνδεδεμένοι",ga:"ar líne",lv:"tiešsaistē",lt:"prisijungę",hu:"online",mt:"online",nl:"online",pl:"online",sk:"online",sl:"na spletu",sv:"online"};
 const pill=document.createElement("span");
 pill.className="tt-visitors";pill.hidden=true;
 pill.innerHTML='<span class="tt-total"><b dir="ltr"></b> <span></span></span><span class="tt-online"><span class="tt-dot" aria-hidden="true"></span><b dir="ltr"></b> <span></span></span>';
 const [[total,totalWord],[,onlineNum,onlineWord]]=[...pill.children].map(e=>[...e.children]);
 brand.append(pill);
 const lang=()=>(document.documentElement.lang||"en").toLowerCase().split("-")[0];
 let last=null,now=0;
 function paint(){
   if(last===null)return;
   let n;try{n=new Intl.NumberFormat(lang()).format(last)}catch{n=String(last)}
   total.textContent=n;totalWord.textContent=words[lang()]||words.en;
   let o;try{o=new Intl.NumberFormat(lang()).format(now)}catch{o=String(now)}
   onlineNum.textContent=o;onlineWord.textContent=live[lang()]||live.en;pill.hidden=false;
 }
 function load(){
   if(document.hidden)return;
   fetch("https://iezclmijwrtjibgflfqj.supabase.co/rest/v1/rpc/footer_visit_counts",{
     method:"POST",credentials:"omit",cache:"no-store",
     headers:{apikey:"sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL","Content-Type":"application/json"},body:"{}"
   }).then(r=>r.ok?r.json():null).then(d=>{
     if(d&&Number.isSafeInteger(d.total)&&d.total>=0&&Number.isSafeInteger(d.online)&&d.online>=0){
       last=d.total;now=d.online;paint();}
   }).catch(()=>{});
 }
 load();setInterval(load,20000);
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
