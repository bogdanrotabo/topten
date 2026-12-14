"use strict";
(() => {
 const key=$("adminKey"),panel=$("adminPanel"),body=$("adminBody"),auth=window.ttAuth;
 const tabs={overview:"Rezumat",bids:"Licitații",plans:"Abonamente",offers:"Oferte"};
 const status={pending:"În așteptare",approved:"Aprobată",rejected:"Respinsă",suspended:"Suspendată"};
 const currency=new Intl.NumberFormat("ro-RO",{style:"currency",currency:"USD"});
 const money=cents=>currency.format(cents/100).replace(/\s+USD$/," USD");
 const date=value=>new Date(value).toLocaleString("ro-RO",{dateStyle:"medium",timeStyle:"short"});
 const regions=new Intl.DisplayNames(["ro"],{type:"region"});
 const country=code=>code==="GLOBAL"?"Global":regions.of(code);
 let epoch=0,request=0,tab="overview",page=0;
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
   key.hidden=true;
   panel.classList.remove("adm-wide");
   const signIn=button("Continuă cu Google",async()=>{
     signIn.disabled=true;
     try{await auth.login("google","admin")}
     catch{gate("Conectarea cu Google nu este disponibilă momentan. Încearcă din nou.")}
   },"adm-primary");
   body.replaceChildren(notice(message),signIn);
 }
 function denied(){
   gate(auth.user()?"Acest cont sau această metodă de conectare nu are acces. Alege contul Google autorizat.":"Conectează-te cu contul Google autorizat pentru TopTen.one.");
 }
 async function check(failed=false){
   const current=++epoch;
   await auth.ready;
   if(current!==epoch)return;
   let allowed=false;
   try{if(auth.user())allowed=await auth.rpc("tt_admin_allowed")===true}
   catch{
     if(current!==epoch)return;
     key.hidden=true;
     if(panel.open)gate("Nu am putut verifica accesul. Încearcă din nou.");
     return;
   }
   if(current!==epoch)return;
   key.hidden=!allowed;
   if(!panel.open)return;
   if(!allowed){
     if(failed)gate("Conectarea a fost întreruptă. Reîncearcă în aceeași filă.");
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
   key.hidden=true;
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
   key.hidden=true;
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
   body.append(stats,list);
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
   if(data.total>20||page){
     const nav=el("div",null,"adm-actions");
     if(page)nav.append(button("← Înapoi",()=>load(tab,page-1)));
     nav.append(el("span","Pagina "+(page+1)));
     if((page+1)*20<data.total)nav.append(button("Înainte →",()=>load(tab,page+1)));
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
     const data=await auth.rpc("tt_admin_data",{p_tab:view,p_page:n});
     if(current!==request||!panel.open)return;
     loading.remove();
     if(message)body.append(notice(message));
     if(view==="overview")overview(data);else listing(data);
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
 window.addEventListener("pagehide",()=>{key.hidden=true;body.replaceChildren();panel.classList.remove("adm-wide");++request;++epoch});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(panel.open||!key.hidden))check()});
 window.ttReady.then(()=>{
   if(window.initialTopTenView==="admin")open();
   else check();
 });
})();
