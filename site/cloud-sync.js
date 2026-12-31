(function(root){
 'use strict';
 const sync=typeof module!=='undefined'?require('./sync.js'):root.PracticeSync;
 const endpoint='https://mmi-sync-service.vercel.app/api/sync';
 const encoder=new TextEncoder();
 const context='MMI Studio v1';
 function base64(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
 }
 const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 async function keys(seed){
  const raw=decode(seed);
  if(raw.length!==32)throw Error('Invalid key');
  const master=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveBits']);
  const derive=async info=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:encoder.encode(context),info:encoder.encode(info)},master,256));
  const token=Array.from(await derive('auth'),b=>b.toString(16).padStart(2,'0')).join('');
  const key=await sync.importKey(base64(await derive('document')));
  return {token,key};
 }
 async function post(token,body){
  const request=JSON.stringify(body);
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:request,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
   keepalive:request.length<60000,signal:AbortSignal.timeout(12000)});
  if(response.status===409)return {conflict:true};
  if(!response.ok)throw Error('Sync unavailable');
  const result=await response.json();
  // Compressed reads can have a weak ETag. Blob conditional writes
  // require the original quoted version returned by the underlying store.
  if(typeof result.revision==='string')result.revision=result.revision.replace(/^W\//,'');
  return result;
 }
 // Canonical order avoids an upload when only the display order differs.
 function serialize(doc){
  return JSON.stringify(doc,(_,v)=>{
   if(!v||typeof v!=='object')return v;
   if(Array.isArray(v))return v;
   return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
  });
 }
 function canonical(doc){return serialize({...doc,history:[...doc.history].sort((a,b)=>a.id.localeCompare(b.id))})}
 async function client({seed,read,apply,request=post}){
  const {token,key}=await keys(seed);
  let revision='',known=null,waiting=null;
  async function pull(){
   // Retain a verified download while the user finishes a selection or
   // reflection. Wait for the edit without polling storage every keystroke.
   const reply=waiting||await request(token,{revision});
   if(typeof reply.revision!=='string')throw Error('Sync unavailable');
   if(reply.payload===null&&reply.revision===''){revision='';known=null;return}
   if(reply.payload===undefined&&reply.revision===revision&&known!==null)return;
   if(!reply.revision||typeof reply.payload!=='string')throw Error('Invalid revision');
   const doc=await sync.open(key,context,decode(reply.payload));
   try{await apply(doc)}catch(e){if(e.message==='Editing')waiting=reply;throw e}
   waiting=null;
   revision=reply.revision;known=canonical(doc);
  }
  async function exchange(refresh=true){
   for(let retry=0;retry<4;retry++){
    if(refresh||!revision||retry||waiting)await pull();
    const local=canonical(read());
    if(known===local)return;
    const payload=base64(await sync.seal(key,context,JSON.parse(local)));
    if(payload.length>3900000)throw Error('Sync storage limit');
    const reply=await request(token,{revision,payload});
    if(reply.conflict)continue;
    if(!reply.revision)throw Error('Sync unavailable');
    revision=reply.revision;known=local;return;
   }
   throw Error('Sync busy');
  }
  return {exchange,dirty:()=>known!==canonical(read())};
 }
 function start(options){
  const {read,apply,seed,request,fallback}=options;
  let busy=null,timer=null,again=false,force=false,failures=0,lastActive=Date.now(),lastRead=0,engine;
  const stamp=()=>new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
  const schedule=(ms,refresh=false)=>{
   force||=refresh;
   clearTimeout(timer);
   timer=setTimeout(run,ms);
  };
  async function run(){
   if(busy){again=true;return busy}
   clearTimeout(timer);
   const refresh=force||!lastRead||Date.now()-lastRead>45000;
   force=false;
   busy=(async()=>{
    try{
     engine??=await client({read,apply,seed,request});
     await engine.exchange(refresh);
     if(refresh)lastRead=Date.now();
     failures=0;
     if(engine.dirty())again=true;
     else sync.status('Synced at '+stamp());
    }catch(e){
     force=true;
     if(e.message==='Editing'){again=true;return}
     failures++;
     sync.status(e.message==='Device storage full'?'Device storage full. Free space to save changes.':
      e.message==='Sync storage limit'?'Sync full. Changes are saved locally.':'Waiting to sync. Changes are saved locally.');
     if(fallback)await fallback().catch(()=>{});
    }
   })();
   try{await busy}finally{
    busy=null;
    const active=Date.now()-lastActive<180000&&!document.hidden&&document.hasFocus();
    if(again)schedule(2200);
    else if(!document.hidden)schedule(failures?Math.min(120000,10000*2**Math.min(4,failures-1)):active?45000:600000,true);
    again=false;
   }
  }
  sync.wake=()=>{lastActive=Date.now();schedule(150,true)};
  sync.changed=()=>{
   if(engine&&!engine.dirty())return;
   lastActive=Date.now();
   sync.status('Syncing…');
   schedule(1300);
  };
  sync.flush=async()=>{
   clearTimeout(timer);
   if(busy)await busy;
   if(!engine||engine.dirty())await run();
  };
  window.addEventListener('online',sync.wake);
  window.addEventListener('pagehide',()=>{if(engine?.dirty())void run()});
  window.addEventListener('focus',sync.wake);
  window.addEventListener('pageshow',sync.wake);
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)sync.wake();
   else if(engine?.dirty())void run();
  });
  document.addEventListener('pointerdown',()=>{
   if(Date.now()-lastActive>120000)sync.wake();
   lastActive=Date.now();
  },{passive:true});
  sync.status('Syncing…');
  sync.wake();
 }
 const api={start,client,keys,post,canonical,endpoint};
 if(typeof module!=='undefined')module.exports=api;else root.CloudSync=api;
})(globalThis);
