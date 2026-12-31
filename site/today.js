(()=>{
 const feeds=['news.gov.bc.ca','news.ubc.ca'];
 const sources=['BC Health · Release','UBC · Research news'];
 const today=()=>new Date().toLocaleDateString('en-CA');
 function parse(xml,source){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  return Array.from(doc.querySelectorAll('item'),item=>({
   title:item.querySelector('title')?.textContent.trim(),
   url:item.querySelector('link')?.textContent.trim(),
   date:Date.parse(item.querySelector('pubDate')?.textContent),source
  }));
 }
 function safe(item){
  try{
   const url=new URL(item.url);
   return item.title && url.protocol==='https:' && feeds[item.source]===url.host &&
    item.date<=Date.now() && item.date>Date.now()-45*86400000;
  }catch{return false}
 }
 async function headlines(container){
  let items=[];
  if(window.desktop){
   try{
    const cache=JSON.parse(localStorage.getItem('health-feed')||'null');
    items=cache?.items||[];
    if(cache?.day!==today()){
     const texts=await window.desktop.healthFeeds();
     const fresh=texts.flatMap(parse).filter(safe);
     if(fresh.length){
      items=fresh;
      localStorage.setItem('health-feed',JSON.stringify({day:today(),items}));
     }
    }
   }catch{}
  }else{
   try{ items=await (await fetch('news.json')).json() }catch{}
  }
  const seen=new Set();
  const list=items.filter(safe).sort((a,b)=>b.date-a.date).filter(item=>{
   if(seen.has(item.url))return false;
   seen.add(item.url);return true;
  }).slice(0,6);
  container.textContent=list.length?'':'No recent headlines available.';
  for(const item of list){
   const link=document.createElement('a');
   link.href=item.url;
   const label=document.createElement('small');
   label.textContent=sources[item.source]+' · '+new Date(item.date).toLocaleDateString('en-CA',{month:'short',day:'numeric'});
   link.append(label,item.title);
   container.append(link);
  }
 }
 const broad=new Set(['sheet-95','list-5-1','list-5-9','list-5-17','list-5-18','list-5-25','pdf-14','pdf-15','x42','r2','x55','x65']);
 const title=id=>issueBriefs.find(t=>t.id===id)?.title;
 const current=state=>issueBriefs.find(t=>t.id===state.topicCursor)||issueBriefs[0];
 const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 function aiLabel(q){return q?.sourceLabel==='AI-generated'?q.sourceLabel:''}
 function stationCaption(topic,id,q){
  const note=topic.stationNotes?.[id] || (broad.has(id)?'General prompt':'');
  const source=id.startsWith('sheet-')?'Question Bank · E'+id.slice(6):'';
  const caption=[aiLabel(q),source,note].filter(Boolean).join(' · ');
  return caption?'<small>'+esc(caption)+'</small>':'';
 }
 // A general prompt can be assigned to several topics. Only credit the chosen one.
 function completed(state,topic){
  return state.practised?.includes(topic.id)||state.history.some(h=>h.topicId?h.topicId===topic.id:
   !broad.has(h.stationId)&&topic.stations.includes(h.stationId)&&issueBriefs.filter(t=>t.stations.includes(h.stationId)).length===1);
 }
 function next(state,id){
  const i=issueBriefs.findIndex(t=>t.id===id);
  const rest=issueBriefs.slice(i+1).concat(issueBriefs.slice(0,i));
  window.PracticeSync?.cursor(state);
  state.topicCursor=(rest.find(t=>!completed(state,t))||rest[0]).id;
 }
 function park(state){
  if(!state.session)return;
  (state.parked??=[]).push(state.session);
  state.session=null;
 }
 function activate(state,s){
  if(s===state.session)return;
  park(state);
  state.parked=state.parked.filter(item=>item!==s);
  state.session=s;
 }
 function active(state){
  return [state.session,...(state.parked||[])].filter(Boolean);
 }
 function switchButton(state){
  const n=active(state).length;
  return n?`<button class="switch-sessions" type="button" aria-haspopup="dialog">Switch sessions <span>${n}</span></button>`:'';
 }
 function bindSwitch(root,{state,station,resume,setup,hold}){
  const trigger=root.querySelector('.switch-sessions');
  if(!trigger)return;
  trigger.onclick=()=>{
   hold?.();
   const dialog=document.createElement('dialog');
   dialog.className='session-picker';
   dialog.setAttribute('aria-labelledby','picker-title');
   dialog.innerHTML='<div class="picker-top"><h2 id="picker-title">Switch sessions</h2><button aria-label="Close" class="picker-close">×</button></div>';
   dialog.querySelector('.picker-close').onclick=()=>dialog.close();
   const previous=root.querySelector('.switch-sessions');
   dialog.onclose=()=>{dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true})};
   for(const s of active(state)){
    const review=s.phase==='review',position=review?s.reviewIndex||0:s.index;
    const id=review?state.history.find(h=>h.id===s.completed[position])?.stationId:s.queue[s.index];
    const button=document.createElement('button');
    button.className='resume-previous';
    const context=document.createElement('small');
    const phase=({read:'Read',answer:'Respond',transition:'Reset',review:'Review'})[s.phase]||s.phase;
    const length=review?s.completed.length:s.queue.length;
    context.textContent=[s===state.session?'Current':'',phase,(position+1)+'/'+length,review?'':MMI.formatTime(s.remaining??s.left)+' left'].filter(Boolean).join(' · ');
    const label=document.createElement('strong');
    label.textContent=station(id)?.title||'Saved session';
    button.append(context,label);
    const detail=document.createElement('small');
    const mode=s.settings?.partner===true||s.settings?.partner==='Partner'?'Partner':'Solo';
    const started=s.startedAt&&new Date(s.startedAt).toLocaleString('en-CA',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
    detail.textContent=[aiLabel(station(id)),title(s.topicId),s.settings?mode:'',started].filter(Boolean).join(' · ');
    if(detail.textContent)button.append(detail);
    button.onclick=()=>{dialog.close();resume(s)};
    dialog.append(button);
   }
   const add=document.createElement('button');
   add.className='picker-new';
   add.textContent='New practice session';
   add.onclick=()=>{dialog.close();setup()};
   if(state.session)dialog.append(add);
   document.body.append(dialog);
   dialog.showModal();
  };
 }
 function show(root,{state,station,save,resume,start,setup}){
  const topic=current(state);
  const sessions=active(state);
  const done=issueBriefs.filter(t=>completed(state,t)).length;
  const sessionFor=id=>sessions.find(s=>s.phase!=="review"&&s.topicId===topic.id&&s.queue[s.index]===id);
  const [news,...evidence]=topic.links;
  const link=([name,url])=>`<a href="${url}">${esc(name)} <span aria-hidden="true">↗</span></a>`;
  const status=t=>completed(state,t)?'Practised':sessions.some(s=>s.topicId===t.id)?'In progress':state.skipped?.includes(t.id)?'Skipped':'To do';
  const row=t=>`<button data-topic="${t.id}" aria-current="${t===topic}"><span>${esc(t.title)}</span><small>${status(t)==='Practised'?'✓ ':''}${status(t)}</small></button>`;
  const figure=(line,index)=>{
   const [before,number,after]=line.split('~');
   const [source,url]=topic.links[topic.statSources[index]];
   // Keep source labels out of the text used for saved highlight offsets.
   return `<li>${esc(before)}<strong>${esc(number)}</strong>${esc(after)}<a class="figure-source" href="${esc(url)}" title="${esc(source)}" aria-label="Source for ${esc(number)} · ${esc(source)}"></a></li>`;
  };
  const bullet=line=>`<li>${esc(line)}</li>`;
  const groups=[...new Set(issueBriefs.map(t=>t.group))];
  root.innerHTML=`<section class="daily">
   <div class="topic-index" hidden>
    <button class="reader-action" id="back-topic">← Back to reading</button>
    <h1>All topics</h1>
    <div class="progress-count">${done} of ${issueBriefs.length} practised</div>
    ${groups.map(group=>`<section><h2>${group}</h2>${issueBriefs.filter(t=>t.group===group).map(row).join('')}</section>`).join('')}
   </div>
   <div class="reader">
    <div class="reading-bar">
     <button class="reader-action" id="show-topics">☰ &nbsp;All topics <span>${done}/${issueBriefs.length}</span></button>
     ${switchButton(state)}
     <button class="reader-action" id="skip-topic">Skip →</button>
    </div>
    <div class="reading-grid">
     <article>
      <div class="subject">${topic.group}</div>
      <h1>${esc(topic.title)}</h1>
      <section class="numbers"><h2>Key figures</h2><ul>${topic.stats.map(figure).join('')}</ul></section>
      ${topic.points.map(([label,lines])=>`<section class="study"><h2>${esc(label)}</h2><ul>${lines.map(bullet).join('')}</ul></section>`).join('')}
      <div class="pages">${topic.pages}</div>
     </article>
     <div class="resources">
      <section class="assignments"><h2>Practice</h2>
      ${topic.stations.map(id=>`<button data-station="${id}"><span>${esc(station(id).title)}${stationCaption(topic,id,station(id))}</span><small>${sessionFor(id)?'Resume':state.seen?.includes(id)||state.history.some(h=>h.stationId===id&&(h.topicId===topic.id||(!h.topicId&&completed(state,topic))))?'Retry':'Start'} →</small></button>`).join('')}</section>
      <section><h2>In the news</h2>${link(news)}
      <details><summary>Evidence (${evidence.length})</summary>${evidence.map(link).join('')}</details></section>

     </div>
    </div>
    <section class="feed"><h2>Health news</h2><div class="stories" aria-live="polite">Checking headlines…</div>
    <a href="https://www.cbc.ca/news/health">CBC Health ↗</a></section>
   </div>
  </section>
  <button type="button" class="highlight-action" hidden>Highlight</button>`;
  window.bindReadingHighlights(root,topic.id,state,save);
  const reader=root.querySelector('.reader'),index=root.querySelector('.topic-index');
  reader.after(index);
  const toggle=open=>{
   root.querySelector('.highlight-action').hidden=true;
   reader.hidden=open;index.hidden=!open;
   window.scrollTo(0,0);
   root.querySelector(open?'#back-topic':'#show-topics').focus({preventScroll:true});
  };
  root.querySelector('#show-topics').onclick=()=>toggle(true);
  root.querySelector('#back-topic').onclick=()=>toggle(false);
  index.onkeydown=e=>{if(e.key==='Escape')toggle(false)};
  bindSwitch(root,{state,station,resume,setup});
  function refresh(){save();show(root,{state,station,save,resume,start,setup});window.scrollTo(0,0)}
  for(const b of root.querySelectorAll('[data-topic]'))b.onclick=()=>{state.topicCursor=b.dataset.topic;window.PracticeSync?.cursor(state);refresh()};
  root.querySelector('#skip-topic').onclick=()=>{
   if(!completed(state,topic)&&!state.skipped?.includes(topic.id))(state.skipped??=[]).push(topic.id);
   next(state,topic.id);refresh();
  };
  for(const b of root.querySelectorAll('[data-station]'))b.onclick=()=>{
   const id=b.dataset.station,s=sessionFor(id);
   if(s)resume(s);else start(id,topic.id,b);
  };
  root.querySelector('.daily').onclick=e=>{
   const link=e.target.closest('a');
   if(!link)return;
   e.preventDefault();
   if(window.desktop)window.desktop.openSource(link.href);
   else window.open(link.href,'_blank','noopener,noreferrer');
  };
  headlines(root.querySelector('.stories'));
 }
 // Progress is independent of local reviews and timers. Use stable IDs, never free text.
 function progress(state,station){
  const done=issueBriefs.filter(t=>completed(state,t)).map(t=>t.id);
  const stations=[...new Set([...(state.seen||[]),...state.history.map(h=>h.stationId)])].filter(id=>!station||station(id)&&!station(id).retired);
  return ['mmi1',done.join(','),stations.join(','),(state.skipped||[]).join(','),current(state).id].join('/');
 }
 function mergeProgress(state,value,station){
  const parts=value.trim().split('/');
  if(parts.length!==5||parts[0]!=='mmi1'||value.length>12000)throw Error('Invalid progress code');
  const ids=s=>s?s.split(','):[];
  const [,done,seen,skipped,cursor]=parts;
  if(![...ids(done),...ids(skipped),cursor].every(title)||!ids(seen).every(id=>/^[a-z0-9-]+$/.test(id)&&station(id)))throw Error('Unknown topic or station');
  const union=(a,b)=>[...new Set([...(a||[]),...ids(b)])];
  state.practised=union(state.practised,done);
  state.skipped=union(state.skipped,skipped);
  state.seen=union(state.seen,seen);
  state.topicCursor=cursor;window.PracticeSync?.cursor(state);
  if(completed(state,current(state)))next(state,cursor);
 }
 function sync(root,state,station,save){
  const button=root.querySelector('#sync-progress');
  if(!button)return;
  button.onclick=async()=>{
   const dialog=document.createElement('dialog');
   dialog.className='session-picker progress-picker';
   dialog.innerHTML=`<div class="picker-top"><h2>Sync progress</h2><button aria-label="Close" class="picker-close">×</button></div>
   <p class="sync-state" data-sync-status aria-live="polite"></p>
   <p>Automatic sync includes highlights, topics, practice history and reflections. The app encrypts them before upload. Timers, recordings, transcripts and AI feedback stay on this device.</p>
   ${window.desktop?'<div class="mobile-qr">Preparing private phone link…</div>':''}
   <details class="manual-sync"><summary>Transfer progress manually</summary><p>Codes include topics, skips and station completion only.</p>
   <button class="picker-new copy-progress">Copy progress code</button>
   <label>Code from another device<textarea rows="2" maxlength="12000" autocomplete="off" spellcheck="false"></textarea></label>
   <button class="picker-new merge-progress">Merge progress</button></details><div role="status"></div>`;
   const status=dialog.querySelector('[role=status]');
   dialog.querySelector('[data-sync-status]').textContent=window.PracticeSync?.message||(window.desktop?'Pair your phone':'Scan the private code in Reflection log → Sync progress on your Mac.');
   if(!window.PracticeSync?.wake&&!window.desktop)dialog.querySelector('.manual-sync').open=true;
   window.PracticeSync?.wake?.();
   const code=progress(state,station);
   dialog.querySelector('.picker-close').onclick=()=>dialog.close();
   dialog.onclose=()=>dialog.remove();
   dialog.querySelector('.copy-progress').onclick=async()=>{
    try{await navigator.clipboard.writeText(code);status.textContent='Progress code copied.'}
    catch{const box=dialog.querySelector('textarea');box.value=code;box.select();status.textContent='Copy the selected code.'}
   };
   dialog.querySelector('.merge-progress').onclick=()=>{
    try{
     mergeProgress(state,dialog.querySelector('textarea').value,station);
     save();status.textContent='Progress merged. Open Today to continue.';
    }catch{status.textContent='Invalid progress code. Copy the complete code and try again.'}
   };
   document.body.append(dialog);
   dialog.showModal();
   if(window.desktop){
    const qr=dialog.querySelector('.mobile-qr');
    try{
     const {image,url}=await window.desktop.phoneLink(code);
     const img=document.createElement('img');
     img.src=image;img.alt='Private QR code to open MMI Studio on your phone';
     const copy=document.createElement('button');
     copy.textContent='Copy private phone link';
     copy.onclick=async()=>{try{await navigator.clipboard.writeText(url);status.textContent='Private link copied.'}catch{status.textContent='Scan the QR code with your phone.'}};
     qr.textContent='Scan once in Chrome to pair your phone. Keep this code private. It unlocks your practice history.';
     qr.append(img,copy);
    }catch{qr.textContent='Phone link unavailable on this Mac.'}
   }
  };
 }
 window.Today={aiLabel,progress,mergeProgress,sync,switchButton,bindSwitch,title,current,show,park,activate,next,completed};
})();
