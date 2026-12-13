"use strict";
(() => {
 const client = window.supabase.createClient("https://iezclmijwrtjibgflfqj.supabase.co","sb_publishable_87xx_2ubWysyGESKwbAICg_jDd4MGEL",{
   auth:{flowType:"pkce",storageKey:"tt-account-v1",detectSessionInUrl:false, persistSession:true}
 });
 const query=new URLSearchParams(location.search);
 const views=["business","wallet","scan"];
 let email=null;
 const restore=(async()=>{
   const code=query.get("code");
   const loadSession=code?await client.auth.exchangeCodeForSession(code):await client.auth.getSession();
   email=loadSession.data.session?.user?.email||null;
   client.auth.onAuthStateChange((_event,session)=>{email=session?.user?.email||null});
   return !loadSession.error;
 })().catch(()=>false);
 window.ttAuth={
   user:()=>email,
   async login(_email,view){
     if(!views.includes(view))throw Error("invalid_view");
     sessionStorage.setItem("tt-return",JSON.stringify({view,lang,board}));
     const {error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo:"https://topten.one/",queryParams:{prompt:"select_account"}}});
     if(error)throw error;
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
     if(!query.get("code")&&!query.get("error")&&!location.hash.includes("error="))return;
     let state={};
     try{state=JSON.parse(sessionStorage.getItem("tt-return")||"{}");sessionStorage.removeItem("tt-return")}catch{}
     if(["ro","en"].includes(state.lang))lang=state.lang;
     choose(codes.includes(state.board)?state.board:"GLOBAL");
     if(ok&&email&&views.includes(state.view)){
       window.ttBusiness.open(state.view);
     }else{
       const notice=document.getElementById("loginNote");
       notice.hidden=false;
       notice.textContent=lang==="ro"?"Autentificarea nu s-a încheiat. Încearcă din nou în același browser.":"Sign-in was not completed. Try again in the same browser.";
     }
   },
 };
})();
