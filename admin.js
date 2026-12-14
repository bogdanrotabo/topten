"use strict";
(() => {
 const key=$("adminKey"),panel=$("adminPanel"),body=$("adminBody"),auth=window.ttAuth;
 const tabs={overview:"Rezumat",visitors:"Vizitatori",bids:"Licitații",plans:"Abonamente",offers:"Oferte"};
 const status={pending:"În așteptare",approved:"Aprobată",rejected:"Respinsă",suspended:"Suspendată"};
 const currency=new Intl.NumberFormat("ro-RO",{style:"currency",currency:"USD"});
 const money=cents=>currency.format(cents/100).replace(/\s+USD$/," USD");
 const date=value=>new Date(value).toLocaleString("ro-RO",{dateStyle:"medium",timeStyle:"short"});
 const regions=new Intl.DisplayNames(["ro"],{type:"region"});
 const country=code=>code==="GLOBAL"?"Global":regions.of(code);
 let epoch=0,request=0,tab="overview",page=0,days=1;
 function button(text,click,css){
   const control=el("button",text,css);
   control.type="button";
   control.onclick=click;
   return control;
 }
 function notice(text){
   const p=el("p",text,"adm-note");
   p.setAttribute("role","status");
   return p;
 }
 function gate(message){
   ++request;
   panel.classList.remove("adm-wide");
   const form=el("form",null,"adm-login");
   const input=el("input");
   Object.assign(input,{type:"email",required:true,autocomplete:"email",inputMode:"email",placeholder:"Adresa ta de e-mail"});
   input.setAttribute("aria-label","Adresa de e-mail");
   const send=el("button","Trimite linkul","adm-primary");send.type="submit";
   form.append(input,send);
   form.onsubmit=async event=>{
     event.preventDefault();
     const address=input.value.trim().toLowerCase();
     if(!input.checkValidity())return;
     send.disabled=input.disabled=true;
     try{
       await auth.login("email","admin",undefined,address);
       body.replaceChildren(notice("Dacă adresa este autorizată, ai primit pe e-mail un link. Deschide-l ca să intri direct în panou."),button("Trimite din nou",()=>gate(message)));
     }catch(err){
       // An unknown address gets the same answer, so the form does not reveal which address is authorized.
       if(err?.message!=="rate_limit"&&/signup|not allowed|otp_disabled|user not found/i.test((err?.code||"")+" "+(err?.message||""))){
         body.replaceChildren(notice("Dacă adresa este autorizată, ai primit pe e-mail un link. Deschide-l ca să intri direct în panou."),button("Trimite din nou",()=>gate(message)));
         return;
       }
       send.disabled=input.disabled=false;
       status.textContent=err?.message==="rate_limit"?"Prea multe încercări. Așteaptă un minut și reîncearcă.":"Nu am putut trimite linkul. Încearcă din nou.";
     }
   };
   const status=notice("");
   body.replaceChildren(notice(message),form,status);
   setTimeout(()=>input.focus(),0);
 }
 function denied(){
   gate(auth.user()?"Acest cont nu are acces. Introdu adresa de e-mail autorizată.":"Introdu adresa ta de e-mail. Îți trimitem un link pentru panoul de administrare.");
 }
 async function check(failed=false){
   if(!panel.open)return;
   const current=++epoch;
   await auth.ready;
   if(current!==epoch)return;
   let allowed=false;
   try{if(auth.user())allowed=await auth.rpc("tt_admin_allowed")===true}
   catch{
     if(current!==epoch)return;
     if(panel.open)gate("Nu am putut verifica accesul. Încearcă din nou.");
     return;
   }
   if(current!==epoch)return;
   if(!panel.open)return;
   if(!allowed){
     if(failed)gate("Linkul a expirat sau a fost deja folosit. Cere un link nou.");
     else denied();
   }else if(!panel.classList.contains("adm-wide"))await load("overview");
 }
 async function open(failed=false){
   if(!panel.open)panel.showModal();
   panel.classList.remove("adm-wide");
   body.replaceChildren(notice("Verific accesul…"));
   if(location.hash!=="#admin")history.replaceState(null,"",location.pathname+location.search+"#admin");
   await check(failed);
 }
 function sessionChanged(){
   ++epoch;++request;
   if(panel.open){
     panel.classList.remove("adm-wide");
     body.replaceChildren(notice("Verific accesul…"));
   }
   setTimeout(()=>check(),0);
 }
 function close(){
   panel.close();
   if(location.hash==="#admin")history.replaceState(null,"",location.pathname+location.search);
 }
 async function logout(){
   ++epoch;++request;
   panel.classList.remove("adm-wide");
   body.replaceChildren(notice("Se închide sesiunea…"));
   try{await auth.logout();close()}
   catch{body.replaceChildren(notice("Nu am putut închide sesiunea."),button("Reîncearcă",logout))}
 }
 function company(item,detail,value){
   const line=el("div",null,"adm-row"),info=el("div");
   info.append(el("strong",item.company),el("small",item.domain));
   if(detail)info.append(el("small",detail));
   line.append(info,el("b",value));
   return line;
 }
 function overview(data){
   const stats=el("div",null,"adm-stats");
   for(const [name,value,target] of [
     ["Total licitații",money(data.bid_cents),"bids"],
     ["Plăți confirmate",data.bid_count,"bids"],
     ["Firme licitate",data.business_count,"bids"],
     ["Abonamente active",data.plan_count,"plans"],
     ["Oferte în așteptare",data.pending_count,"offers"],
     ["Vouchere folosite / emise",data.used_count+" / "+data.issued_count,"offers"]
   ]){
     const stat=button("",()=>load(target));
     stat.append(el("span",name),el("strong",value));
     stats.append(stat);
   }
   const list=el("section",null,"adm-list");
   list.append(el("h3","Top 10 mondial"));
   data.top.forEach((item,i)=>{
     const row=company(item,null,money(item.cents));
     row.prepend(el("span",i+1,"adm-place"));
     list.append(row);
   });
   if(!data.top.length)list.append(notice("Nu există încă licitații."));
   const today=button("Vizitatori azi · Vezi detalii →",()=>{days=1;load("visitors")},"adm-today");
   body.append(today,stats,list);
   auth.rpc("tt_admin_visits",{p_days:1,p_page:0}).then(data=>{
     if(today.isConnected)today.textContent="Vizitatori azi ≈ "+data.visitors+" · Online "+data.online+" · Vezi detalii →";
   }).catch(()=>{});
 }
 const swiss=new Intl.DateTimeFormat("ro-RO",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Zurich"});
 const stamp=value=>swiss.format(new Date(value));
 function duration(ms){
   if(ms==null)return "—";
   const seconds=Math.floor(ms/1000),minutes=Math.floor(seconds/60);
   if(ms>0&&!seconds)return "< 1 s";
   return (minutes>=60?Math.floor(minutes/60)+" h ":"")+(minutes?minutes%60+" min ":"")+seconds%60+" s";
 }
 function visitors(data){
   const periods=el("div",null,"adm-actions adm-periods"),stats=el("div",null,"adm-traffic");
   for(const d of [1,7,30,90]){
     const choice=button(d===1?"Azi":d+" zile",()=>{days=d;load("visitors")});
     choice.setAttribute("aria-pressed",String(d===days));
     periods.append(choice);
   }
   for(const [label,value] of [
     [days===1?"Vizitatori estimați":"Vizitatori · sumă zilnică",data.visitors],
     ["Vizite",data.visits],["Online acum",data.online],["Durată medie",duration(data.average_ms)]
   ]){
     const item=el("div");
     item.append(el("span",label),el("strong",value));
     stats.append(item);
   }
   body.append(periods,stats);
   if(data.countries.length){
     const places=el("div",null,"adm-countries");
     places.append(el("strong","Vizite pe țări"));
     for(const row of data.countries)places.append(el("span",(row.country?country(row.country):"Necunoscută")+" · "+row.visits));
     body.append(places);
   }
   const list=el("section",null,"adm-list");
   list.append(el("h3","Ultimele vizite · ora Elveției"));
   if(!data.items.length)list.append(notice("Nicio vizită înregistrată pe această pagină."));
   for(const item of data.items){
     const line=el("div",null,"adm-row"),info=el("div"),time=el("b",duration(item.duration_ms));
     const place=[item.city,item.country&&country(item.country)].filter(Boolean).join(", ");
     info.append(el("strong",place||"Locație necunoscută"),el("small","Intrare · "+stamp(item.started_at)),
       el("small","Ultimul semnal · "+stamp(item.last_seen)),
       el("small",(item.source||"Direct / sursă necunoscută")+" · "+item.pages+(item.pages===1?" pagină":" pagini")));
     if(item.online)time.append(el("small","● Online","adm-online"));
     line.append(info,time);list.append(line);
   }
   const note=el("small",(data.since?"Statistici din "+stamp(data.since)+". ":"")+
     "Locațiile sunt aproximative. Fiecare zi se numără separat. După 30 de minute de pauză începe o vizită nouă. "+
     "Durata măsoară timpul cu pagina vizibilă. Online înseamnă că am primit un semnal de pagină vizibilă în ultimul minut.");
   body.append(list);
   pagination(data.visits);
   body.append(note);
 }
 function reviewForm(item){
   const form=el("form",null,"adm-review"), checks=[];
   const approve=item.status==="pending"||item.status==="suspended";
   const eligible=item.paid&&item.email_valid&&item.consent;
   if(approve){
     for(const name of ["Am verificat firma","Am verificat identitatea reprezentantului","Am verificat dreptul de a emite vouchere"]){
       const label=el("label"),input=el("input");input.type="checkbox";input.disabled=!eligible;
       label.append(input,document.createTextNode(name));form.append(label);checks.push(input);
     }
     if(!eligible)form.append(notice("Aprobarea cere un abonament activ, un email oficial confirmat și acordul firmei."));
   }
   const label=el("label","Referința verificării sau motivul deciziei"),evidence=el("textarea");
   evidence.maxLength=300;evidence.rows=2;evidence.required=true;
   evidence.placeholder="Fără documente sau date personale";
   label.append(evidence);form.append(label);
   const actions=el("div",null,"adm-actions"),result=notice("");
   const warn=text=>{
     result.textContent=text;
     result.scrollIntoView({block:"nearest"});
   };
   const save=async next=>{
     const names={approved:"Aprobă",rejected:"Respinge",suspended:"Suspendă"};
     if(!evidence.value.trim()){evidence.focus();warn("Completează referința sau motivul.");return}
     if(next==="approved"&&(!eligible||!checks.every(c=>c.checked))){warn("Confirmă toate cele trei verificări.");return}
     if(!window.confirm(names[next]+" oferta "+item.code+" pentru "+item.domain+"?"))return;
     const current=request;
     const args={p_offer:item.id,p_expected:item.status,p_status:next,p_evidence:evidence.value.trim(),
       p_company_verified:!!checks[0]?.checked,p_representative_verified:!!checks[1]?.checked,p_mandate_verified:!!checks[2]?.checked};
     for(const c of form.elements)c.disabled=true;
     try{
       await auth.rpc("tt_admin_review",args);
       if(current!==request)return;
       window.renderTopOffers?.();
       await load("offers",page,"Decizia a fost salvată.");
     }catch(error){
       if(current!==request)return;
       if(error.code==="42501"){denied();return}
       const messages={offer_changed:"Oferta s-a schimbat. Actualizează lista.",subscription_required:"Abonamentul nu mai este activ.",offer_unavailable:"Firma trebuie să confirme emailul oficial."};
       warn(messages[error.message]||"Decizia nu a fost salvată. Actualizează lista și verifică oferta.");
       for(const c of form.elements)c.disabled=false;
       if(accept)accept.disabled=!eligible;
     }
   };
   const accept=approve?button(item.status==="suspended"?"Reactivează":"Aprobă",()=>save("approved"),"adm-primary"):null;
   if(accept){accept.disabled=!eligible;actions.append(accept)}
   if(item.status==="pending")actions.append(button("Respinge",()=>save("rejected"),"adm-stop"));
   if(item.status==="approved")actions.append(button("Suspendă",()=>save("suspended"),"adm-stop"));
   form.onsubmit=e=>e.preventDefault();
   form.append(actions,result);
   return form;
 }
 function offer(item){
   const box=el("details",null,"adm-offer"),summary=el("summary");
   summary.append(company(item,item.code+" · "+item.percent+"%",status[item.status]));
   box.append(summary,el("p",item.description),el("p",item.city+" · "+country(item.country)+" · "+date(item.submitted_at)),
     el("p",item.applicant_email+" · "+(item.email_valid?"Email confirmat":"Email neconfirmat")),
     el("p",(item.paid?"Abonament activ":"Fără abonament activ")+" · "+(item.consent?"Acord înregistrat":"Fără acord")),
     el("p","Emise "+item.issued+" din "+item.cap+" · Folosite "+item.used));
   if(item.status!=="rejected")box.append(reviewForm(item));
   return box;
 }
 function listing(data){
   const list=el("section",null,"adm-list");
   list.append(el("h3",(tab==="plans"?"Abonamente active":tabs[tab])+" · "+data.total));
   if(!data.items.length)list.append(notice("Nicio înregistrare pe această pagină."));
   for(const item of data.items){
     if(tab==="offers")list.append(offer(item));
     if(tab==="plans")list.append(company(item,country(item.country),"Până la "+date(item.paid_until)));
     if(tab==="bids")list.append(company(item,date(item.paid_at)+" · "+country(item.board)+(item.origin_country?" · "+country(item.origin_country):""),money(item.cents)));
   }
   body.append(list);
   pagination(data.total);
 }
 function pagination(total){
   if(total>20||page){
     const nav=el("div",null,"adm-actions");
     if(page)nav.append(button("← Înapoi",()=>load(tab,page-1)));
     nav.append(el("span","Pagina "+(page+1)));
     if((page+1)*20<total)nav.append(button("Înainte →",()=>load(tab,page+1)));
     body.append(nav);
   }
 }
 async function load(view,n=0,message=""){
   const current=++request;
   tab=view;page=n;
   panel.classList.add("adm-wide");
   const bar=el("div",null,"adm-actions"),nav=el("nav");
   bar.append(el("small",auth.user()),button("Actualizează",()=>load(tab,page)),button("Deconectare",logout));
   for(const [id,name] of Object.entries(tabs)){
     const b=button(name,()=>load(id));b.setAttribute("aria-pressed",String(id===tab));nav.append(b);
   }
   const loading=notice("Se încarcă…");
   body.replaceChildren(bar,nav,loading);panel.scrollTop=0;
   try{
     const data=await (view==="visitors"?auth.rpc("tt_admin_visits",{p_days:days,p_page:n}):auth.rpc("tt_admin_data",{p_tab:view,p_page:n}));
     if(current!==request||!panel.open)return;
     loading.remove();
     if(message)body.append(notice(message));
     if(view==="overview")overview(data);else if(view==="visitors")visitors(data);else listing(data);
   }catch(error){
     if(current!==request)return;
     if(error.code==="42501"){denied();return}
     loading.textContent="Datele nu au putut fi încărcate. Apasă Actualizează.";
   }
 }
 $("adminClose").onclick=close;
 panel.onclose=()=>{
   ++request;++epoch;
   body.replaceChildren();
   panel.classList.remove("adm-wide");
   if(location.hash==="#admin")history.replaceState(null,"",location.pathname+location.search);
 };
 key.onclick=()=>open();
 window.ttAdmin={open,sessionChanged,recheck:check};
 window.addEventListener("hashchange",()=>{if(location.hash==="#admin")open();else if(panel.open)close()});
 window.addEventListener("pageshow",event=>{if(event.persisted)sessionChanged()});
 window.addEventListener("pagehide",()=>{body.replaceChildren();panel.classList.remove("adm-wide");++request;++epoch});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&panel.open)check()});
 window.ttReady.then(()=>{
   if(window.initialTopTenView==="admin")open();
 });
})();
