'use strict';
window.addEventListener("hashchange",()=>{if(location.hash.startsWith("#key="))location.reload()});
(async()=>{
 const slot='mmi-key:'+location.pathname.replace(/index\.html$/,'');
 const params=new URLSearchParams(location.hash.slice(1));
 const key=params.get('key');
 const incoming=params.get('progress');
 if(location.hash)history.replaceState(null,'',location.pathname);
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js');
 const message=text=>{
  document.querySelector('nav').hidden=true;
  document.querySelector('main').textContent=text;
 };
 try{
  const previous=localStorage.getItem(slot);
  if(params.has('pair')&&(!key||(previous&&key!==previous)))return message('This code belongs to a different question bank. Open Sync progress on your Mac to pair.');
  const value=key||previous;
  if(!value)return message('Open Reflection log → Sync progress on your Mac and scan the private QR code to open MMI Studio.');
  const raw=Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const secret=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const response=await fetch('content.bin');
  if(!response.ok)throw Error();
  const bytes=new Uint8Array(await response.arrayBuffer());
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},secret,bytes.slice(12));
  const payload=JSON.parse(new TextDecoder().decode(plain));
  window.bank=payload.bank;
  window.issueBriefs=payload.topics;
  localStorage.setItem(slot,value);
  PhoneSync.configure(params);
  window.incomingProgress=incoming;
  const app=document.createElement('script');
  app.src='mobile.js';
  document.head.append(app);
 }catch{message('Could not open the question bank. Check your connection and scan the code in Reflection log → Sync progress again.')}
})();
