'use strict';
const $=selector=>document.querySelector(selector);
const main=$('main');
const station=id=>bank.find(q=>q.id===id);
const key='mmi:'+location.pathname.replace(/index\.html$/,'');
let state={history:[],session:null,settings:{type:'All',collection:'All',category:'All',count:1,read:120,speak:420,partner:'Solo'}};
let tab='today',deadline=0;
function warning(){
 $('#warning').hidden=false;
 $('#warning').textContent='Device storage unavailable. Changes may be lost when you close this page.';
}
try{
 const saved=JSON.parse(localStorage.getItem(key));
 if(saved)state=saved;
 if(state.session)state.session.settings??={...state.settings};
}catch{warning()}
function save(remote=false){
 if(remote!==true)window.PracticeSync?.changed?.();
 try{localStorage.setItem(key,JSON.stringify(state));return true}catch{warning();return false}
}
function pause(){
 if(!deadline)return;
 state.session.left=Math.max(0,deadline-Date.now());
 deadline=0;
 save();
}
function navigate(next){
 pause();
 tab=next;
 for(const button of document.querySelectorAll('nav button')){
  if(button.dataset.tab===tab)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
 window.scrollTo(0,0);
 if(tab==='today'){
  Today.show(main,{
   state,station,save,
   resume(s){Today.activate(state,s);save();navigate('practice')},
   start(id,topicId){Today.park(state);start([station(id)],1,topicId)},
   setup(){Today.park(state);save();navigate('practice')}
  });
 }else if(tab==='review')log();
 else if(state.session)run();
 else setup();
}
for(const button of document.querySelectorAll('nav button'))button.onclick=()=>navigate(button.dataset.tab);
const distinct=name=>['All',...new Set(bank.map(q=>q[name]))];
function field(name,label,values){
 return `<label>${label}<select id="${name}">${values.map(value=>`<option ${String(state.settings[name])===String(value)?'selected':''}>${value}</option>`).join('')}</select></label>`;
}
function bindSessionSwitch(){
 Today.bindSwitch(main,{
  state,station,
  hold(){suspend()},
  resume(s){Today.activate(state,s);save();navigate('practice')},
  setup(){Today.park(state);save();navigate('practice')}
 });
}
function setup(){
 const s=state.settings;
 main.innerHTML=`${Today.switchButton(state)}<h1>New session</h1>
 <div class="row">${field('partner','Practice with',['Solo','Partner'])}${field('count','Stations',[1,3,10])}</div>
 ${field('type','Station type',distinct('type'))}
 ${field('collection','Question set',distinct('collection'))}
 ${field('category','Practice focus',distinct('category'))}
 <details><summary id="timing"></summary>
 <div class="row"><label>Read (seconds)<input id="read" type="number" min="0" max="600" required value="${s.read}"></label>
 <label>Speak (seconds)<input id="speak" type="number" min="30" max="1200" required value="${s.speak}"></label></div></details>
 <p id="matches" class="meta"></p><button class="primary">Start session</button>`;
 bindSessionSwitch();
 function update(){
  const pool=bank.filter(q=>['category','type','collection'].every(name=>s[name]==='All'||s[name]===q[name]));
  const n=Math.min(pool.length,s.count);
  $('#timing').textContent=MMI.formatTime(s.read*1000)+' read · '+MMI.formatTime(s.speak*1000)+' speak';
  $('#matches').textContent=n?pool.length+' matching · '+n+' in this session':'No matches. Change a filter.';
  $('.primary').disabled=!n||!!main.querySelector(':invalid');
  $('.primary').onclick=()=>start(pool,n);
 }
 for(const el of main.querySelectorAll('select,input'))el.oninput=()=>{
  if(el.validity.valid){
   s[el.id]=typeof s[el.id]==='number'?Number(el.value):el.value;
   save();
  }
  update();
 };
 update();
}
function start(pool,n,topicId){
 if(!n||state.session)return;
 state.session={id:crypto.randomUUID(),startedAt:new Date().toISOString(),topicId,settings:{...state.settings},queue:MMI.chooseStations(pool,state.history,n,undefined,undefined,state.seen),index:0};
 navigateToStation();
}
function navigateToStation(){
 const s=state.session;
 s.follow=0;
 s.phase=s.settings.read?'Read':'Respond';
 s.left=(s.settings.read||s.settings.speak)*1000;
 navigate('practice');
 resumeClock();
}
function resumeClock(){
 deadline=Date.now()+state.session.left;
 save();
 tick();
}
function tick(){
 const s=state.session;
 if(!deadline||!s)return;
 const left=deadline-Date.now();
 if(left<=0){advance();return}
 $('time').textContent=MMI.formatTime(left);
 $('#pause').textContent='Pause';
}
function advance(){
 const s=state.session;
 deadline=0;
 if(s.phase==='Read'){
  s.left=s.settings.speak*1000;
  s.phase='Respond';
  run();
  resumeClock();
 }else if(s.phase==='Reset'){
  s.index++;
  navigateToStation();
 }else{
  state.history.unshift({id:s.id+'-'+s.index,mode:s.settings.partner==='Solo'?'solo':'partner',sessionId:s.id,topicId:s.topicId,stationId:s.queue[s.index],date:Date.now(),note:''});
  if(s.index+1===s.queue.length){
   const count=s.queue.length;
   if(s.topicId)Today.next(state,s.topicId);
   state.session=null;
   save();
   navigate('review');
   const entries=s.id?state.history.filter(item=>item.sessionId===s.id):state.history.slice(0,count);
   review(0,entries.length,s.topicId,entries);
  }else{
   s.phase='Reset';
   s.left=30000;
   run();
   resumeClock();
  }
 }
}
function run(){
 const s=state.session,q=station(s.queue[s.index]);
 window.scrollTo(0,0);
 main.innerHTML=`${Today.switchButton(state)}<div class="clock"><span>${s.index+1}/${s.queue.length} · ${s.phase}</span><time>${MMI.formatTime(s.left)}</time><button id="pause">${deadline?'Pause':'Resume'}</button></div>
 ${s.phase==='Reset'?'<h1>Take a breath</h1>':`
 <h1>${q.title}</h1><small>${s.topicId?Today.title(s.topicId)+" · ":""}${q.sourceLabel}</small><p class="prompt">${q.prompt}</p>${q.task?`<p><b>${q.task}</b></p>`:""}
 ${s.phase==='Respond'&&q.partner?`<details><summary>${s.settings.partner==='Solo'?'Role-play cues':'Partner card'}</summary>${q.partner}</details>`:''}
 ${s.phase==='Respond'&&q.followups.length?`<section class="panel"><p id="follow">${q.followups[s.follow-1]||''}</p><button id="more">Next follow-up</button></section>`:''}`}
 <button id="advance" class="primary">${{Read:'Start responding',Respond:'Finish response',Reset:'Next station'}[s.phase]}</button>
 <button class="end">End session</button>`;
 bindSessionSwitch();
 $('#pause').onclick=()=>{if(deadline){pause();$('#pause').textContent='Resume'}else resumeClock()};
 $('#advance').onclick=advance;
 if($('#more')){
  $('#more').hidden=s.follow>=q.followups.length;
  $('#more').onclick=()=>{
   $('#follow').textContent=q.followups[s.follow++];
   $('#more').hidden=s.follow>=q.followups.length;
   save();
  };
 }
 $('.end').onclick=()=>{
  pause();
  $('#pause').textContent='Resume';
  if(confirm('End this session? Completed stations stay in Review.')){
   state.session=null;
   save();
   navigate(s.topicId?'today':'practice');
  }
 };
}
function log(){
 main.innerHTML='<h1>Review</h1><button id="sync-progress">Sync progress</button><p class="meta" data-sync-status></p>';
 $('[data-sync-status]').textContent=PracticeSync.message||'Saved on this device';
 Today.sync(main,state,station,save);
 if(!state.history.length)main.insertAdjacentHTML('beforeend','<p>Your first debrief will appear here after practice.</p>');
 state.history.forEach((entry,i)=>{
  const button=document.createElement('button');
  button.className='log';
  button.textContent=station(entry.stationId).title;
  const date=document.createElement('small');
  date.textContent=[Today.aiLabel(station(entry.stationId)),new Date(entry.date).toLocaleString('en-CA')].filter(Boolean).join(' · ');
  button.append(date);
  button.onclick=()=>review(0,1,null,[entry]);
  main.append(button);
 });
}
let activeReview;
function review(i,count=1,topicId,entries=state.history){
 const entry=entries[i],q=station(entry.stationId);
 activeReview=entry;
 window.scrollTo(0,0);
 main.innerHTML=`<h1>${q.title}</h1><small>${q.sourceLabel}</small><details><summary>Prompt</summary>${q.prompt} ${q.task}</details>
 <article class="panel"><h2>A possible approach</h2>${q.approach||''}<ul>${q.review.map(line=>`<li>${line}</li>`).join('')}</ul></article>
 <label>Your reflection<textarea maxlength="20000"></textarea></label>
 <button class="primary">${i+1<count?'Next review':topicId?'Next topic':'All reflections'}</button>`;
 $('textarea').value=entry.note;
 $('textarea').oninput=e=>{PracticeSync.edit(state,entry,e.target.value,true);save()};
 $('.primary').onclick=()=>i+1<count?review(i+1,count,topicId,entries):navigate(topicId?'today':'review');
}
setInterval(tick,250);
function suspend(){
 if(deadline){pause();$('#pause').textContent='Resume'}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()});
window.addEventListener('pagehide',suspend);
if(window.incomingProgress){
 try{Today.mergeProgress(state,window.incomingProgress,station);save()}
 catch{$('#warning').hidden=false;$('#warning').textContent='Progress code was not recognized. Your local progress was kept.'}
}
// Pairing in Chrome can leave an older installed window in the background.
// Reopen from the saved state before that window can save a stale session.
let newerTab=false;
window.addEventListener('storage',event=>{
 if(event.key===key||event.key==='mmi-pair:'+location.pathname.replace(/index\.html$/,'')){
  newerTab=true;
  if(!document.hidden&&!deadline&&!PracticeSync.busy())location.reload();
 }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&newerTab)location.reload()});
PracticeSync.init(state);
navigate(state.session?'practice':'today');
PhoneSync.start({state,station,save,redraw(changes,oldTopic){
 if(tab==='today'&&changes.reading)PracticeSync.refreshReading(()=>navigate('today'),oldTopic,state);
 if(tab==='review'&&changes.history){
  if($('#sync-progress'))log();
  else if(activeReview&&$('textarea'))$('textarea').value=activeReview.note;
 }
}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js');
