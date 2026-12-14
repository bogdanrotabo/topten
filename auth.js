"use strict";
(() => {
 const project="https://iezclmijwrtjibgflfqj.supabase.co",key="sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL";
 const home="https://topten.one/";
 const client=window.supabase.createClient(project,key,{
   auth:{flowType:"pkce",storageKey:"tt-account-v1",detectSessionInUrl:false, persistSession:true}
 });
 const query=new URLSearchParams(location.search);
 const fragment=new URLSearchParams(location.hash.slice(1));
 const failed=[query,fragment].some(p=>p.has("error")||p.has("error_code"));
 const code=failed?null:query.get("code");
 // Email links carry a one-time token hash, so they also work in a different browser or mail app.
 const otpTypes=["magiclink","signup","email"];
 const tokenHash=failed||code||!otpTypes.includes(query.get("type"))?null:query.get("token_hash");
 const returning=Boolean(code||tokenHash);
 const adminLink=tokenHash&&query.get("view")==="admin";
 const views=["business","wallet","scan"];
 let email=null,methods;
 const providers=()=>methods??=fetch(project+"/auth/v1/settings",{headers:{apikey:key},signal:AbortSignal.timeout(6000)})
   .then(res=>res.ok?res.json():null).then(data=>data?.external||{google:true}).catch(()=>({google:true}));
 const clearReturn=()=>{sessionStorage.removeItem("tt-return");localStorage.removeItem("tt-mail-return")};
 const restore=(async()=>{
   const loadSession=code?await client.auth.exchangeCodeForSession(code)
     :tokenHash?await client.auth.verifyOtp({token_hash:tokenHash,type:query.get("type")==="signup"?"signup":"email"})
     :await client.auth.getSession();
   email=loadSession.data.session?.user?.email||null;
   client.auth.onAuthStateChange((event,session)=>{
     const previous=email;
     email=session?.user?.email||null;
     if(previous!==email||event==="SIGNED_OUT"||event==="USER_UPDATED")window.ttAdmin?.sessionChanged();
     else if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED")setTimeout(()=>window.ttAdmin?.recheck(),0);
     if(event==="SIGNED_OUT"){clearReturn();sessionStorage.removeItem("tt-requested-offer")}
     if(event!=="SIGNED_IN"||returning||!email)return;
     const saved=JSON.parse(sessionStorage.getItem("tt-return")||"null");
     if(saved?.provider==="email"&&saved.address===email.toLowerCase()&&saved.expires>Date.now()){
       clearReturn();
       setTimeout(()=>window.ttBusiness?.open(saved.view,saved.draft),0);
     }
   });
   return !loadSession.error;
 })().catch(()=>false);
 window.ttAuth={
   ready:restore,
   user:()=>email,
   providers,
   async login(provider,view,draft,address){
     const valid=view==="admin"?provider==="email":views.includes(view)&&["google","apple","email"].includes(provider);
     if(!valid||!(await providers())[provider])throw Error("unavailable");
     const state={view,lang,board,provider,expires:Date.now()+3600000};
     clearReturn();
     sessionStorage.setItem("tt-return",JSON.stringify({...state,address,draft:view==="business"?draft:undefined}));
     try{
       if(provider==="email"){
         // Only navigation and a public offer id cross tabs. The draft stays in this tab.
         localStorage.setItem("tt-mail-return",JSON.stringify({...state,offer:view==="wallet"?sessionStorage.getItem("tt-requested-offer"):null}));
         // The admin link is only sent to an existing account; access is checked again on the server.
         const {error}=await client.auth.signInWithOtp({email:address,options:{emailRedirectTo:view==="admin"?home+"?view=admin":home,shouldCreateUser:view!=="admin"}});
         if(error)throw error;
       }else{
         const options={redirectTo:home};
         if(provider==="google")options.queryParams={prompt:"select_account"};
         const {error}=await client.auth.signInWithOAuth({provider,options});
         if(error)throw error;
       }
     }catch(err){
       clearReturn();
       if(err?.status===429)throw Error("rate_limit");
       throw err;
     }
   },
   async logout(){
     const {error}=await client.auth.signOut({scope:"local"});
     if(error)throw error;
     email=null;
   },
   async rpc(name,args={}){
     await restore;
     const {data,error}=await client.rpc(name,args);
     if(error)throw error;
     return data;
   },
   async resume(){
     const ok=await restore;
     if(!returning&&!failed)return;
     let state=adminLink?{view:"admin",provider:"email"}:{};
     try{
       const saved=sessionStorage.getItem("tt-return")||localStorage.getItem("tt-mail-return");
       clearReturn();
       const parsed=JSON.parse(saved);
       if(parsed?.expires>Date.now()&&!adminLink)state=parsed;
     }catch{}
     if(TTLocale.valid(state.lang))await setLanguage(state.lang);
     choose(codes.includes(state.board)?state.board:"GLOBAL");
     if(state.view==="admin"&&state.provider==="email")return window.ttAdmin.open(!returning||!ok||!email);
     if(returning&&ok&&email){
       if(state.view==="wallet"&&state.offer)sessionStorage.setItem("tt-requested-offer",state.offer);
       await window.ttBusiness.open(views.includes(state.view)?state.view:"wallet",state.draft);
     }else{
       const notice=document.getElementById("loginNote");
       notice.hidden=false;
       notice.textContent=ui("Sign-in was not completed. Try again in the same browser.","Autentificarea nu s-a încheiat. Încearcă din nou în același browser.");
       if(views.includes(state.view)){
         const retry=document.createElement("button");
         retry.type="button";
         retry.textContent=ui("Choose sign-in method","Alege metoda de conectare");
         retry.onclick=()=>window.ttBusiness.open(state.view,state.draft);
         notice.append(" ",retry);
       }
     }
   },
 };
})();
