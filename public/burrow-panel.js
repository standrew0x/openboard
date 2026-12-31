import { uiIcon } from './studio.js';
import { embedSpec } from './embeds.js';
import { visibleHeight } from './board-view.js';
import { layoutMedia } from './phase-media.js';

const clock=ms=>{const s=Math.round(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
/** Card size for a reference: media keeps its shape, links match a pasted link. */
export function cardSize({type,url,width,height}){
 if(type==='link'){const spec=embedSpec(url);return spec?{w:480,h:['Instagram','Pinterest','X'].includes(spec.provider)?560:440}:{w:360,h:220};}
 if(type==='audio')return {w:340,h:128};
 const ratio=width>0&&height>0?height/width:9/16,w=Math.round(Math.max(240,Math.min(480,620/ratio)));
 return {w,h:Math.round(Math.max(170,Math.min(900,w*ratio+60)))};
}

/** Browse the paired Burrow library beside the board. Owner window only; never created in a shared view. */
export function initBurrowPanel({$,state,api,request,toast,uid,remember,render,change,endEditing,select,fit,worldPoint,centerPoint,isGesturing}){
 const canvas=$('canvas'),panel=$('burrow-panel'),ghosts=$('media-drop-ghosts');
 const toggle=make('button','library-command');toggle.id='burrow-toggle';toggle.title='Browse Burrow (B)';toggle.setAttribute('aria-controls','burrow-panel');toggle.setAttribute('aria-expanded','false');
 toggle.innerHTML='<span class="command-icon">'+uiIcon('burrow')+'</span><span>Burrow</span><kbd>B</kbd>';
 $('content-search-button').after(toggle);
 panel.innerHTML=`<div class="burrow-head"><h2>Burrow</h2><button id="burrow-close" class="icon-button" aria-label="Close Burrow panel">${uiIcon('close')}</button></div>
  <div id="burrow-tools" hidden><input id="burrow-search" type="search" maxlength="200" placeholder="Search references" aria-label="Search Burrow references" autocomplete="off" spellcheck="false">
  <select id="burrow-board" aria-label="Burrow board"></select></div>
  <p id="burrow-status" role="status"></p>
  <div id="burrow-list" tabindex="-1"><div id="burrow-grid" role="group" aria-label="Burrow references"></div><div id="burrow-more" aria-hidden="true"></div></div>
  <div id="burrow-empty" hidden></div><p id="burrow-hint" hidden>Drag onto the board, or press to add to the middle.</p>`;
 const grid=$('burrow-grid'),status=$('burrow-status'),empty=$('burrow-empty'),search=$('burrow-search'),boards=$('burrow-board');
 let open=false,generation=0,next=null,loading=false,stamp='',dragging=null,timer=0,poll=0,refs=new Map(),thumbs=new Map();
 const adding=new Set();
 const existing=key=>state.board?.items.find(i=>i.origin?.app==='burrow'&&i.origin.key===key);

 // Thumbnails need the owner key, so they are fetched here instead of through an address in the page.
 async function loadThumb(tile){
  const hash=tile.dataset.thumb;if(!hash)return;
  if(!thumbs.has(hash))thumbs.set(hash,fetch('/api/burrow/library/thumbs/'+hash,{headers:{'X-Openboard-Key':state.key}}).then(async r=>r.ok?URL.createObjectURL(await r.blob()):null).catch(()=>null));
  const url=await thumbs.get(hash);if(!url||!tile.isConnected)return;
  const img=make('img');img.alt='';img.draggable=false;img.onload=()=>tile.querySelector('.burrow-thumb').classList.add('ready');img.src=url;tile.querySelector('.burrow-thumb').prepend(img);
 }
 const seen=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){seen.unobserve(e.target);loadThumb(e.target);}},{root:$('burrow-list'),rootMargin:'400px'});
 const more=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadMore();},{root:$('burrow-list'),rootMargin:'700px'});
 more.observe($('burrow-more'));
 function dropThumbs(){for(const pending of thumbs.values())pending.then(url=>url&&URL.revokeObjectURL(url));thumbs=new Map();}

 function tile(ref){
  const node=make('button','burrow-tile');node.type='button';node.draggable=true;node.dataset.id=ref.id;if(ref.thumb)node.dataset.thumb=ref.thumb;
  const thumb=make('span','burrow-thumb');thumb.innerHTML=uiIcon(ref.kind==='video'?'film':'picture');
  if(ref.duration)thumb.append(make('span','burrow-time',(ref.clip?'Clip ':'')+clock(ref.duration)));
  node.append(thumb,make('span','burrow-name',ref.name),make('span','burrow-source',ref.online?ref.source||'Online':ref.source||(ref.kind==='video'?'Video':'Image')));
  node.title=[ref.name,ref.note].filter(Boolean).join('\n');
  return node;
 }
 /** Marks what is already on this board. */
 function mark(){
  if(!open)return;const on=new Set((state.board?.items||[]).filter(i=>i.origin?.app==='burrow').map(i=>i.origin.key));
  for(const node of grid.children){const ref=refs.get(Number(node.dataset.id)),here=on.has(ref.key);node.classList.toggle('on-board',here);node.setAttribute('aria-label',ref.name+', '+(ref.kind==='video'?'video':'image')+(here?', already on this board':', add to board'));}
 }
 function showState(kind,text){
  $('burrow-tools').hidden=$('burrow-list').hidden=$('burrow-hint').hidden=kind!=='ready';
  empty.hidden=kind==='ready';status.hidden=kind!=='ready';if(kind==='ready')return;
  empty.replaceChildren(make('p','',text));
  const button=(label,action,primary)=>{const b=make('button',primary?'primary':'',label);b.type='button';b.onclick=action;empty.append(b);};
  if(kind==='unpaired')button('Connect Burrow',()=>$('sidebar-burrow').click(),true);
  else{if(['waiting','missing'].includes(kind)&&window.openboardDesktop?.openBurrow)button('Open Burrow',()=>openBurrow(),kind==='waiting');button('Try again',()=>refresh(true));}
 }
 async function openBurrow(key){
  if(!window.openboardDesktop?.openBurrow){toast('Use the Openboard desktop window to open Burrow.',6500);return;}
  try{const result=await window.openboardDesktop.openBurrow(key);if(result.error)toast(result.error,7500);}catch{toast('Burrow could not be opened.',6500);}
 }
 async function refresh(force=false){
  clearTimeout(poll);if(!open)return;let info;
  try{info=await api('/api/burrow/library');}catch(e){info={state:'error',detail:e.message};}
  if(!open)return;
  if(info.state!=='ready'){generation++;stamp='';loading=false;next=null;grid.replaceChildren();refs.clear();showState(info.state,info.detail);if(['waiting','unpaired'].includes(info.state))poll=setTimeout(refresh,3000);return;}
  if(!force&&info.stamp===stamp)return;
  stamp=info.stamp;const chosen=boards.value;
  boards.replaceChildren(new Option('All references',''),...info.boards.map(b=>new Option(`${b.name} (${b.count})`,b.id)));
  boards.value=info.boards.some(b=>String(b.id)===chosen)?chosen:'';
  showState('ready');await load();
 }
 async function load(){
  const run=++generation;next=0;loading=false;seen.disconnect();
  await loadMore(run,true);
 }
 async function loadMore(run=generation,first=false){
  if(!open||loading||next===null||(!first&&next===0))return;loading=true;
  const query=new URLSearchParams({q:search.value.trim(),offset:next});if(boards.value)query.set('board',boards.value);
  try{
   const page=await api('/api/burrow/library/references?'+query);if(run!==generation||!open)return;
   if(first){grid.replaceChildren();refs=new Map();$('burrow-list').scrollTop=0;}
   for(const ref of page.items){if(refs.has(ref.id))continue;refs.set(ref.id,ref);const node=tile(ref);grid.append(node);seen.observe(node);}
   next=page.next;mark();
   const n=page.total.toLocaleString();status.textContent=page.total?n+(page.total===1?' reference':' references'):search.value.trim()?'No references match your search.':boards.value?'This Burrow board is empty.':'Your Burrow library is empty.';
  }catch(e){if(run!==generation||!open)return;if(e.status===409||e.status===503){loading=false;stamp='';refresh(true);return;}status.textContent=e.message;next=null;}
  finally{if(run===generation)loading=false;}
  // A short first page may leave the end of the list in view.
  if(run===generation&&next&&$('burrow-more').getBoundingClientRect().top<$('burrow-list').getBoundingClientRect().bottom+700)loadMore(run);
 }

 async function add(ref,point){
  if(!ref||!state.board||state.presentationActive||adding.has(ref.id))return;
  const placed=existing(ref.key);
  if(placed){reveal(placed);toast('This reference is already on the board.');return;}
  if(state.board.items.length>=2000){toast('This board is full. Remove some cards first.');return;}
  const boardId=state.board.id,tileNode=()=>grid.querySelector(`[data-id="${ref.id}"]`);adding.add(ref.id);tileNode()?.classList.add('adding');
  try{
   const {cards:[{card,width,height}]}=await request('/api/burrow/library/resolve','POST',{ids:[ref.id],mode:$('media-storage').value==='copy'?'copy':'reference'});
   while(isGesturing())await new Promise(r=>setTimeout(r,50));
   if(state.board?.id!==boardId||state.presentationActive){toast('The board changed before the reference was ready. Add it again.');return;}
   if(existing(ref.key))return;
   const size=cardSize({...card,width,height}),spot=point?{x:Math.round(point.x-size.w/2),y:Math.round(point.y-size.h/2)}
    :layoutMedia([size],centerPoint(),state.board.items.map(i=>({x:i.x,y:i.y,w:i.w,h:visibleHeight(i)})))[0];
   endEditing();remember();
   const item={id:uid(),color:'#ffffff',fontSize:20,html:'',...card,x:spot.x,y:spot.y,...size};
   state.board.items.push(item);state.selected=new Set([item.id]);render();change();mark();
   if(!point&&!inView(item))fit([item]);
   toast('Added from Burrow. Ctrl+Z to undo.');
  }catch(e){toast(e.message,7000);}
  finally{adding.delete(ref.id);tileNode()?.classList.remove('adding');}
 }
 function inView(item){const {x,y,z}=state.camera,l=x+item.x*z,t=y+item.y*z;return l>=0&&t>=0&&l+item.w*z<=canvas.clientWidth&&t+item.h*z<=canvas.clientHeight;}
 function reveal(item){select(item.id);if(!inView(item))fit([item]);}

 grid.addEventListener('click',e=>{const node=e.target.closest('.burrow-tile');if(node)add(refs.get(Number(node.dataset.id)));});
 grid.addEventListener('dragstart',e=>{
  const node=e.target.closest('.burrow-tile'),ref=node&&refs.get(Number(node.dataset.id));if(!ref){e.preventDefault();return;}
  dragging=ref;e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('application/x-openboard-burrow',String(ref.id));
  const thumb=node.querySelector('.burrow-thumb');e.dataTransfer.setDragImage(thumb,thumb.offsetWidth/2,thumb.offsetHeight/2);node.classList.add('dragging');
 });
 grid.addEventListener('dragend',()=>{dragging=null;clearGhost();grid.querySelector('.dragging')?.classList.remove('dragging');});
 // Arrow keys move between references rather than nudging the selected card.
 grid.addEventListener('keydown',e=>{
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.key];if(!step||e.ctrlKey||e.metaKey||e.altKey)return;
  e.preventDefault();e.stopPropagation();const all=[...grid.children];all[all.indexOf(e.target.closest('.burrow-tile'))+step]?.focus();
 });
 function clearGhost(){ghosts.hidden=true;ghosts.replaceChildren();}
 function showGhost(point){
  const size=dragging.online?{w:480,h:440}:cardSize({type:dragging.kind,...dragging}),{x,y,z}=state.camera;
  const node=ghosts.firstElementChild||make('div','media-drop-ghost');
  node.style.cssText=`left:${x+(point.x-size.w/2)*z}px;top:${y+(point.y-size.h/2)*z}px;width:${size.w*z}px;height:${size.h*z}px`;
  if(!node.isConnected)ghosts.replaceChildren(node);ghosts.hidden=false;
 }
 // Only a drag that began in this panel counts, so other pages and apps cannot imitate one.
 for(const name of ['dragenter','dragover','dragleave','drop'])canvas.addEventListener(name,e=>{
  if(!dragging)return;e.stopImmediatePropagation();
  if(name==='dragleave'){if(!canvas.contains(e.relatedTarget))clearGhost();return;}
  if(state.presentationActive||!state.board)return;
  e.preventDefault();e.dataTransfer.dropEffect='copy';const point=worldPoint(e.clientX,e.clientY);
  if(name==='drop'){const ref=dragging;dragging=null;clearGhost();add(ref,point);}else showGhost(point);
 },true);

 function setOpen(value,focus=true){
  if(open===value)return;open=value;panel.hidden=!value;document.body.classList.toggle('burrow-open',value);toggle.setAttribute('aria-expanded',String(value));toggle.classList.toggle('active',value);
  localStorage.setItem('openboard-burrow-open',String(value));window.dispatchEvent(new Event('resize'));
  if(value){stamp='';refresh(true).then(()=>{if(focus&&!$('burrow-tools').hidden)search.focus({preventScroll:true});});}
  else{generation++;clearTimeout(poll);const inside=panel.contains(document.activeElement);grid.replaceChildren();refs.clear();dropThumbs();if(inside)toggle.focus();}
 }
 toggle.onclick=()=>setOpen(!open);$('burrow-close').onclick=()=>setOpen(false);
 search.oninput=()=>{clearTimeout(timer);timer=setTimeout(load,180);};
 search.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();grid.firstElementChild?.focus();}};
 boards.onchange=()=>load();
 panel.addEventListener('keydown',e=>{if(e.key!=='Escape')return;e.preventDefault();e.stopPropagation();if(e.target===search&&search.value){search.value='';load();}else setOpen(false);});
 document.addEventListener('keydown',e=>{if(e.key.toLowerCase()!=='b'||e.ctrlKey||e.metaKey||e.altKey||e.repeat||$('dialog').open||state.presentationActive||!state.board||document.body.classList.contains('focus-mode')||e.target.closest('input,textarea,select,[contenteditable=true]'))return;e.preventDefault();setOpen(!open);});
 // Pick up what changed in Burrow while this window was in the background.
 window.addEventListener('focus',()=>refresh());
 return {mark,openBurrow,restore:()=>{if(localStorage.getItem('openboard-burrow-open')==='true')setOpen(true,false);}};
}
