const version='6e94e7a11951beb0',files=["./","index.html","unlock.js","content.bin","mobile.js","core.js","highlights.js","today.js","news.json","mobile.css","today.css","manifest.webmanifest","192.png","512.png"];
const prefix='mmi-'+self.registration.scope+'-';
const name=prefix+version;
self.addEventListener('install',event=>event.waitUntil(caches.open(name).then(cache=>cache.addAll(files))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const old of await caches.keys())if(old.startsWith(prefix)&&old!==name)await caches.delete(old);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||!request.url.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{
  const cache=await caches.open(name);
  const cached=await cache.match(request,{ignoreSearch:true});
  if(cached&&!request.url.endsWith('/news.json'))return cached;
  try{
   const live=await fetch(request,{cache:'no-cache'});
   if(live.ok&&request.url.endsWith('/news.json'))await cache.put(request,live.clone());
   return live.ok?live:cached||live;
  }catch{return cached||Response.error()}
 })());
});
