// Saved ranges refer to a single unchanged paragraph, never to HTML or page position.
window.bindReadingHighlights = function(root,topicId,state,save){
 const article=root.querySelector('.reading-grid article');
 const tool=root.querySelector('.highlight-action');
 const blocks=[...article.querySelectorAll('h1,h2,li')];
 const records=state.highlights?.[topicId] || {};
 const keys=new Map(blocks.map(block=>[block,block.textContent]));
 const ranges=new Map();
 for(const block of blocks){
  const saved=records[keys.get(block)];
  ranges.set(block,Array.isArray(saved)?saved.filter(r=>Array.isArray(r)&&Number.isInteger(r[0])&&Number.isInteger(r[1])&&r[0]>=0&&r[0]<r[1]&&r[1]<=block.textContent.length):[]);
  paint(block);
 }
 // A selection can span bold lead-ins and several bullets. Keep that markup intact.
 function paint(block){
  for(const mark of block.querySelectorAll('mark'))mark.replaceWith(mark.textContent);
  block.normalize();
  if(!ranges.get(block).length)return;
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  let offset=0;
  for(const node of nodes){
   const end=offset+node.length;
   for(const [a,b] of ranges.get(block).slice().reverse()){
    if(b<=offset || a>=end)continue;
    const to=Math.min(b,end)-offset;
    if(to<node.length)node.splitText(to);
    const piece=node.splitText(Math.max(0,a-offset));
    const mark=document.createElement('mark');
    mark.dataset.start=a;
    mark.tabIndex=0;
    mark.setAttribute('role','button');
    mark.setAttribute('aria-label','Edit highlight, '+piece.data);
    piece.replaceWith(mark);
    mark.append(piece);
   }
   offset=end;
  }
 }
 function selectedParts(range){
  const parts=[];
  for(const block of blocks){
   if(!range.intersectsNode(block))continue;
   const prefix=document.createRange();
   prefix.selectNodeContents(block);
   let start=0,end=block.textContent.length;
   if(block.contains(range.startContainer)){
    prefix.setEnd(range.startContainer,range.startOffset);
    start=prefix.toString().length;
   }
   if(block.contains(range.endContainer)){
    prefix.setEnd(range.endContainer,range.endOffset);
    end=prefix.toString().length;
   }
   const text=block.textContent.slice(start,end);
   if(!text.trim())continue;
   start+=text.length-text.trimStart().length;
   end-=text.length-text.trimEnd().length;
   parts.push({block,start,end});
  }
  return parts;
 }
 function edit(list,start,end,erase){
  const result=[];
  for(const [a,b] of list){
   if(b<start||end<a)result.push([a,b]);
   else if(erase){
    if(a<start)result.push([a,start]);
    if(b>end)result.push([end,b]);
   }else{
    start=Math.min(start,a);
    end=Math.max(end,b);
   }
  }
  if(!erase)result.push([start,end]);
  return result.sort((a,b)=>a[0]-b[0]);
 }
 let pending,pressed=false;
 function close(){tool.hidden=true;pending=null}
 function position(){
  if(!pending)return;
  const anchor=pending.anchor;
  const box=anchor.getBoundingClientRect?.();
  if(!box)return;
  const {width,height}=tool.getBoundingClientRect();
  const mobile=window.matchMedia?.('(pointer:coarse)').matches;
  const bottom=document.querySelector('body > nav')?.getBoundingClientRect().top ?? innerHeight;
  const left=mobile?innerWidth/2:box.left+box.width/2;
  // Stay clear of Android's native text-selection menu and the navigation bar.
  const top=mobile?(box.top>bottom-125?16:bottom-height-14):
   box.top>height+16?box.top-height-10:box.bottom+10;
  tool.style.left=Math.max(8,Math.min(innerWidth-width-8,left-width/2))+'px';
  tool.style.top=Math.max(8,Math.min(bottom-height-8,top))+'px';
 }
 function offer(parts,anchor){
  const erase=parts.every(({block,start,end})=>ranges.get(block).some(([a,b])=>a<=start&&end<=b));
  pending={parts,erase,anchor};
  tool.textContent=erase?'Remove highlight':'Highlight';
  tool.hidden=false;
  position();
 }
 function selectionChanged(){
  if(pressed||document.activeElement===tool)return;
  const sel=window.getSelection();
  if(!sel?.rangeCount||sel.isCollapsed){
   if(pending?.anchor.nodeType!==Node.ELEMENT_NODE)close();
   return;
  }
  const range=sel.getRangeAt(0);
  if(!article.contains(range.commonAncestorContainer))return close();
  const parts=selectedParts(range);
  if(parts.length)offer(parts,range.cloneRange());
  else close();
 }
 tool.onpointerdown=e=>{pressed=true;e.preventDefault()};
 tool.onpointercancel=()=>{pressed=false};
 tool.onclick=()=>{
  pressed=false;
  if(!pending)return;
  const {parts,erase}=pending;
  close();
  window.getSelection().removeAllRanges();
  for(const {block,start,end} of parts){
   const next=edit(ranges.get(block),start,end,erase);
   ranges.set(block,next);
   if(next.length)records[keys.get(block)]=next;
   else delete records[keys.get(block)];
   paint(block);
  }
  state.highlights??={};
  if(Object.keys(records).length)state.highlights[topicId]=records;
  else delete state.highlights[topicId];
  save();
 };
 function inspect(mark){
  const block=mark.closest('li,h1,h2');
  const [start,end]=ranges.get(block).find(([a])=>a===Number(mark.dataset.start));
  offer([{block,start,end}],mark);
 }
 article.onclick=e=>{
  const mark=e.target.closest('mark');
  if(mark && window.getSelection().isCollapsed)inspect(mark);
 };
 const controller=new AbortController();
 const opts={signal:controller.signal};
 document.addEventListener('pointerdown',e=>{
  if(e.target!==tool){pressed=false;close()}
 },opts);
 document.addEventListener('selectionchange',selectionChanged,opts);
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape')close();
  if((e.key==='Enter'||e.key===' ')&&article.contains(e.target)&&e.target.matches('mark')){
   e.preventDefault();inspect(e.target);tool.focus({preventScroll:true});
  }
 },opts);
 window.addEventListener('scroll',position,opts);
 window.addEventListener('resize',position,opts);
 // Both app shells replace the root's contents when changing tabs or topics.
 const observer=new MutationObserver(()=>{
  if(!root.contains(article)){controller.abort();observer.disconnect()}
 });
 observer.observe(root,{childList:true});
};
