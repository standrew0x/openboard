import {sectionContains,layoutColumns,visibleHeight} from './board-view.js';

const idsFor=board=>{
  const sections=board.sections||[],valid=new Set(sections.map(s=>s.id));
  const stored=[...new Set((board.presentation||[]).filter(id=>valid.has(id)))];
  return stored.length?stored:sections.map(s=>s.id);
};
export function presentationSlides(board,ids=null){
  const sections=new Map((board.sections||[]).map(s=>[s.id,s]));
  const ordered=ids===null?idsFor(board):[...new Set(ids)].filter(id=>sections.has(id));
  return ordered.length?ordered.map(id=>({id,title:sections.get(id).title})): [{id:null,title:board.title}];
}
export function presentationBoard(original,id){
  const board=structuredClone(original);layoutColumns(board);
  if(id){const section=(board.sections||[]).find(s=>s.id===id);if(!section)throw Error('That section is no longer available.');
    board.items=board.items.filter(item=>sectionContains(board,section,item));
    const ids=new Set(board.items.map(i=>i.id));for(const i of board.items)if(i.columnId&&!ids.has(i.columnId))delete i.columnId;
    board.sections=[{...section,collapsed:false}];board.connections=(board.connections||[]).filter(c=>ids.has(c.from)&&ids.has(c.to));
    return {board,bounds:section};
  }
  board.sections=(board.sections||[]).map(s=>({...s,collapsed:false}));
  const extents=[...board.items.map(i=>({...i,h:visibleHeight(i)})),...board.sections];
  if(!extents.length)return {board,bounds:{x:0,y:0,w:720,h:480}};
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const i of extents){minX=Math.min(minX,i.x);minY=Math.min(minY,i.y);maxX=Math.max(maxX,i.x+i.w);maxY=Math.max(maxY,i.y+i.h);}
  return {board,bounds:{x:minX,y:minY,w:Math.max(100,maxX-minX),h:Math.max(100,maxY-minY)}};
}
export function presentationCamera(bounds,width,height){
  const usableW=Math.max(100,width-100),usableH=Math.max(100,height-164),z=Math.max(.08,Math.min(3,usableW/bounds.w,usableH/bounds.h));
  return {z,x:(width-bounds.w*z)/2-bounds.x*z,y:(height-80-bounds.h*z)/2-bounds.y*z};
}
export function initPresentation(c){
  const {$,state,viewing,modal,head,escape:esc,toast,remember,change,flush,endEditing,render,cameraRender,clearControls,busy}=c;
  const bar=document.createElement('section');bar.id='presentation-controls';bar.hidden=true;bar.setAttribute('aria-label','Presentation navigation');
  bar.innerHTML='<div class="present-caption"><span id="present-count" aria-live="polite"></span><strong id="present-title"></strong></div><div class="present-controls"><button id="present-prev" aria-label="Previous slide" title="Previous (←)">‹</button><button id="present-next" aria-label="Next slide" title="Next (→)">›</button><span class="present-divider"></span><button id="present-fit" title="Fit slide (F)" aria-label="Fit slide">Fit</button><button id="present-exit" title="Exit presentation (Esc)">Exit</button></div>';
  $('workspace').append(bar);
  let session=null,starting=false;
  const pause=()=>{for(const v of $('world').querySelectorAll('video,audio'))v.pause();};
  function fitSlide(){if(!session)return;const rect=$('canvas').getBoundingClientRect();state.camera=presentationCamera(session.bounds,rect.width,rect.height);cameraRender();}
  function step(n){if(!session)return;gotoSlide(session.index+n);}
  function gotoSlide(index){
    if(!session||index<0||index>=session.slides.length)return;
    pause();session.index=index;const slide=session.slides[index],result=presentationBoard(session.original,slide.id);
    session.bounds=result.bounds;state.board=result.board;state.selected.clear();render();fitSlide();
    $('present-count').textContent=(index+1)+' / '+session.slides.length;$('present-title').textContent=slide.title;$('present-prev').disabled=index===0;$('present-next').disabled=index===session.slides.length-1;
  }
  async function start(ids){
    if(!state.board||starting||session||busy?.()){if(busy?.())toast('Finish the current import before presenting.');return;}starting=true;
    try{
      if(!viewing&&!await flush())return;
      endEditing();const original=state.board,slides=presentationSlides(original,ids);
      session={original,slides,index:0,camera:structuredClone(state.camera),selected:new Set(state.selected),focus:document.activeElement};
      clearControls();state.presentationActive=true;state.selected.clear();
      if($('dialog').open)$('dialog').close();document.body.classList.add('presentation-active');bar.hidden=false;gotoSlide(0);$('canvas').focus({preventScroll:true});
    }catch(e){toast(e.message);if(session)exit();}finally{starting=false;}
  }
  function exit(){
    if(!session)return;pause();const old=session;session=null;document.body.classList.remove('presentation-active');bar.hidden=true;state.presentationActive=false;state.board=old.original;state.selected=old.selected;state.camera=old.camera;render();cameraRender();const focus=old.focus?.isConnected&&!old.focus.closest('dialog')?old.focus:$('present-board');focus.focus?.({preventScroll:true});
  }
  function open(){
    if(!state.board||session||starting)return;
    if(viewing){start(null);return;}
    const b=state.board,sections=b.sections||[],selected=new Set(idsFor(b)),order=[...selected,...sections.map(s=>s.id).filter(id=>!selected.has(id))],byId=new Map(sections.map(s=>[s.id,s]));
    modal(head('Present this board')+'<p>Make a walkthrough from the named sections on this board. Choose the sequence, then present without editing tools. Viewers can use the same sequence independently.</p><div id="presentation-sequence" aria-label="Presentation slides"></div><p class="small" id="presentation-help"></p><div class="actions"><button id="presentation-entire">Present entire board</button>'+(sections.length?'<button id="presentation-save">Save sequence</button><button id="presentation-start" class="primary">Start presentation</button>':'')+'</div>');
    function paint(){
      $('presentation-sequence').innerHTML=order.length?order.map(id=>{const chosen=selected.has(id),at=order.filter(x=>selected.has(x)).indexOf(id);return '<div class="present-row'+(chosen?' chosen':'')+'" data-slide="'+esc(id)+'"><span class="slide-num">'+(chosen?String(at+1).padStart(2,'0'):'—')+'</span><label><input type="checkbox" data-slide-check="'+esc(id)+'" '+(chosen?'checked':'')+'><span>'+esc(byId.get(id).title)+'</span></label><div class="slide-order"><button data-slide-up="'+esc(id)+'" aria-label="Move '+esc(byId.get(id).title)+' earlier" '+(!chosen||at===0?'disabled':'')+'>↑</button><button data-slide-down="'+esc(id)+'" aria-label="Move '+esc(byId.get(id).title)+' later" '+(!chosen||at===selected.size-1?'disabled':'')+'>↓</button></div></div>';}).join(''):'<div class="present-empty"><strong>No named sections yet</strong><p>Use the Section tool to create an area, or present the whole canvas.</p></div>';
      $('presentation-help').textContent=sections.length?selected.size+' of '+sections.length+' sections selected. Use the arrows to reorder.':'You can create named sections at any time.';
      if($('presentation-start'))$('presentation-start').disabled=selected.size===0;if($('presentation-save'))$('presentation-save').disabled=selected.size===0;
      for(const el of $('presentation-sequence').querySelectorAll('[data-slide-check]'))el.onchange=()=>{if(el.checked)selected.add(el.dataset.slideCheck);else selected.delete(el.dataset.slideCheck);paint();};
      for(const [attr,delta] of [['slideUp',-1],['slideDown',1]])for(const el of $('presentation-sequence').querySelectorAll(attr==='slideUp'?'[data-slide-up]':'[data-slide-down]'))el.onclick=()=>{const id=el.dataset[attr],active=order.filter(x=>selected.has(x)),i=active.indexOf(id),other=active[i+delta];if(other){const a=order.indexOf(id),b=order.indexOf(other);[order[a],order[b]]=[order[b],order[a]];paint();$('presentation-sequence').querySelector('[data-slide="'+id+'"] button'+(delta<0?'[data-slide-up]':'[data-slide-down]'))?.focus();}};
    }
    const chosen=()=>order.filter(id=>selected.has(id));
    async function saveSequence(){
      if(state.board!==b)return false;const seq=chosen();
      if(JSON.stringify(b.presentation||[])!==JSON.stringify(seq)){remember();b.presentation=seq;change();}
      return await flush();
    }
    $('presentation-entire').onclick=()=>start([]);
    if($('presentation-start'))$('presentation-start').onclick=async()=>{const seq=chosen();if(await saveSequence())start(seq);};
    if($('presentation-save'))$('presentation-save').onclick=async()=>{if(await saveSequence()){$('dialog').close();toast('Presentation sequence saved.');}};
    paint();
  }
  $('present-board').onclick=open;$('present-prev').onclick=()=>step(-1);$('present-next').onclick=()=>step(1);$('present-fit').onclick=fitSlide;$('present-exit').onclick=exit;
  // Capture ahead of the editor's shortcuts. Media controls retain native keyboard behavior.
  document.addEventListener('keydown',e=>{
    if(!session)return;const media=e.target.closest('video,iframe');if(media&&e.key!=='Escape'){e.stopImmediatePropagation();return;}
    if(e.key==='Tab'||(e.target.closest('#presentation-controls button')&&['Enter',' '].includes(e.key))){e.stopImmediatePropagation();return;}
    e.stopImmediatePropagation();
    if(e.key==='Escape'){e.preventDefault();exit();return;}
    if(['ArrowRight','PageDown',' '].includes(e.key)){e.preventDefault();step(1);}else if(['ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();step(-1);}else if(e.key==='Home'){e.preventDefault();gotoSlide(0);}else if(e.key==='End'){e.preventDefault();gotoSlide(session.slides.length-1);}else if(e.key.toLowerCase()==='f'){e.preventDefault();fitSlide();}
    else if(!e.target.closest('a,button'))e.preventDefault();
  },true);
  // Editing widgets don't operate during a presentation. Native video and the source links do.
  for(const event of ['dblclick','contextmenu','drop','dragover','dragenter'])$('canvas').addEventListener(event,e=>{if(session&&!e.target.closest('video,iframe')){e.stopImmediatePropagation();e.preventDefault();}},true);
  for(const event of ['copy','cut','paste'])document.addEventListener(event,e=>{if(session){e.stopImmediatePropagation();e.preventDefault();}},true);
  $('canvas').addEventListener('click',e=>{if(session&&e.target.closest('input,textarea,select,button,[contenteditable=true]')&&!e.target.closest('.link-preview,video,iframe,.audio-player')){e.preventDefault();e.stopImmediatePropagation();}},true);
  window.addEventListener('resize',()=>{if(session)fitSlide();});
  function revoke(){if(session){pause();session=null;state.presentationActive=false;state.selected.clear();document.body.classList.remove('presentation-active');bar.hidden=true;} $('present-board').disabled=true;}
  return {open,exit,revoke,active:()=>!!session};
}
