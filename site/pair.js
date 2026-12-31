// A previously installed worker can serve the old home page indefinitely
// while another tab is open. Activate the new offline cache before pairing.
(async()=>{
 const fragment=location.hash;
 history.replaceState(null,'',location.pathname);
 try{
  if(!fragment.startsWith('#key='))throw Error();
  if('serviceWorker' in navigator){
   const reg=await navigator.serviceWorker.register('./sw.js');
   await reg.update().catch(()=>{});
   const worker=reg.installing||reg.waiting;
   if(worker&&worker.state!=='activated'){
    await new Promise((resolve,reject)=>{
     const timer=setTimeout(reject,30000);
     const check=()=>{
      if(worker.state==='installed')worker.postMessage('activate-pairing');
      if(worker.state==='activated'){clearTimeout(timer);resolve()}
      if(worker.state==='redundant'){clearTimeout(timer);reject()}
     };
     worker.addEventListener('statechange',check);check();
    });
   }
  }
  location.replace('./'+fragment);
 }catch{document.querySelector('[role=status]').textContent='Close any other MMI Studio tabs and scan the Mac code again while online.'}
})();
