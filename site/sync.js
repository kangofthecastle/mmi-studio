// Shared by the two renderers. Persist the edit clocks alongside the visible
// data, so closing either app while offline doesn't lose a deletion.
(function(root){
 'use strict';
 const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(s);
 const unique=a=>[...new Set(a)].sort();
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function check(ok){if(!ok)throw Error('Invalid sync data')}
 const note=e=>e.note??e.reflection??[e.wentWell?'What worked: '+e.wentWell:'',e.next?'Improve next time: '+e.next:''].filter(Boolean).join('\n\n');
 const zero='0000000000000000.initial';
 function stamp(state){
  const meta=state.syncMeta;
  meta.clock=Math.max(Date.now(),meta.clock+1);
  return String(meta.clock).padStart(16,'0')+'.'+crypto.randomUUID();
 }
 function init(state){
  state.syncMeta??={clock:0,marks:{},cursor:zero};
  for(const e of state.history){
   // Old phone records have no attempt ID. Preserve identity across repeat imports.
   e.id??='phone-'+(e.sessionId||'legacy')+'-'+Number(new Date(e.date))+'-'+e.stationId;
  }
  for(const [topic,blocks] of Object.entries(state.highlights||{})){
   const target=state.syncMeta.marks[topic]??={};
   for(const [text,ranges] of Object.entries(blocks)){
    if(!Object.hasOwn(target,text))target[text]=ranges.map(([a,b])=>[a,b,true,zero]);
   }
  }
 }
 // Split at changed boundaries, retaining the latest edit for each stretch of
 // text. An erase stays in the map even after the last visible mark disappears.
 function combine(left,right){
  const points=[...new Set([...left,...right].flatMap(r=>r.slice(0,2)))].sort((a,b)=>a-b);
  const out=[];
  let i=0,j=0;
  for(let k=1;k<points.length;k++){
   const a=points[k-1],b=points[k];
   while(left[i]?.[1]<=a)i++;
   while(right[j]?.[1]<=a)j++;
   const x=left[i]?.[0]<=a?left[i]:null,y=right[j]?.[0]<=a?right[j]:null;
   const win=!x?y:!y||x[3]>=y[3]?x:y;
   if(!win)continue;
   const last=out.at(-1);
   if(last&&last[1]===a&&last[2]===win[2]&&last[3]===win[3])last[1]=b;
   else out.push([a,b,win[2],win[3]]);
  }
  return out;
 }
 function mark(state,topic,text,start,end,on){
  init(state);
  const target=state.syncMeta.marks[topic]??={};
  target[text]=combine(target[text]||[],[[start,end,on,stamp(state)]]);
 }
 function cursor(state){init(state);state.syncMeta.cursor=stamp(state)}
 function edit(state,e,value,phone){
  init(state);
  if(phone)e.note=value;else e.reflection=value;
  e.noteStamp=stamp(state);
 }
 function snapshot(s,station){
  init(s);
  const history=s.history.filter(e=>station(e.stationId)&&!station(e.stationId).retired).map(e=>({
   id:e.id,stationId:e.stationId,topicId:e.topicId||null,sessionId:e.sessionId||null,
   date:Number(new Date(e.date)),mode:e.mode==='partner'?'partner':'solo',early:!!e.early,
   note:note(e),stamp:e.noteStamp||zero
  }));
  return {version:1,history,marks:s.syncMeta.marks,cursor:s.topicCursor||null,cursorStamp:s.syncMeta.cursor,
   practiced:unique(s.practised||[]),seen:unique((s.seen||[]).filter(id=>station(id)&&!station(id).retired)),skipped:unique(s.skipped||[])};
 }
 function validate(doc,station,topic){
  check(doc?.version===1&&Array.isArray(doc.history)&&doc.history.length<=20000);
  const known=id=>validId(id)&&!!topic(id);
  const time=t=>typeof t==='string'&&/^\d{16}\.[a-z0-9-]{1,60}$/.test(t)&&Number(t.slice(0,16))<=Date.now()+86400000;
  check(time(doc.cursorStamp)&&(doc.cursor===null||known(doc.cursor)));
  for(const list of [doc.practiced,doc.skipped])check(Array.isArray(list)&&list.every(known));
  check(Array.isArray(doc.seen)&&doc.seen.every(id=>validId(id)&&station(id)));
  const ids=new Set();
  for(const e of doc.history){
   check(validId(e.id)&&!ids.has(e.id)&&validId(e.stationId)&&station(e.stationId)&&(!e.topicId||known(e.topicId)));
   check((e.sessionId===null||validId(e.sessionId))&&Number.isSafeInteger(e.date)&&e.date>0&&e.date<8640000000000000);
   check(['partner','solo'].includes(e.mode)&&typeof e.early==='boolean'&&typeof e.note==='string'&&e.note.length<=20000&&time(e.stamp));
   ids.add(e.id);
  }
  for(const [id,blocks] of Object.entries(doc.marks)){
   check(known(id));
   for(const [text,spans] of Object.entries(blocks)){
    check(!Object.hasOwn(Object.prototype,text)&&text.length<=16000&&Array.isArray(spans));
    let end=0;
    for(const r of spans){
     check(Array.isArray(r)&&r.length===4&&Number.isInteger(r[0])&&Number.isInteger(r[1])&&r[0]>=end&&r[0]<r[1]&&r[1]<=text.length&&typeof r[2]==='boolean'&&time(r[3]));
     end=r[1];
    }
   }
  }
 }
 function merge(s,doc,{phone,station,topic}){
  validate(doc,station,topic);
  init(s);
  const meta=s.syncMeta;
  const changed={history:false,reading:false,metadata:false};
  function observe(t){meta.clock=Math.max(meta.clock,Number(t.slice(0,16)))}
  observe(doc.cursorStamp);
  // A newly paired phone follows the Mac's initial position. Subsequent
  // changes are ordered by edit time, not by arrival time.
  if(doc.cursor&&(doc.cursorStamp>meta.cursor||(phone&&meta.cursor===zero&&doc.cursorStamp===zero)||!s.topicCursor)){
   if(s.topicCursor!==doc.cursor)changed.reading=true;
   if(meta.cursor!==doc.cursorStamp)changed.metadata=true;
   s.topicCursor=doc.cursor;meta.cursor=doc.cursorStamp;
  }
  for(const [key,list] of [['skipped',doc.skipped],['seen',doc.seen],['practised',doc.practiced]]){
   const union=unique([...(s[key]||[]),...list]);
   if(union.length!==(s[key]||[]).length){s[key]=union;changed.reading=true}
  }
  const entries=new Map(s.history.map(e=>[e.id,e]));
  for(const item of doc.history){
   observe(item.stamp);
   let e=entries.get(item.id);
   if(!e){
    e={id:item.id,stationId:item.stationId,sessionId:item.sessionId,topicId:item.topicId||undefined,
     mode:item.mode,early:item.early,date:phone?item.date:new Date(item.date).toISOString(),
     ...(phone?{note:item.note}:{ratings:{},reflection:item.note,notes:'',wentWell:'',next:''}),noteStamp:item.stamp};
    s.history.push(e);changed.history=changed.reading=true;
   }else if(item.stamp>(e.noteStamp||zero)){
    if(phone)e.note=item.note;else e.reflection=item.note;
    e.noteStamp=item.stamp;changed.history=true;
   }
  }
  if(changed.history)s.history.sort((a,b)=>(phone?-1:1)*(new Date(a.date)-new Date(b.date)||a.id.localeCompare(b.id)));
  for(const [id,blocks] of Object.entries(doc.marks)){
   const map=meta.marks[id]??={};
   for(const [text,spans] of Object.entries(blocks)){
    for(const r of spans)observe(r[3]);
    const merged=combine(map[text]||[],spans);
    if(equal(merged,map[text]))continue;
    map[text]=merged;
    const visible=[];
    for(const [a,b,on] of merged)if(on){
     if(visible.at(-1)?.[1]===a)visible.at(-1)[1]=b;
     else visible.push([a,b]);
    }
    const records=(s.highlights??={})[id]??={};
    if(visible.length)records[text]=visible;
    else delete records[text];
    if(!Object.keys(records).length)delete s.highlights[id];
    changed.reading=true;
   }
  }
  return changed;
 }
 // Each response is bound to a fresh request. Pairing keys never leave the
 // two devices after the user scans the QR code.
 const enc=new TextEncoder(),dec=new TextDecoder();
 async function importKey(value){
  const raw=Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  check(raw.length===32);
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 }
 async function seal(key,context,value){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},key,enc.encode(JSON.stringify(value))));
  const body=new Uint8Array(12+bytes.length);body.set(iv);body.set(bytes,12);return body;
 }
 async function open(key,context,body){
  check(body.length>=28&&body.length<=5_000_000);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:body.slice(0,12),additionalData:enc.encode(context)},key,body.slice(12))));
 }
 function busy(){
  const selection=window.getSelection();
  return (document.activeElement?.matches('textarea:not(.progress-picker textarea),input[type=text]')&&document.hasFocus())||
   (selection&&!selection.isCollapsed&&document.querySelector('.reading-grid article')?.contains(selection.anchorNode))||
   document.querySelector('.highlight-action:not([hidden])');
 }
 function status(message){
  api.message=message;
  for(const el of document.querySelectorAll('[data-sync-status]'))el.textContent=message;
 }
 function refreshReading(render,oldTopic,s){
  const list=document.querySelector('.topic-index:not([hidden])');
  const scroll=window.scrollY;
  const open=[...document.querySelectorAll('.reader details')].map(d=>d.open);
  render();
  if(list)document.querySelector('#show-topics')?.click();
  else if(oldTopic===s.topicCursor)document.querySelectorAll('.reader details').forEach((d,i)=>d.open=!!open[i]);
  window.scrollTo(0,list||oldTopic===s.topicCursor?scroll:0);
 }
 const api={busy,status,refreshReading,init,mark,cursor,edit,snapshot,merge,importKey,seal,open};
 if(typeof module!=='undefined')module.exports=api;else root.PracticeSync=api;
})(globalThis);
