'use strict';
(()=>{
 const sync=window.PracticeSync;
 const slot='mmi-pair:'+location.pathname.replace(/index\.html$/,'');
 const ipv4=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)&&/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)&&ip.split('.').every(s=>Number(s)<256&&String(Number(s))===s);
 const local=name=>/^[a-z0-9-]{1,63}\.local$/.test(name);
 function configure(params){
  if(!params.has('pair'))return;
  const pair={key:params.get('pair'),host:params.get('host')||'',local:params.get('local')||''};
  if(!/^[a-zA-Z0-9_-]{43}$/.test(pair.key))throw Error('Invalid pairing link');
  const previous=JSON.parse(localStorage.getItem(slot)||'null');
  if(previous&&previous.key!==pair.key)throw Error('Different pairing key');
  localStorage.setItem(slot,JSON.stringify(pair));
 }
 function start({state,station,save,redraw}){
  let pair;
  try{pair=JSON.parse(localStorage.getItem(slot))}catch{}
  if(!pair)return;
  const opts={phone:true,station,topic:Today.title};
  const hosts=[pair.host,pair.local].filter(h=>ipv4(h)||local(h));
  let preferred=hosts[0];
  const read=()=>sync.snapshot(state,station);
  let unsaved=false;
  async function apply(doc){
   if(sync.busy())throw Error('Editing');
   const oldTopic=state.topicCursor;
   const changes=sync.merge(state,doc,opts);
   if(unsaved||Object.values(changes).some(Boolean)){
    unsaved=!save(true);
    redraw(changes,oldTopic);
    if(unsaved)throw Error('Device storage full');
   }
  }
  async function contact(host,key,nonce,body){
   const response=await fetch('http://'+host+':43819/mmi/v1',{
    method:'POST',targetAddressSpace:'local',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    cache:'no-store',headers:{'Content-Type':'application/octet-stream'},body,signal:AbortSignal.timeout(7000)
   });
   if(!response.ok)throw Error('Mac unavailable');
   const bytes=new Uint8Array(await response.arrayBuffer());
   return sync.open(key,'mmi/reply/1/'+nonce,bytes);
  }
  async function fallback(){
   if(!hosts.length||document.hidden)return;
   const key=await sync.importKey(pair.key);
   const nonce=crypto.randomUUID();
   const body=await sync.seal(key,'mmi/request/1',{nonce,doc:read()});
   for(const host of new Set([preferred,...hosts])){
    let doc;
    try{doc=await contact(host,key,nonce,body)}catch{continue}
    preferred=host;
    await apply(doc);
    sync.status('Synced over Wi-Fi at '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
    return;
   }
  }
  CloudSync.start({read,apply,seed:pair.key,fallback});
 }
 window.PhoneSync={start,configure};
})();
