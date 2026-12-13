"use strict";
(() => {
 const client = window.supabase.createClient("https://iezclmijwrtjibgflfqj.supabase.co","sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL",{
   auth:{flowType:"pkce",storageKey:"tt-account-v1",detectSessionInUrl:false, persistSession:true}
 });
 const query=new URLSearchParams(location.search);
 const fragment=new URLSearchParams(location.hash.slice(1));
 const failed=[query,fragment].some(p=>p.has("error")||p.has("error_code"));
 const code=failed?null:query.get("code");
 const views=["business","wallet","scan"];
 let email=null;
 const restore=(async()=>{
   const loadSession=code?await client.auth.exchangeCodeForSession(code):await client.auth.getSession();
   email=loadSession.data.session?.user?.email||null;
   client.auth.onAuthStateChange((_event,session)=>{email=session?.user?.email||null});
   return !loadSession.error;
 })().catch(()=>false);
 window.ttAuth={
   ready:restore,
   user:()=>email,
   async login(_email,view,draft){
     if(!views.includes(view))throw Error("invalid_view");
     // A draft belongs to one OAuth redirect, never to the next person signing in.
     sessionStorage.setItem("tt-return",JSON.stringify({view,lang,board,draft:view==="business"?draft:undefined}));
     try{
       const {error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo:"https://topten.one/",queryParams:{prompt:"select_account"}}});
       if(error)throw error;
     }catch(err){
       sessionStorage.removeItem("tt-return");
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
     if(!code&&!failed)return;
     let state={};
     try{
       const saved=sessionStorage.getItem("tt-return");
       sessionStorage.removeItem("tt-return");
       state=JSON.parse(saved)||{};
     }catch{}
     if(["ro","en"].includes(state.lang))lang=state.lang;
     choose(codes.includes(state.board)?state.board:"GLOBAL");
     if(code&&ok&&email&&views.includes(state.view)){
       await window.ttBusiness.open(state.view,state.draft);
     }else{
       const notice=document.getElementById("loginNote");
       notice.hidden=false;
       notice.textContent=lang==="ro"?"Autentificarea nu s-a încheiat. Încearcă din nou în același browser.":"Sign-in was not completed. Try again in the same browser.";
       if(views.includes(state.view)){
         const retry=document.createElement("button");
         retry.type="button";
         retry.textContent=lang==="ro"?"Reîncearcă cu Google":"Retry with Google";
         retry.onclick=async()=>{
           retry.disabled=true;
           try{await window.ttAuth.login("",state.view,state.draft)}
           catch{retry.disabled=false}
         };
         notice.append(" ",retry);
       }
     }
   },
 };
})();
