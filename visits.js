"use strict";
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
