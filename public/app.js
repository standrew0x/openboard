import { initStudio, studioLibrary } from './studio.js';
import { initFeatures } from './features.js';
import { visibleHeight,isHidden } from './board-view.js';
import {initWorkspace,orderedBoards,readPref,writePref} from './workspace.js';
import { boundsOf,copyCards } from './geometry.js';
import { initInteraction,CLIP_PREFIX } from './interaction.js';
import { embedSpec } from './embeds.js';
import { initMediaVisibility } from './media-visibility.js';
import { initBurrowConnection } from './burrow-connection.js';
import { initBurrowPanel } from './burrow-panel.js';
import { normalizeLinkURL } from './links.js';
import {initOnboarding} from './onboarding.js';
import {initShareStatus} from './share-status.js';
import {initProduction,templateControls} from './production.js';
import {initHistoryWorkspace} from './history-workspace.js';
import {templateSeed} from './production-model.js';
import {initMediaWorkflow} from './phase-media.js';
import {applyTypography,initTypography} from './typography.js';
import {initPresentation} from './presentation.js';
import {initSpeech} from './speech.js';
import {audioMarkup,renderAudio,stopAudio} from './audio-card.js';
const $ = id => document.getElementById(id);
const icons = {
 link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2', external:'M14 3h7v7M21 3 10 14M10 3H3v18h18v-7', plus:'M12 5v14M5 12h14', board:'M4 4h6v16H4zM14 4h6v10h-6z', menu:'M4 6h16M4 12h16M4 18h16', arrow:'m5 3 14 10-7 1-4 7z', hand:'M8 11V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 7-7 7-2 0-4-1-5-3l-5-7a2 2 0 0 1 3-2l2 2', text:'M5 5h14M12 5v14M9 19h6', media:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 8h.01', undo:'M8 4 3 9l5 5M3 9h10a7 7 0 0 1 7 7v3', redo:'m16 4 5 5-5 5M21 9H11a7 7 0 0 0-7 7v3', minus:'M5 12h14', fit:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5', close:'m6 6 12 12M6 18 18 6', list:'M8 6h12M8 12h12M8 18h12M3 6h.01M3 12h.01M3 18h.01', share:'M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7', backup:'M5 3h14v18H5zM8 3v6h8V3M8 16h8', grip:'M7 6h.01M12 6h.01M17 6h.01M7 12h.01M12 12h.01M17 12h.01' };
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name] || icons.board}"/></svg>`;
for (const [id,name] of Object.entries({'library-toggle':'menu','select-tool':'arrow','pan-tool':'hand','add-note':'text','add-media':'media','add-link':'link','undo':'undo','redo':'redo','zoom-out':'minus','zoom-in':'plus','fit':'fit','close-inspector':'close'})) $(id).innerHTML=icon(name);
$('new-board').insertAdjacentHTML('afterbegin',icon('plus'));
$('share').insertAdjacentHTML('afterbegin',icon('share'));
document.querySelector('[data-format=insertUnorderedList]').innerHTML=icon('list');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = value => structuredClone(value);
const uid = () => crypto.randomUUID();
const viewerId = location.pathname.match(/^\/s\/([a-f0-9]{48})\/?$/)?.[1];
const viewing = !!viewerId;
const state = { presentationActive:false,board:null, boards:[], key:'', dataPath:'', selected:new Set(), history:[], future:[], mode:'select', epoch:0, savedEpoch:0, saving:null, timer:null, conflict:false, editing:null, camera:{x:80,y:70,z:1} };
const colors=['#ffffff','#fff3c8','#e4efdf','#f5e4de','#e1eaf4','#ede5f5'];
const colorNames=['White','Butter','Sage','Rose','Sky','Lilac'];
let toastTimer, gesture=null, spaceHeld=false, dragDepth=0, savedRange=null, uploadBusy=false, touchPoints=new Map(), pinch=null;
function toast(message, time=4500) { $('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,time); }
async function api(url,options={}) {
  const headers = { ...(options.body instanceof FormData ? {} : {'Content-Type':'application/json'}), ...(state.key ? {'X-Openboard-Key':state.key} : {}), ...options.headers };
  const response=await fetch(url,{...options,headers});
  const data=await response.json().catch(()=>({error:'The app could not read the response.'}));
  if(!response.ok) throw Object.assign(new Error(data.error || 'The operation failed.'),{status:response.status}); return data;
}
const request=(url,method,body)=>api(url,{method,body:JSON.stringify(body)});
function status(text,error=false) { $('save-status').dataset.state=error?'error':text.startsWith('Saved')?'saved':'busy';$('save-status').textContent=text;$('save-status').classList.toggle('error',error); }
const draftKey=id=>`openboard-draft-${id}`;
function keepDraft() { if(!state.board||viewing||state.savedEpoch>=state.epoch)return;try{localStorage.setItem(draftKey(state.board.id),JSON.stringify(state.board));}catch{toast('Browser recovery space is full. Keep this window open until “Saved on this computer” appears.',7000);} }
const snapshot=()=>JSON.stringify({items:state.board.items,trash:state.board.trash||[],connections:state.board.connections||[],sections:state.board.sections||[],views:state.board.views||[],presentation:state.board.presentation||null,burrowDestination:state.board.burrowDestination||''});
function remember(before=null) { if(viewing||state.presentationActive||!state.board)return;state.history.push(before||snapshot());if(state.history.length>80)state.history.shift();state.future=[];updateUndo(); }
function change() { if(viewing||state.presentationActive)return;state.epoch++;keepDraft();status('Saving…');clearTimeout(state.timer);state.timer=setTimeout(save,450); }
async function save() {
  if(viewing||state.presentationActive||!state.board)return true;
  if(state.saving)return state.saving;
  if(gesture?.moved&&['move','resize'].includes(gesture.type))return false;
  if(state.conflict)return false;
  state.saving=(async()=>{
    while(state.savedEpoch<state.epoch){
      if(gesture?.moved&&['move','resize'].includes(gesture.type))return false;
      const epoch=state.epoch, board=clone(state.board);
      try{
        const saved=await request(`/api/boards/${board.id}`,'PUT',board);
        state.board.revision=saved.revision;state.board.updated=saved.updated;state.savedEpoch=epoch;
        if(epoch===state.epoch){localStorage.removeItem(draftKey(board.id));status('Saved on this computer');}
        else keepDraft();
        const summary=state.boards.find(b=>b.id===board.id);if(summary){summary.title=board.title;summary.updated=saved.updated;summary.parentId=board.parentId;summary.itemCount=board.items.length;}renderLibrary();
      }catch(error){state.conflict=error.status===409;if(state.conflict)state.conflictDraft=clone(state.board);status(state.conflict?'Save conflict · click to recover':'Not saved · click to retry',true);toast(error.message,7500);return false;}
    }return true;
  })();
  try{return await state.saving;}finally{state.saving=null;}
}
async function flush(){if(gesture)finishGesture(true);endEditing();persistCamera();clearTimeout(state.timer);return await save();}
setInterval(()=>{if(!state.conflict&&state.savedEpoch<state.epoch&&!state.saving)save();},5000);
$('save-status').onclick=async()=>{if(state.conflict)recoveryDialog(state.conflictDraft||clone(state.board));else await save();};
window.addEventListener('beforeunload',event=>{if(gesture)finishGesture(true);persistCamera();if(uploadBusy||state.savedEpoch<state.epoch){keepDraft();event.preventDefault();event.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(gesture)finishGesture(true);persistCamera();keepDraft();save();}});
function updateUndo(){$('undo').disabled=!state.history.length;$('redo').disabled=!state.future.length;}
function undo(redo=false){if(viewing)return;if(gesture)finishGesture(true);endEditing();phase.reset();const from=redo?state.future:state.history,to=redo?state.history:state.future;if(!from.length)return;to.push(JSON.stringify({items:state.board.items,trash:state.board.trash||[],connections:state.board.connections||[],sections:state.board.sections||[],views:state.board.views||[],presentation:state.board.presentation||null,burrowDestination:state.board.burrowDestination||''}));Object.assign(state.board,JSON.parse(from.pop()));state.selected.clear();render();change();updateUndo();}
function modal(html){$('dialog-content').innerHTML=html;$('dialog').showModal();for(const button of $('dialog-content').querySelectorAll('[data-close]'))button.addEventListener('click',()=>$('dialog').close());}
function head(title){return `<div class="dialog-head"><h2>${escape(title)}</h2><button class="icon-button" data-close aria-label="Close">${icon('close')}</button></div>`;}
function recoveryDialog(draft){
  modal(`${head('Keep both versions')}<p>This board has a newer saved version. Your unsaved draft is still in this browser. Save it as a separate board to preserve both versions.</p><div id="recovery-summary" class="service-info">Comparing the saved board and your draft…</div><div class="dialog-error" id="recovery-error"></div><div class="actions"><button id="use-saved">Use saved version</button><button class="primary" id="recover-copy">Save draft as a new board</button></div>`);
  const summary=$('recovery-summary');api('/api/boards/'+draft.id).then(saved=>{if(!summary.isConnected)return;const live=new Map(saved.items.map(i=>[i.id,i])),local=new Map(draft.items.map(i=>[i.id,i]));const added=draft.items.filter(i=>!live.has(i.id)).length,removed=saved.items.filter(i=>!local.has(i.id)).length,moved=draft.items.filter(i=>live.has(i.id)&&['x','y','w','h'].some(k=>i[k]!==live.get(i.id)[k])).length,edited=draft.items.filter(i=>live.has(i.id)&&['html','title','caption','asset','url'].some(k=>i[k]!==live.get(i.id)[k])).length;summary.textContent=`Saved: ${saved.items.length} cards · Draft: ${draft.items.length} cards. Draft differences: ${added} added, ${removed} removed, ${moved} moved/resized, ${edited} content changes. Other properties may also differ.`;}).catch(()=>{if(summary.isConnected)summary.textContent='The saved version could not be compared. Keep your draft as a separate board to avoid losing it.';});
  $('recover-copy').onclick=async()=>{try{const copy=await request('/api/boards','POST',{...draft,title:`${draft.title} (recovered)`});localStorage.removeItem(draftKey(draft.id));state.conflict=false;state.savedEpoch=state.epoch;state.boards.unshift(copy);$('dialog').close();await openBoard(copy.id);}catch(e){$('recovery-error').textContent=e.message;}};
  $('use-saved').onclick=async()=>{localStorage.removeItem(draftKey(draft.id));state.conflict=false;state.savedEpoch=state.epoch;$('dialog').close();await openBoard(draft.id);};
}
function renderLibrary(){studioLibrary({state,$,icon,escape,openBoard:id=>workspace.navigate(id),reset:()=>{},order:orderedBoards,readPref,writePref,boardMenu:id=>workspace.boardMenu(id),quick:kind=>workspace.quick(kind)});}
async function openBoard(id){
  if(uploadBusy){toast('Let the media import finish before switching boards.');return;}
  if(state.board&&!await flush())return;
  try{
    const board=await api(`/api/boards/${id}`);board.trash??=[];board.connections??=[];state.board=board;state.epoch=0;state.savedEpoch=0;state.history=[];state.future=[];state.selected.clear();state.conflict=false;state.conflictDraft=null;
    let draft;try{draft=JSON.parse(localStorage.getItem(draftKey(id))||'null');}catch{}
    const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
    const content=b=>JSON.stringify(canonical({title:b.title,trash:b.trash||[],connections:b.connections||[],sections:b.sections||[],views:b.views||[],presentation:b.presentation||null,burrowDestination:b.burrowDestination||'',items:b.items}));
    if(draft&&content(draft)===content(board)){localStorage.removeItem(draftKey(id));}
    else if(draft&&draft.revision===board.revision){state.board=draft;change();toast('Recovered your unsaved draft.');}
    else if(draft){state.conflict=true;state.conflictDraft=draft;recoveryDialog(draft);}
    phase.reset();state.camera=loadCamera(state.board);$('world').replaceChildren();render();renderLibrary();updateUndo();status(state.conflict?'Save conflict · click to recover':state.epoch?'Saving recovered draft…':'Saved on this computer',state.conflict);localStorage.setItem('openboard-last',id);document.title=`${state.board.title} · Openboard`;
    onboarding.boardChanged();
  }catch(e){toast(e.message);}
}
function newBoard(){modal(`${head('A fresh space')}<form id="create-form"><label>Board name<input id="new-name" required maxlength="120" placeholder="A project, a possibility…" value="Untitled board" autofocus></label>${templateControls()}<div class="dialog-error" id="create-error"></div><div class="actions"><button type="button" data-cancel>Cancel</button><button class="primary">Create board</button></div></form>`);$('new-name').select();document.querySelector('[data-cancel]').onclick=()=>$('dialog').close();$('create-form').onsubmit=async e=>{e.preventDefault();if(!await flush())return;try{const board=await request('/api/boards','POST',{title:$('new-name').value,...templateSeed($('new-template').value,uid,$('template-sections').checked),camera:{x:80,y:70,z:1}});state.boards.unshift(board);$('dialog').close();await openBoard(board.id);if(board.items.length)fit();}catch(err){$('create-error').textContent=err.message;}};}
function mediaURL(item){return viewing?`/s/${viewerId}/media/${item.asset}`:`/media/${item.asset}`;}
function render(){
  if(!state.board)return;
  $('present-board').disabled=false;mediaVisibility.begin();features.layout();
  $('board-title').value=state.board.title;$('empty-state').hidden=state.board.items.length>0||state.board.sections?.length>0||viewing;
  const ids=new Set(state.board.items.map(i=>i.id)),nodes=new Map();for(const node of [...$('world').children])if(!node.dataset.layer){if(!ids.has(node.dataset.id)){mediaVisibility.forget(node.dataset.id);node.remove();}else nodes.set(node.dataset.id,node);}
  for(const [index,item] of state.board.items.entries()){
    let node=nodes.get(item.id);
    if(!node){node=document.createElement('article');node.className='board-item';node.dataset.id=item.id;node.setAttribute('aria-label',item.type==='text'?'Text note':item.type==='video'?'Video card':item.type==='audio'?'Audio card':item.type==='link'?'Link card':'Image card');
      node.innerHTML=features.custom.has(item.type)?features.markup(item):`<div class="item-grip">${icon('grip')}<span>${({text:'Note',image:'Image',video:'Video',audio:'Audio',link:'Link'}[item.type]||item.type)}</span></div>${item.type==='text'?'<div class="item-body" role="textbox" aria-label="Note text" aria-multiline="true"></div>':item.type==='link'?'<div class="link-body"><div class="link-preview" hidden></div><div class="link-site"></div><strong class="link-title"></strong><p class="link-description"></p><a class="open-link" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" draggable="false">Open link</a></div>':item.type==='audio'?audioMarkup():`<div class="media-body"><div class="item-caption"></div></div>`}<div class="resize-handle" aria-hidden="true"></div>`;
      node.addEventListener('dblclick',e=>{if(!viewing&&item.type!=='text'&&!e.target.closest('a,button,input,video,textarea,select')&&phase.enterGroup(item))e.stopImmediatePropagation();});
      if(features.custom.has(item.type)){}else if(item.type==='text'){
        const body=node.querySelector('.item-body');body.addEventListener('input',()=>{const current=state.board.items.find(i=>i.id===item.id);if(current){current.html=body.innerHTML;change();}});
        body.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));});
        body.addEventListener('blur',()=>{setTimeout(()=>{if(state.editing===item.id&&!$('inspector').contains(document.activeElement)&&document.activeElement!==body)endEditing();},0);});
        node.addEventListener('dblclick',e=>{if(!viewing&&!spaceHeld&&state.mode!=='pan'){e.stopPropagation();phase.enterGroup(item);startEditing(item.id);}});
      }else if(item.type==='link'){
        node.querySelector('.open-link').insertAdjacentHTML('beforeend',icon('external'));
        node.addEventListener('dblclick',e=>{if(!viewing&&!spaceHeld&&state.mode!=='pan'&&!e.target.closest('a,button,video,.link-preview')){e.stopPropagation();linkDialog(state.board.items.find(i=>i.id===item.id));}});
      }
      $('world').append(node);
    }
    node.style.left=`${item.x}px`;node.style.top=`${item.y}px`;node.style.width=`${item.w}px`;node.style.height=`${item.h}px`;node.style.background=item.color==="#ffffff"?"":item.color;node.classList.toggle("colored-note",item.color!=="#ffffff");node.dataset.type=item.type;node.style.zIndex=index;
    node.classList.toggle('selected',!viewing&&state.selected.has(item.id));node.classList.toggle('editing',state.editing===item.id);
    if(features.custom.has(item.type))features.renderCustom(node,item);
    else if(item.type==='text'){const body=node.querySelector('.item-body');body.style.fontSize=`${item.fontSize||20}px`;applyTypography(body,item);body.contentEditable=String(!viewing&&!state.presentationActive&&!features.locked(item)&&state.editing===item.id);if(state.editing!==item.id&&body.innerHTML!==item.html)body.innerHTML=item.html;}
    else if(item.type==='link'){
      const anchor=node.querySelector('.open-link');let url;
      try{url=normalizeLinkURL(item.url);}catch{}
      if(url){anchor.href=url;anchor.title=url;anchor.removeAttribute('aria-disabled');}else{anchor.removeAttribute('href');anchor.setAttribute('aria-disabled','true');}
      node.querySelector('.link-site').textContent=embedSpec(item.preview?.canonical||url)?.provider||(url?new URL(url).hostname:'Unavailable link');
      node.querySelector('.link-title').textContent=item.title||(url?new URL(url).hostname:'Link');
      const description=node.querySelector('.link-description');description.textContent=item.caption||'';description.hidden=!item.caption;
    }
    else if(item.type==='audio')renderAudio(node,item,mediaURL(item));
    else{const caption=node.querySelector('.item-caption');caption.textContent=item.caption||'';caption.hidden=!item.caption;caption.title=item.caption||'';}
    features.decorate(node,item);mediaVisibility.track(node,item);if(node.hidden)for(const player of node.querySelectorAll("video,audio"))if(!player.paused)player.pause();
  }
  mediaVisibility.sync(true);features.afterRender();workspace.drawSections();workspace.opened();cameraRender();renderInspector();phase.updateControls();updateUndo();production.render();burrowPanel?.mark();
}
let settleView=null;
function cameraRender(){const{x,y,z}=state.camera;$('world').classList.add('moving');clearTimeout(settleView);settleView=setTimeout(()=>$('world').classList.remove('moving'),160);$('world').style.transform=`translate(${x}px,${y}px) scale(${z})`;let grid=24*z;while(grid<14)grid*=2;while(grid>60)grid/=2;$('canvas').style.backgroundSize=`${grid}px ${grid}px`;$('canvas').style.backgroundPosition=`${x}px ${y}px`;$('zoom-value').textContent=`${Math.round(z*100)}%`;phase.updateControls();workspace.queueMap();mediaVisibility.schedule();typography.queue();}
function selected(){return state.board?.items.find(i=>state.selected.has(i.id));}
function renderSelection(){for(const node of $('world').children)if(node.dataset.id){node.classList.toggle('selected',!viewing&&state.selected.has(node.dataset.id));node.classList.toggle('editing',state.editing===node.dataset.id);}mediaVisibility.sync();renderInspector();phase.updateControls();workspace.queueMap();production.render();}
function select(id,add=false){if(viewing)return;if(state.editing!==id)endEditing();phase.choose(id,add);renderSelection();}
function renderInspector(){$('header-properties').setAttribute('aria-pressed',String(phase.properties()));const item=selected();$('inspector').hidden=viewing||!item||!phase.properties()||state.presentationActive;typography.sync(item,state.selected.size>1);if(!item)return;const list=phase.selected(),multi=list.length>1,box=boundsOf(list);$('selection-label').textContent=state.selected.size>1?`${state.selected.size} items`:({text:'Text note',image:'Image',link:'Link',video:'Video',audio:'Audio',column:'Column',board:'Nested board',tasks:'Checklist'}[item.type]||'Card');$('inspector-content').hidden=multi||['column','board','tasks'].includes(item.type);$('text-controls').hidden=multi||item.type!=='text';$('caption-field').hidden=multi||!['image','video','audio'].includes(item.type);$('link-controls').hidden=item.type!=='link'||state.selected.size!==1;$('file-controls').hidden=!['image','video','audio'].includes(item.type)||state.selected.size!==1;$('review-media').hidden=item.type==='audio';if(!$('file-controls').hidden)showFileInfo(item);$('color-controls').hidden=multi||item.type!=='text';$('font-size').value=String(item.fontSize||20);$('item-width').value=Math.round(box?.w||item.w);$('item-height').value=Math.round(box?.h||item.h);$('item-x').value=Math.round(box?.x??item.x);$('item-y').value=Math.round(box?.y??item.y);$('caption').value=item.caption||'';$('color-controls').innerHTML=colors.map((color,i)=>`<button title="${colorNames[i]}" aria-label="${colorNames[i]} note" class="${item.color===color?'active':''}" style="background:${color}" data-color="${color}"></button>`).join('');for(const b of $('color-controls').children)b.onclick=()=>modifySelection({color:b.dataset.color});features.inspector();for(const id of ['fit-note','compact-note'])$(id).disabled=multi||features.locked(item)||!!item.columnId;if(multi){$('edit-feature-title').hidden=true;$('annotate-image').hidden=true;$('detach-column').hidden=true;$('item-labels').textContent='Add labels to selection';$('lock-item').textContent=list.every(i=>i.locked)?'Unlock selection':'Lock selection';$('lock-item').disabled=false;}const units=phase.groupTransformUnits();for(const b of document.querySelectorAll('[data-align]'))b.disabled=units.length<(b.dataset.align.startsWith('distribute-')?3:2);for(const id of ['item-x','item-y','item-width','item-height'])$(id).disabled=!list.some(i=>!features.locked(i)&&!i.columnId);}
function modifySelection(properties){remember();for(const item of state.board.items)if(state.selected.has(item.id)&&!features.locked(item))Object.assign(item,properties);render();change();}
function startEditing(id){const item=state.board.items.find(i=>i.id===id);if(item?.type!=='text'||viewing||state.presentationActive||features.locked(item))return;if(state.editing!==id){endEditing();remember();}state.editing=id;state.selected=new Set([id]);render();const body=$('world').querySelector(`[data-id="${id}"] .item-body`);body.focus();const selection=getSelection();if(!selection.rangeCount||!body.contains(selection.anchorNode)){const range=document.createRange();range.selectNodeContents(body);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}}
function endEditing(){if(!state.editing)return;const item=state.board?.items.find(i=>i.id===state.editing),body=$('world').querySelector(`[data-id="${state.editing}"] .item-body`);if(item&&body){item.html=body.innerHTML;body.contentEditable='false';body.blur();}state.editing=null;savedRange=null;typography.hide();}
document.addEventListener('selectionchange',()=>{if(!state.editing)return;const s=getSelection();const body=$('world').querySelector(`[data-id="${state.editing}"] .item-body`);if(s.rangeCount&&body?.contains(s.anchorNode))savedRange=s.getRangeAt(0).cloneRange();});
function formatNote(command,value=null){
 const item=selected();if(!item||item.type!=='text'||features.locked(item)||state.presentationActive)return;
 if(state.editing!==item.id){startEditing(item.id);const range=document.createRange();range.selectNodeContents($('world').querySelector('[data-id="'+item.id+'"] .item-body'));savedRange=range;}
 const body=$('world').querySelector('[data-id="'+item.id+'"] .item-body');body.focus();if(savedRange&&body.contains(savedRange.commonAncestorContainer)){const s=getSelection();s.removeAllRanges();s.addRange(savedRange);}
 document.execCommand(command,false,value);item.html=body.innerHTML;change();typography.queue();
}
for(const button of document.querySelectorAll('[data-format]')){button.addEventListener('mousedown',e=>e.preventDefault());button.onclick=()=>formatNote(button.dataset.format,button.dataset.value||null);}
function worldPoint(clientX,clientY){const rect=$('canvas').getBoundingClientRect();return{x:(clientX-rect.left-state.camera.x)/state.camera.z,y:(clientY-rect.top-state.camera.y)/state.camera.z};}
function centerPoint(){const rect=$('canvas').getBoundingClientRect();return worldPoint(rect.left+rect.width*.46,rect.top+rect.height*.43);}
function addNote(point=centerPoint()){if(viewing||!state.board)return;remember();const item={id:uid(),type:'text',x:Math.round(point.x-150),y:Math.round(point.y-90),w:310,h:220,color:colors[0],fontSize:20,html:'',caption:''};state.board.items.push(item);state.selected=new Set([item.id]);render();change();startEditing(item.id);}
function addLink(url,title='',caption='',point=centerPoint()){
  if(viewing||!state.board)return;
  url=normalizeLinkURL(url,true);endEditing();remember();
  const spec=embedSpec(url),w=spec?480:360,h=spec?(['Instagram','Pinterest','X'].includes(spec.provider)?560:440):220;const item={id:uid(),type:'link',url,title:title.trim()||new URL(url).hostname,caption,x:Math.round(point.x-w/2),y:Math.round(point.y-h/2),w,h,color:colors[0],fontSize:20,html:''};
  state.board.items.push(item);state.selected=new Set([item.id]);render();change();return item;
}
async function loadLinkPreview(item,refresh=false){
  if(viewing||state.presentationActive||!item)return;const boardId=state.board.id,url=item.url;
  try{const preview=await request('/api/link-preview','POST',{url,refresh});while(gesture?.moved&&state.board?.id===boardId)await new Promise(r=>setTimeout(r,50));if(state.board?.id!==boardId||!state.board.items.includes(item)||item.url!==url)return;
    const previous=item.preview;item.preview=preview;
    if(preview.title&&item.title===new URL(url).hostname)item.title=preview.title;
    if(!preview.unavailable&&!previous&&item.h===220&&(preview.image||preview.media||embedSpec(preview.canonical))){item.h=390;item.w=480;}
    render();change();if(refresh)toast(preview.unavailable?'The source did not provide a preview. Try Open link.':'Preview refreshed.');
  }catch{if(refresh)toast('Preview unavailable. The link is still saved.');}
}
const mediaInfo=new Map();
async function showFileInfo(item){
  if(!mediaInfo.has(item.asset)){
    mediaInfo.set(item.asset,null);
    try{mediaInfo.set(item.asset,await api('/api/media/'+item.asset+'/info'));}catch{mediaInfo.set(item.asset,{available:false,problem:'Media details are unavailable.'});}
    if(selected()?.asset!==item.asset)return;
  }
  const info=mediaInfo.get(item.asset);if(!info){$('file-status').textContent='Checking file…';return;}
  $('file-status').textContent=info.problem||(info.storage==='linked'?'Linked to original · no copy':'Stored copy in Openboard');
  $('file-status').title=info.sourcePath||'';
}
function relinkAsset(item,asset){mediaInfo.delete(item.asset);item.asset=asset.id;mediaInfo.delete(asset.id);$('world').querySelector('[data-id="'+item.id+'"]')?.remove();}
async function revealOriginal(item){try{if(!window.openboardDesktop?.revealOriginal)throw Error('Use the Openboard desktop window to show the original file.');await window.openboardDesktop.revealOriginal(item.asset);}catch(error){toast(error.message,6500);}}
let relinkingId=null;
async function relinkFile(file){
  if(!file||!relinkingId)return;
  try{
    if(!window.openboardDesktop)throw new Error('Use the Openboard desktop window to relink original files.');
    const [asset]=await window.openboardDesktop.linkFiles([file]);const item=state.board.items.find(i=>i.id===relinkingId);if(!item)return;
    if(!asset.mime.startsWith(item.type+'/'))throw new Error('Choose the same kind of media as this card.');
    remember();relinkAsset(item,asset);render();change();toast('Original file relinked. No copy was made.');
  }catch(error){toast(error.message,7000);}finally{relinkingId=null;$('relink-input').value='';}
}
function linkDialog(item=null){
  if(viewing||!state.board)return;endEditing();
  modal(`${head(item?'Edit link':'Add a link')}<form id="link-form"><label>Website address<input id="link-url" required maxlength="4096" inputmode="url" autocomplete="off" placeholder="https://example.com" value="${escape(item?.url||'')}"></label><label>Title <span class="muted">(optional)</span><input id="link-title" maxlength="160" placeholder="A useful reference" value="${escape(item?.title||'')}"></label><label>Description <span class="muted">(optional)</span><textarea id="link-description" maxlength="500" rows="3" placeholder="What would you like to remember about this link?">${escape(item?.caption||'')}</textarea></label><p class="small">Supported videos and posts play on the board. Previews connect to the source website; some private or restricted posts must be opened there. You can also paste a URL onto the canvas.</p><div id="link-error" class="dialog-error" role="alert"></div><div class="actions"><button type="button" id="cancel-link">Cancel</button><button class="primary">${item?'Save link':'Add link'}</button></div></form>`);
  $('link-url').focus();$('cancel-link').onclick=()=>$('dialog').close();
  $('link-form').onsubmit=e=>{
    e.preventDefault();
    try{
      const url=normalizeLinkURL($('link-url').value,true),title=$('link-title').value.trim()||new URL(url).hostname,caption=$('link-description').value;
      if(item){const current=state.board.items.find(i=>i.id===item.id);if(!current)throw new Error('This link is no longer on the board.');remember();const changed=current.url!==url;Object.assign(current,{url,title,caption});if(changed)delete current.preview;render();change();}
      else addLink(url,title,caption);
      $('dialog').close();toast(item?'Link updated.':'Link added to your board.');
    }catch(error){$('link-error').textContent=error.message;}
  };
}
async function deleteBoardDialog(){
 if(viewing||uploadBusy||!state.board||!await flush())return;
 const board=clone(state.board);
 modal(`${head('Move this board to trash?')}<p><strong>${escape(board.title)}</strong> and its card trash and saved history will be kept in Board trash. You can restore it later.</p><p>Nested boards remain in your library. Cards linking to this board are removed from other boards until restored. Sharing links that include this board will stop. Original files and stored media are kept.</p><div id="delete-board-error" class="dialog-error" role="alert"></div><div class="actions"><button id="backup-before-delete">Back up</button><button data-close>Keep board</button><button id="confirm-delete-board" class="danger">Move to trash</button></div>`);
 $('backup-before-delete').onclick=backup;
 $('confirm-delete-board').onclick=async e=>{e.currentTarget.disabled=true;try{
   await request(`/api/boards/${board.id}`,'DELETE',{revision:board.revision});
   localStorage.removeItem(draftKey(board.id));localStorage.removeItem('openboard-last');clearTimeout(state.timer);clearTimeout(state.cameraTimer);
   state.board=null;state.epoch=state.savedEpoch=0;state.history=[];state.future=[];state.selected.clear();state.conflict=false;features.resetNavigation();
   state.boards=await api('/api/boards');if(!state.boards.length)state.boards.push(await request('/api/boards','POST',{title:'Untitled board',items:[]}));
   $('dialog').close();await openBoard(state.boards[0].id);toast('Board moved to trash. Your media files were kept.',12000);const undoButton=document.createElement('button');undoButton.className='toast-action';undoButton.textContent='Undo';undoButton.onclick=()=>restoreBoardTrash(board.id);$('toast').append(undoButton);
  }catch(error){if($('delete-board-error'))$('delete-board-error').textContent=error.message;if($('confirm-delete-board'))$('confirm-delete-board').disabled=false;}
 };
}
async function restoreBoardTrash(id){if(viewing||!await flush())return;try{const result=await request('/api/board-trash/'+id+'/restore','POST',{});state.boards=await api('/api/boards');if($('dialog').open)$('dialog').close();await openBoard(id);toast(result.skippedLinks?'Board restored. Some linking boards have changed; their edits were kept.':'Board restored. Your media and saved history are available.');}catch(e){toast(e.message,7000);}}
async function boardTrashDialog(){try{const list=await api('/api/board-trash');modal(`${head('Board trash')}<p>Restore entire boards and their cards, original media references and saved history.</p>${list.length?list.map(b=>`<div class="board-trash-row"><div><strong>${escape(b.title)}</strong><small>Removed ${escape(new Date(b.deleted).toLocaleString())}</small></div><button data-restore-board="${escape(b.id)}">Restore</button></div>`).join(''):'<p class="small">Your board trash is empty.</p>'}`);for(const b of $('dialog-content').querySelectorAll('[data-restore-board]'))b.onclick=()=>restoreBoardTrash(b.dataset.restoreBoard);}catch(e){toast(e.message);}}

function editMediaCaption(){const item=selected();if(!item||features.locked(item))return;modal(`${head('Edit caption')}<form id="caption-form"><label>Caption<input id="media-caption" maxlength="500" value="${escape(item.caption||'')}"></label><div class="actions"><button class="primary">Save caption</button></div></form>`);$('media-caption').focus();$('caption-form').onsubmit=e=>{e.preventDefault();remember();item.caption=$('media-caption').value;$('dialog').close();render();change();};}
async function mediaSourceDialog(){const item=selected();if(!item?.asset)return;try{const info=await api('/api/media/'+item.asset+'/info');modal(`${head('Media source')}<p><strong>${escape(info.name||item.caption||'Media')}</strong></p><p>${info.storage==='linked'?'Linked to the original file. No stored copy was made.':'Stored in this Openboard library.'}</p>${info.sourcePath?'<div class="path">'+escape(info.sourcePath)+'</div>':''}<p class="small">${escape(info.problem||'The file is available.')}</p><div class="actions">${info.sourcePath?'<button id="copy-source-path">Copy path</button>':''}<button data-close>Done</button></div>`);if($('copy-source-path'))$('copy-source-path').onclick=()=>navigator.clipboard.writeText(info.sourcePath).then(()=>toast('Original file path copied.')).catch(()=>toast('Clipboard unavailable.'));}catch(e){toast(e.message);}}
function rangeDialog(){const item=selected();if(item?.type!=='video'||features.locked(item))return;const video=$('world').querySelector(`[data-id="${item.id}"] video`),duration=video?.duration;modal(`${head('Video playback range')}<p>Set a non-destructive range in seconds. The original file stays unchanged.</p><form id="range-form"><div class="inline-fields"><label>Start (seconds)<input id="range-start" type="number" min="0" step="0.001" required value="${(item.playbackRange?.start||0)/1000}"></label><label>End (seconds)<input id="range-end" type="number" min="0.001" step="0.001" required value="${item.playbackRange?item.playbackRange.end/1000:Number.isFinite(duration)?duration.toFixed(3):''}"></label></div><p id="range-error" class="dialog-error"></p><div class="actions"><button type="button" id="clear-range">Use full video</button><button class="primary">Save range</button></div></form>`);$('range-form').onsubmit=e=>{e.preventDefault();const start=Math.round(Number($('range-start').value)*1000),end=Math.round(Number($('range-end').value)*1000);if(start<0||end<=start||end>86400000||(Number.isFinite(duration)&&end>duration*1000+1)){$('range-error').textContent='Choose a start and end within the video’s duration.';return;}remember();item.playbackRange={start,end};$('dialog').close();render();change();};$('clear-range').onclick=()=>{remember();delete item.playbackRange;$('dialog').close();render();change();};}
function removeSelected(){if(viewing||!state.selected.size)return;endEditing();const movable=phase.movable();if(!movable.length){toast('Unlock the cards or clear their filter before removing.');return;}state.selected=new Set(movable.map(i=>i.id));features.remove();}
function duplicateItems(originals,offset=45){
 if(!originals.length){toast('Select an unlocked card to duplicate.');return [];}
 const copies=copyCards(originals,state.board.connections||[],uid,offset,offset);if(state.board.items.length+copies.items.length>2000||(state.board.connections?.length||0)+copies.connections.length>3000){toast('This board is full. Remove some cards before duplicating.');return [];}
 const selectedBefore=state.selected;state.board.items.push(...copies.items);state.board.connections??=[];state.board.connections.push(...copies.connections);state.selected=new Set(originals.filter(i=>selectedBefore.has(i.id)).map(i=>copies.ids.get(i.id)));return copies.items.map(clone);
}
function duplicate(){if(viewing||!state.selected.size)return;endEditing();const before=snapshot();if(!duplicateItems(phase.movable()).length)return;remember(before);render();change();}
function alignItems(action){phase.arrange(action);}
function zoom(factor,cx,cy){const rect=$('canvas').getBoundingClientRect();cx??=rect.width/2;cy??=rect.height/2;const old=state.camera.z,z=Math.max(.08,Math.min(4,old*factor));state.camera={x:cx-(cx-state.camera.x)*z/old,y:cy-(cy-state.camera.y)*z/old,z};cameraRender();if(z!==old)onboarding.signal("zoom");}
function loadCamera(board){try{const saved=JSON.parse(localStorage.getItem('openboard-camera-'+board.id)||'null');if(saved&&JSON.stringify(saved.base)===JSON.stringify(board.camera)&&[saved.camera.x,saved.camera.y,saved.camera.z].every(Number.isFinite)&&saved.camera.z>=.08&&saved.camera.z<=4)return saved.camera;}catch{}return clone(board.camera);}
function persistCamera(){if(!viewing&&!state.presentationActive&&state.board){try{localStorage.setItem('openboard-camera-'+state.board.id,JSON.stringify({base:state.board.camera,camera:state.camera}));}catch{}}}
function fit(selection=null){if(!state.board?.items.length&&!state.board?.sections?.length){state.camera={x:80,y:70,z:1};cameraRender();persistCamera();return;}const items=Array.isArray(selection)&&selection.length?selection:state.board.items.filter(i=>!isHidden(state.board,i)).concat((state.board.sections||[]).map(s=>({...s,type:'section',h:s.collapsed?50:s.h}))),rect=$('canvas').getBoundingClientRect();const minX=Math.min(...items.map(i=>i.x)),minY=Math.min(...items.map(i=>i.y)),maxX=Math.max(...items.map(i=>i.x+i.w)),maxY=Math.max(...items.map(i=>i.y+visibleHeight(i)));const usableW=rect.width-(Array.isArray(selection)&&selection.length&&$('inspector').offsetWidth&&$('inspector').getBoundingClientRect().left<rect.right?$('inspector').offsetWidth+24:0),availableW=Math.max(80,usableW-140),availableH=Math.max(80,rect.height-160),z=Math.max(.08,Math.min(1.5,availableW/(maxX-minX),availableH/(maxY-minY)));state.camera={z,x:(usableW-(maxX-minX)*z)/2-minX*z,y:(rect.height-70-(maxY-minY)*z)/2-minY*z};cameraRender();persistCamera();}
$('canvas').addEventListener('wheel',e=>{if(gesture?.moved){e.preventDefault();return;}if(e.target.closest('video')||e.target.closest('[contenteditable=true]'))return;e.preventDefault();const rect=$('canvas').getBoundingClientRect();if(e.ctrlKey||e.metaKey)zoom(Math.exp(-e.deltaY*.003),e.clientX-rect.left,e.clientY-rect.top);else{state.camera.x-=e.shiftKey?e.deltaY:e.deltaX;state.camera.y-=e.shiftKey?e.deltaX:e.deltaY;cameraRender();if(e.deltaX||e.deltaY)onboarding.signal("pan");}clearTimeout(state.cameraTimer);state.cameraTimer=setTimeout(persistCamera,500);},{passive:false});
$('canvas').addEventListener('pointerdown',e=>{
 if(e.target.closest('button,a,input,textarea,select')||e.target.closest('#selection-tools'))return;
 if(e.target.closest('video')&&!spaceHeld&&e.button!==1)return;
 if(![0,1].includes(e.button))return;
 phase.closeMenu();if(e.pointerType==='touch'){touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.size===2){finishGesture(true);const[a,b]=[...touchPoints.values()];pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};$('canvas').setPointerCapture(e.pointerId);return;}}
 const resizeElement=e.target.closest('.selection-handle,.resize-handle'),card=e.target.closest('.board-item'),item=resizeElement?selected():card&&state.board?.items.find(i=>i.id===card.dataset.id);
 const pan=state.presentationActive||viewing||e.button===1||spaceHeld||state.mode==='pan'||(!item&&(phase.blankPan()||e.pointerType==='touch')&&!e.shiftKey);
 if(!pan&&!viewing&&!resizeElement&&e.button===0&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&item?.type==='text'&&e.target.closest('.item-body')&&(!item.groupId||phase.selectedGroup()===item.groupId)&&state.camera.z>=.35&&!features.locked(item)){
  if(state.editing!==item.id)startEditing(item.id);return;
 }
 if(state.editing&&e.target.closest('[contenteditable=true]')&&!pan&&!e.altKey&&!e.shiftKey&&!e.ctrlKey)return;
 if(!pan)endEditing();const baseSelection=new Set(state.selected);if(!pan&&item&&!resizeElement){if(!state.selected.has(item.id)||e.shiftKey||e.ctrlKey||e.metaKey)select(item.id,e.shiftKey||e.ctrlKey||e.metaKey);if(!state.selected.has(item.id))return;}
 else if(!pan&&!item&&!e.shiftKey){phase.choose(null,false);renderSelection();}
 const type=pan?'pan':resizeElement?'resize':item?'move':'marquee';
 const movableIds=new Set(type==='resize'?phase.movable().map(i=>i.id):[]);const originals=type==='resize'?phase.selected().filter(i=>movableIds.has(i.id)&&!i.columnId).map(clone):type==='move'?phase.movable():[];
 if(['move','resize'].includes(type)&&!originals.length)return;
 gesture={type,handle:resizeElement?.dataset.handle||'se',duplicate:type==='move'&&e.altKey,x:e.clientX,y:e.clientY,point:worldPoint(e.clientX,e.clientY),camera:clone(state.camera),items:originals,before:state.board&&['move','resize'].includes(type)?snapshot():null,selection:new Set(state.selected),base:e.shiftKey?baseSelection:new Set(),pointerId:e.pointerId,itemId:item?.id,moved:false};
 $('canvas').setPointerCapture(e.pointerId);if(pan)$('canvas').classList.add('panning');e.preventDefault();
});
let pointerFrame=0,pendingPointer=null;
function flushPointer(){if(pointerFrame)cancelAnimationFrame(pointerFrame);pointerFrame=0;const e=pendingPointer;pendingPointer=null;if(e)renderPointer(e);}
$('canvas').addEventListener('pointermove',e=>{if(touchPoints.has(e.pointerId))touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});if(!pinch&&gesture?.pointerId!==e.pointerId)return;pendingPointer=e;if(!pointerFrame)pointerFrame=requestAnimationFrame(flushPointer);});
function renderPointer(e){
 if(pinch&&touchPoints.size===2){const[a,b]=[...touchPoints.values()],distance=Math.hypot(a.x-b.x,a.y-b.y),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},rect=$('canvas').getBoundingClientRect();zoom(distance/pinch.distance,mid.x-rect.left,mid.y-rect.top);state.camera.x+=mid.x-pinch.mid.x;state.camera.y+=mid.y-pinch.mid.y;pinch={distance,mid};cameraRender();return;}
 if(!gesture||gesture.pointerId!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(!gesture.moved&&Math.hypot(dx,dy)<3)return;
 if(!gesture.moved){gesture.moved=true;if(gesture.duplicate){gesture.items=duplicateItems(gesture.items,0);if(!gesture.items.length){gesture=null;return;}render();}}
 if(gesture.type==='pan'){state.camera.x=gesture.camera.x+dx;state.camera.y=gesture.camera.y+dy;cameraRender();return;}
 if(gesture.type==='marquee'){phase.marquee(gesture.point,worldPoint(e.clientX,e.clientY),gesture.base);phase.updateControls();return;}
 let changes;
 if(gesture.type==='move'){const snapped=phase.snapping(gesture.items,dx/state.camera.z,dy/state.camera.z,e.ctrlKey||e.metaKey);changes=gesture.items.map(i=>({id:i.id,x:i.x+snapped.dx,y:i.y+snapped.dy}));}
 else{const b=boundsOf(gesture.items),singleMedia=gesture.items.length===1&&['video','image'].includes(gesture.items[0].type),proportional=gesture.items.length>1?!e.shiftKey:singleMedia?!e.shiftKey:e.shiftKey;changes=phase.resizeSnapping(gesture.items,b,gesture.handle,dx/state.camera.z,dy/state.camera.z,proportional,e.ctrlKey||e.metaKey);}
 const byId=new Map(state.board.items.map(i=>[i.id,i])),nodes=new Map([...$('world').children].filter(n=>n.dataset.id).map(n=>[n.dataset.id,n]));for(const v of changes){const i=byId.get(v.id);if(!i)continue;Object.assign(i,v);const node=nodes.get(i.id);if(node)Object.assign(node.style,{left:i.x+'px',top:i.y+'px',width:i.w+'px',height:visibleHeight(i)+'px'});}
 features.lines();phase.updateControls();mediaVisibility.schedule();
}
function finishGesture(cancel=false){if(pointerFrame)cancelAnimationFrame(pointerFrame);pointerFrame=0;pendingPointer=null;const g=gesture;gesture=null;$('canvas').classList.remove('panning');$('marquee').hidden=true;phase.clearGuides();if(!g)return;if(cancel){if(g.type==='move'||g.type==='resize'){if(g.moved&&g.before)Object.assign(state.board,JSON.parse(g.before));state.selected=g.selection;render();}else if(g.type==='marquee'){state.selected=g.selection;render();}else if(g.type==='pan'){state.camera=g.camera;cameraRender();}return;}
 if(g.moved){if(g.type==='pan'){persistCamera();phase.updateControls();onboarding.signal('pan');}else if(g.type==='marquee')renderSelection();else{features.finishDrag(g);remember(g.before);render();change();}}else renderSelection();
}
let lastGroupPress=null,suppressCanvasDouble=-1000;
function pointerEnd(e){if(e.type==='pointerup')flushPointer();else if(pointerFrame){cancelAnimationFrame(pointerFrame);pointerFrame=0;pendingPointer=null;}touchPoints.delete(e.pointerId);if(pinch){pinch=null;persistCamera();}if(gesture?.pointerId!==e.pointerId)return;const g=gesture,item=state.board?.items.find(i=>i.id===g.itemId);finishGesture(e.type!=='pointerup');if(e.type==='pointerup'&&!g.moved&&g.type==='move'&&item?.groupId&&phase.selectedGroup()!==item.groupId){const now=performance.now();if(lastGroupPress?.id===item.id&&now-lastGroupPress.time<450){suppressCanvasDouble=now;phase.enterGroup(item);if(item.type==='text')startEditing(item.id);lastGroupPress=null;}else lastGroupPress={id:item.id,time:now};}else if(g.moved)lastGroupPress=null;}
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('canvas').addEventListener(event,pointerEnd);
$('canvas').addEventListener('dblclick',e=>{if(!viewing&&performance.now()-suppressCanvasDouble>500&&!e.target.closest('.board-item,button,#selection-frame,#selection-tools'))addNote(worldPoint(e.clientX,e.clientY));});
function setMode(mode){state.mode=mode;$('canvas').classList.toggle('hand',mode==='pan');$('select-tool').classList.toggle('active',mode==='select');$('pan-tool').classList.toggle('active',mode==='pan');endEditing();}
async function dimensions(file,type){if(type==='audio')return{w:340,h:128};const url=URL.createObjectURL(file);try{return await new Promise(resolve=>{const media=document.createElement(type==='image'?'img':'video');media.preload='metadata';const done=()=>resolve({w:media.naturalWidth||media.videoWidth||480,h:media.naturalHeight||media.videoHeight||300});media.onload=done;media.onloadedmetadata=done;media.onerror=done;media.src=url;setTimeout(done,4000);});}finally{URL.revokeObjectURL(url);}}
async function importMedia(files,point=centerPoint(),mode=$('media-storage').value){return phaseMedia.importFiles(files,point,mode);}

for(const name of ['dragenter','dragover'])$('canvas').addEventListener(name,e=>{if(viewing)return;if(!e.dataTransfer.types.includes('Files')){if(e.dataTransfer.types.includes('text/uri-list'))e.preventDefault();return;}e.preventDefault();if(name==='dragenter')dragDepth++;$('drop-overlay').hidden=false;phaseMedia.previewDrop(worldPoint(e.clientX,e.clientY),e.dataTransfer.items?.length||1);});
$('canvas').addEventListener('dragleave',()=>{if(--dragDepth<=0){$('drop-overlay').hidden=true;phaseMedia.clearDrop();}});
$('canvas').addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('drop-overlay').hidden=true;phaseMedia.clearDrop();if(viewing)return;const point=worldPoint(e.clientX,e.clientY);if(e.dataTransfer.files.length)importMedia(e.dataTransfer.files,point);else{const url=e.dataTransfer.getData('text/uri-list').split(/\r?\n/).find(line=>line&&!line.startsWith('#'))||e.dataTransfer.getData('text/plain');try{addLink(url,'','',point);}catch{toast('Drop a website link beginning with https:// or http://.');}}});
function pasteText(text,point=centerPoint()){if(!text.trim())return;let url;try{url=normalizeLinkURL(text,true);}catch{}if(url){addLink(url,'','',point);toast('Link added to your board.');return;}endEditing();remember();const id=uid(),html=text.slice(0,200000).split(/\r?\n/).map(t=>'<div>'+escape(t)+'</div>').join('');state.board.items.push({id,type:'text',x:point.x-155,y:point.y-110,w:310,h:Math.min(900,Math.max(220,60+Math.ceil(text.length/33)*29)),color:colors[0],fontSize:20,html,caption:''});state.selected=new Set([id]);render();change();}
async function pasteFiles(files){const boardId=state.board.id;const originals=files.filter(f=>window.openboardDesktop?.hasOriginalFile?.(f)),bitmaps=files.filter(f=>!originals.includes(f)),point=centerPoint();if(originals.length)await importMedia(originals,point,$('media-storage').value);if(bitmaps.length&&state.board?.id===boardId){toast('Clipboard bitmap or browser file: saving one copy because no original path is available.');await importMedia(bitmaps,{x:point.x+(originals.length?350:0),y:point.y},'copy');}}
document.addEventListener('paste',e=>{if(viewing||!state.board||$('dialog').open||e.target.closest('input,textarea,[contenteditable=true]'))return;const text=e.clipboardData.getData('application/x-openboard-cards')||e.clipboardData.getData('text/plain');if(text.startsWith(CLIP_PREFIX)){e.preventDefault();phase.pasteCards(text);return;}if(e.clipboardData.files.length){e.preventDefault();pasteFiles([...e.clipboardData.files]);return;}if(text){e.preventDefault();pasteText(text);}});
function shareDialog(){
  if(!state.board)return;
  modal(`${head('Share this board')}<p>Publish a view-only snapshot including all nested boards. Card trash stays private. Everyone explores independently. Later edits stay private until you create a new share.</p><div id="share-preview" class="share-snapshot-preview" role="status">Checking snapshot contents…</div><div id="share-list"></div><form id="share-form"><label>Access<select id="share-mode"><option value="local">Local preview — this computer only</option><option value="remote">Internet link — through ngrok</option></select></label><div id="remote-setup" hidden><div class="service-info">ngrok needs a free account and access token. Its free plan includes <strong>1 GB outgoing data and 20,000 requests per month</strong>; videos can use this quickly. Visitors may see an ngrok warning page. Paid plans are optional and billed by ngrok. Your computer must stay awake and online. Traffic passes through ngrok; files remain stored here.<br><a href="https://ngrok.com/docs/pricing-limits/free-plan-limits/" target="_blank" rel="noreferrer">Service limits</a> · <a href="https://dashboard.ngrok.com/get-started/your-authtoken" target="_blank" rel="noreferrer">Get your access token</a></div><section class="token-settings" aria-label="Remember ngrok token"><p id="token-status" role="status" class="small"></p><label for="ngrok-token" id="token-label">ngrok token</label><input id="ngrok-token" type="password" autocomplete="off" maxlength="512" spellcheck="false" aria-describedby="token-help token-status" placeholder="Paste your ngrok access token"><label class="check" id="remember-label"><input id="remember-token" type="checkbox"><span>Remember on this computer</span></label><p id="token-help" class="small">Windows encrypts the saved token for your account. It stays separate from boards and backups. Leave unchecked to use a pasted token for this connection only.</p><div class="token-actions"><button type="button" id="save-token" hidden>Save token</button><button type="button" id="forget-token" class="danger" hidden>Forget token &amp; stop internet sharing</button></div><p id="token-next-connection" class="small" hidden>A replacement takes effect when the next internet connection starts.</p></section><label class="check"><input id="service-accept" type="checkbox"><span>I understand the service limits and want to connect through ngrok.</span></label></div><label>Board password <span class="muted">(at least 10 characters)</span><input id="share-password" type="text" required minlength="10" maxlength="128" autocomplete="off" value="${Array.from(crypto.getRandomValues(new Uint8Array(9))).map(n=>n.toString(16).padStart(2,'0')).join('')}"></label><p class="small">Send the password separately from the link. Links expire after 24 hours or when you stop sharing or quit the app. View-only access cannot prevent screenshots or media downloads.</p><div class="dialog-error" id="share-error"></div><div class="actions"><button class="primary" id="start-share">Start sharing</button></div></form>`);
  // Keep this dialog's elements during async operations, even if it is closed.
  const fields=new Map([...document.querySelectorAll('#dialog-content [id]')].map(element=>[element.id,element]));
  const field=id=>fields.get(id);
  const refresh=async()=>{try{const shares=await api('/api/shares');shareStatus.updateFrom(shares);field('share-list').innerHTML=shares.map(s=>`<div class="share-entry"><strong>${escape(s.title)} · ${s.remote?'Internet link':'Local preview'}</strong><input aria-label="Share link" readonly value="${escape(s.url)}"><p class="small">Captured ${s.capturedAt?new Date(s.capturedAt).toLocaleString():"earlier"} · ${s.snapshots?.reduce((n,b)=>n+b.cardCount,0)||0} cards · ${s.snapshots?.length||1} boards<br>Expires ${new Date(s.expires).toLocaleString()}</p><div class="actions"><button data-copy="${escape(s.url)}">Copy link</button><button data-open="${escape(s.url)}">Open viewer</button><button class="danger" data-stop="${s.id}">Stop sharing</button></div></div>`).join('');for(const b of field('share-list').querySelectorAll('[data-copy]'))b.onclick=()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>toast('Link copied. Send the password separately.')).catch(()=>toast('Select the link above and copy it.'));for(const b of field('share-list').querySelectorAll('[data-open]'))b.onclick=()=>window.open(b.dataset.open,'_blank','noopener');for(const b of field('share-list').querySelectorAll('[data-stop]'))b.onclick=async()=>{b.disabled=true;try{await api(`/api/shares/${b.dataset.stop}`,{method:'DELETE'});await refresh();toast('Sharing stopped. That link no longer grants access.');}catch(e){field('share-error').textContent=e.message;b.disabled=false;}};}catch(e){field('share-error').textContent=e.message;}};
  const previewId=state.board.id;
  async function updatePreview(){try{const data=await api('/api/boards/'+previewId+'/share-preview');field('share-preview').innerHTML='<strong>Snapshot contents</strong><p class="small">The saved board and its nested boards will be included. Your latest changes are saved when you start sharing.</p><ul>'+data.snapshots.map(b=>`<li><span>${escape(b.title)}</span><span class="muted">${b.cardCount} cards · ${b.mediaCount} media</span></li>`).join('')+'</ul>';}catch{field('share-preview').textContent='Snapshot preview unavailable; your board can still be shared.';}}
  updatePreview();
  let tokenBusy=false;
  const renderToken=()=>{
    const info=state.ngrokToken||{};
    field('token-status').textContent=info.saved?'Token remembered for your Windows account.':info.environmentAvailable?'A token is available from the app launch environment.':info.supported?'No token remembered yet.':'Secure saving is available on Windows only.';
    field('token-label').textContent=info.saved?'Replace saved token (optional)':'ngrok token';
    field('ngrok-token').placeholder=info.saved?'Leave blank to use your saved token':info.environmentAvailable?'Leave blank to use the launch environment token':'Paste your ngrok access token';
    field('remember-label').hidden=!info.supported;
    field('token-help').hidden=!info.supported;
    field('forget-token').hidden=!info.saved;
    field('token-next-connection').hidden=!info.saved;
    field('save-token').hidden=!info.supported||!field('remember-token').checked;
    field('save-token').disabled=tokenBusy||!field('ngrok-token').value.trim();
  };
  const saveToken=async()=>{
    state.ngrokToken=await request('/api/ngrok-token','POST',{token:field('ngrok-token').value});
    field('ngrok-token').value='';field('remember-token').checked=false;renderToken();
  };
  const tokenAction=async action=>{
    if(tokenBusy)return;tokenBusy=true;field('start-share').disabled=true;field('forget-token').disabled=true;field('share-error').textContent='';renderToken();
    try{await action();}catch(error){field('share-error').textContent=error.message;}
    finally{tokenBusy=false;field('start-share').disabled=false;field('forget-token').disabled=false;renderToken();}
  };
  field('remember-token').onchange=renderToken;field('ngrok-token').oninput=renderToken;
  field('save-token').onclick=()=>tokenAction(async()=>{await saveToken();toast('Token remembered securely on this computer.');});
  field('forget-token').onclick=()=>tokenAction(async()=>{
    state.ngrokToken=await api('/api/ngrok-token',{method:'DELETE'});field('ngrok-token').value='';field('remember-token').checked=false;
    await refresh();toast('Saved token removed. Internet sharing stopped.');
  });
  renderToken();
  api('/api/ngrok-token').then(info=>{if(field('token-status')){state.ngrokToken=info;renderToken();}}).catch(error=>{if(field('share-error'))field('share-error').textContent=error.message;});
  field('share-mode').onchange=()=>field('remote-setup').hidden=field('share-mode').value!=='remote';
  field('share-form').onsubmit=async e=>{e.preventDefault();if(tokenBusy)return;const remote=field('share-mode').value==='remote';if(remote&&!field('service-accept').checked){field('share-error').textContent='Read and accept the connection service requirements first.';return;}tokenBusy=true;field('forget-token').disabled=true;renderToken();field('start-share').disabled=true;field('start-share').textContent='Starting…';field('share-error').textContent='';try{if(!await flush())throw new Error('Save or recover your draft before sharing.');if(remote&&field('remember-token').checked&&field('ngrok-token').value.trim())await saveToken();await request('/api/shares','POST',{boardId:state.board.id,password:field('share-password').value,remote,token:field('ngrok-token').value,acceptService:field('service-accept').checked});field('ngrok-token').value='';await refresh();toast(remote?'Internet sharing is on. Copy the link above.':'Local preview is ready on this computer.');}catch(error){field('share-error').textContent=error.message;}finally{tokenBusy=false;field('forget-token').disabled=false;renderToken();field('start-share').disabled=false;field('start-share').textContent='Start sharing';}};
  refresh();
}
function help(){modal(`${head('Your space, on your computer')}<p><strong>Add:</strong> choose Note, Media or Link in the toolbar, drag files onto the canvas, or paste an image. Double-click an empty area to add a note. Paste a website address onto the canvas to add a link card. YouTube and direct media play on the board; public social posts use their website’s embed when available. Audio files (MP3, WAV, M4A, AAC, OGG, Opus, FLAC) become cards with their own player.</p><p><strong>Speak:</strong> choose Speak, talk, then press Done. Your words go into the note you are typing in, or a new one. It works on this computer only and needs voice typing set up first; if it isn’t, Openboard tells you. Windows + H also dictates into a note.</p><p><strong>Burrow:</strong> press <kbd>B</kbd> or Burrow in the side panel to browse your Burrow library and drag references onto the board. Right-click a card that came from Burrow and choose Show in Burrow to open it there. To connect the two apps, open Tools & settings, then Connect Burrow.</p><p><strong>Arrange:</strong> drag a card by its top edge or noninteractive surface. Drag empty space or Shift-click to select several cards. Use the selection toolbar and resize handles. Ctrl+G groups; Ctrl+Shift+G ungroups; Ctrl+C, Ctrl+X and Ctrl+V copy, cut and paste. Click or double-click inside a note to edit; select words and use Bold, Italic, Underline or Bullets.</p><p><strong>Explore:</strong> hold Space or middle mouse and drag to pan; select mode uses empty drag for marquee. Board options can restore legacy blank-space panning. Ctrl + scroll or the zoom buttons zoom; <kbd>F</kbd> fits the whole board. Touch supports two-finger pinch.</p><p><strong>Keyboard:</strong> <kbd>N</kbd> note, <kbd>L</kbd> link, <kbd>B</kbd> Burrow, <kbd>Ctrl+K</kbd> search, <kbd>V</kbd> select, <kbd>H</kbd> hand, <kbd>Delete</kbd> remove, <kbd>Ctrl+D</kbd> duplicate, <kbd>Ctrl+Z</kbd> undo. Arrow keys move selected cards; Shift moves faster.</p><p><strong>Back up:</strong> “Back up” downloads a ZIP of this board and its media. “Restore a backup”, under Tools & settings, creates a separate board. ZIP backups include linked originals. A copy of the data folder alone does not include linked files; back up their original folders too.</p><div class="path">${escape(state.dataPath)}</div><p><strong>Video:</strong> H.264/AAC MP4 and WebM work best. MOV and other codecs depend on the browser. Imports are limited to 4 GB per file. Local files default to Link original in the desktop window: no media copy is made. If you move or rename an original, select its card and use Relink file. Choose Copy into Openboard only when you want an independent stored copy. Pasted clipboard bitmaps without an original path are saved as a single stored copy.</p><p><strong>Sharing:</strong> each link is password-protected and view-only, expires in 24 hours, and stops when the app quits. “Stop sharing” revokes access, but cannot erase files already downloaded by viewers. Browser closing alone leaves the app running; use “Quit Openboard”, under Tools & settings, to stop it.</p><div class="actions"><button id="help-tutorial">Run tutorial again</button><button id="versions">Saved versions</button><button id="help-backup">Back up this board</button></div>`);$('help-backup').onclick=backup;$('versions').onclick=versions;$('help-tutorial').onclick=()=>onboarding.start();}
function versions(){return historyWorkspace.open();}
async function backup(){if(uploadBusy){toast('Wait for the media import to finish first.');return;}if(!await flush())return;const a=document.createElement('a');a.href=`/api/boards/${state.board.id}/backup`;a.download='';a.click();toast('Backup download started. Keep the ZIP on another drive for safekeeping.');}
async function restore(file){if(!file||viewing)return;if(!await flush())return;uploadBusy=true;toast('Checking and restoring your backup…',60000);try{const form=new FormData();form.append('file',file);const board=await api('/api/restore',{method:'POST',body:form});state.boards=await api('/api/boards');uploadBusy=false;await openBoard(board.id);toast('Restored as a new board. Existing boards were preserved.');}catch(e){toast(e.message,8000);}finally{uploadBusy=false;$('restore-input').value='';}}
async function loadViewer(){
  document.body.classList.add('viewer');$('board-title').readOnly=true;$('view-badge').hidden=false;$('save-status').textContent='Independent view · shared snapshot';
  try{state.board=await api(`/s/${viewerId}/board`);viewerRoot=state.board.id;state.camera=clone(state.board.camera);render();fit();document.title=`${state.board.title} · Openboard viewer`;return true;}
  catch(e){if(e.status===410){revokeViewer();return false;}modal(`<div class="lock-screen"><img src="/static/icon.svg" width="42" height="42" alt=""><h2>A space shared with you.</h2><p>Enter the password from the board owner to explore their board. Your view is your own.</p><form id="unlock-form"><label>Board password<input id="viewer-password" type="password" autocomplete="current-password" required autofocus></label><div class="dialog-error" id="unlock-error"></div><div class="actions"><button class="primary">Open board</button></div></form></div>`);$('dialog').oncancel=e=>e.preventDefault();$('unlock-form').onsubmit=async event=>{event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;try{await request(`/s/${viewerId}/unlock`,'POST',{password:$('viewer-password').value});$('dialog').close();await loadViewer();}catch(err){$('unlock-error').textContent=err.message;}finally{button.disabled=false;}};return false;}
}
function revokeViewer(){presentation.revoke();for(const v of document.querySelectorAll('video,audio')){v.pause();v.removeAttribute('src');v.load();}$('world').replaceChildren();state.board=null;if($('dialog').open)$('dialog').close();modal(`<div class="lock-screen"><h2>This shared space is closed.</h2><p>The owner stopped sharing, the app is offline, or the link expired. Ask the owner for a new link.</p></div>`);$('dialog').oncancel=e=>e.preventDefault();status('Sharing ended');}
if(viewing)setInterval(async()=>{if(!state.board)return;try{await api(`/s/${viewerId}/board`);}catch(e){revokeViewer();}},60000);
function bind(){
 $('board-options').onclick=()=>{modal(`${head('Board options')}<p>${escape(state.board.title)}</p><label class="check"><input type="checkbox" id="pan-pref" ${phase.blankPan()?'checked':''}> Drag empty canvas to pan (Shift-drag to select)</label><div class="actions"><button id="board-backup">Back up board</button><button id="board-export">Export board</button><button id="board-search">Find or run command</button><button id="board-settings">Workspace settings</button><button id="board-sections">Board sections</button><button id="board-properties">Properties</button><button id="board-history">Version history</button><button id="board-trash">Board trash</button><button id="board-quit">Quit Openboard</button><button id="delete-board" class="danger">Delete this board…</button></div>`);$('pan-pref').onchange=e=>phase.setBlankPan(e.target.checked);$('board-backup').onclick=backup;for(const [a,b] of [['board-export','export-board'],['board-search','header-search'],['board-settings','settings'],['board-sections','sections-button']])$(a).onclick=()=>{$('dialog').close();$(b).click();};$('board-properties').onclick=()=>{$('dialog').close();phase.showProperties();};$('board-history').onclick=versions;$('board-trash').onclick=boardTrashDialog;$('board-quit').onclick=()=>{$('dialog').close();$('quit').click();};$('delete-board').onclick=deleteBoardDialog;};
 for(const button of document.querySelectorAll('[data-align]'))button.onclick=()=>alignItems(button.dataset.align);
 $('edit-note').onclick=()=>startEditing(selected()?.id);
 $('fit-note').onclick=()=>{const item=selected();if(!item||item.type!=='text'||features.locked(item)||item.columnId)return;endEditing();const body=$('world').querySelector('[data-id="'+item.id+'"] .item-body');const sample=body.cloneNode(true);sample.style.cssText='position:absolute;visibility:hidden;pointer-events:none;width:'+item.w+'px;height:auto;min-height:0;overflow:visible;font-size:'+(item.fontSize||20)+'px';applyTypography(sample,item);sample.removeAttribute('contenteditable');$('world').append(sample);const h=Math.ceil(sample.scrollHeight+25);sample.remove();remember();item.h=Math.max(100,Math.min(4000,h));render();change();};
 $('compact-note').onclick=()=>{const item=selected();if(!item||item.type!=='text'||features.locked(item)||item.columnId)return;endEditing();remember();Object.assign(item,{w:220,h:160,fontSize:18});render();change();};
 $('new-board').onclick=newBoard;$('search').oninput=renderLibrary;$('library-toggle').onclick=()=>document.body.classList.toggle('library-closed');
 $('media-storage').value=localStorage.getItem('openboard-media-storage')==='copy'?'copy':'linked';$('media-storage').onchange=()=>localStorage.setItem('openboard-media-storage',$('media-storage').value);$('refresh-link').onclick=()=>loadLinkPreview(selected(),true);$('relink-file').onclick=()=>{relinkingId=selected()?.id;$('relink-input').click();};$('relink-input').onchange=e=>relinkFile(e.target.files[0]);$('add-link').onclick=()=>linkDialog();$('edit-link').onclick=()=>linkDialog(selected());$('add-note').onclick=()=>addNote();$('empty-note').onclick=()=>addNote();$('add-media').onclick=()=>$('media-input').click();$('media-input').onchange=e=>importMedia(e.target.files);
 $('select-tool').onclick=()=>setMode('select');$('pan-tool').onclick=()=>setMode('pan');$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);$('fit').onclick=()=>fit();
 $('zoom-in').onclick=()=>{zoom(1.2);persistCamera();};$('zoom-out').onclick=()=>{zoom(1/1.2);persistCamera();};$('zoom-value').onclick=()=>{zoom(1/state.camera.z);persistCamera();};
 $('close-inspector').onclick=()=>select(null);$('delete').onclick=removeSelected;$('duplicate').onclick=duplicate;$('front').onclick=()=>phase.layer('forward');
 $('font-size').onchange=e=>{const size=e.target.valueAsNumber;if(!Number.isFinite(size)){e.target.value=selected()?.fontSize||20;return;}modifySelection({fontSize:Math.max(12,Math.min(96,Math.round(size)))});};for(const [id,field] of [['item-width','w'],['item-height','h'],['item-x','x'],['item-y','y']])$(id).onchange=e=>{if(e.target.value.trim())phase.numeric(field,Number(e.target.value));};$('caption').onchange=e=>modifySelection({caption:e.target.value});
 $('board-title').oninput=e=>{if(viewing)return;state.board.title=e.target.value||'Untitled board';change();};$('board-title').onblur=()=>{document.title=`${state.board.title} · Openboard`;};
 $('share').onclick=shareDialog;$('backup').onclick=backup;$('restore').onclick=()=>$('restore-input').click();$('restore-input').onchange=e=>restore(e.target.files[0]);$('help').onclick=help;
 $('quit').onclick=async()=>{if(uploadBusy){toast('Wait for the media import to finish before quitting.');return;}if(!await flush())return;modal(`${head('Quit Openboard?')}<p>Your work is saved. All shared links will stop working. Launch Openboard again whenever you’re ready.</p><div class="actions"><button id="cancel-quit">Keep working</button><button class="primary" id="confirm-quit">Save & quit</button></div>`);$('cancel-quit').onclick=()=>$('dialog').close();$('confirm-quit').onclick=async()=>{await request('/api/shutdown','POST',{});$('dialog-content').innerHTML='<h2>All tucked away.</h2><p>Openboard has stopped. You can close this window.</p>';status('App stopped');window.openboardDesktop?.closeWindow();};};
}
document.addEventListener('keydown',e=>{
 const editing=e.target.closest('input,textarea,select,[contenteditable=true]');if($('dialog').open)return;
 if(e.key==='Escape'){if(gesture){finishGesture(true);return;}if(phase.menuOpen()){phase.closeMenu();return;}if(state.editing){endEditing();if(!phase.leaveGroup())select(null);return;}if(phase.leaveGroup())return;select(null);return;}
 if(editing)return;
 if(e.target.closest('button,a')&&['Space','Enter'].includes(e.code))return;
 if(e.code==='Space'){spaceHeld=true;$('canvas').classList.add('hand');e.preventDefault();}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==='0'){e.preventDefault();zoom(1/state.camera.z);persistCamera();return;}if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();fit(e.shiftKey&&!viewing?phase.selected():null);}
 if(viewing||!state.board)return;
 if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();phase.showContext();return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();endEditing();phase.selectAll();return;}
 if(phase.layoutShortcut?.(e))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='g'){e.preventDefault();e.shiftKey?phase.ungroup():phase.group();return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();undo(true);return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save();return;}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==='Enter'&&selected()?.type==='text'){e.preventDefault();startEditing(selected().id);return;}
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removeSelected();}
 if(e.key.toLowerCase()==='n'){e.preventDefault();addNote();}if(e.key.toLowerCase()==='l'){e.preventDefault();linkDialog();}
 if(e.key.toLowerCase()==='h')setMode('pan');if(e.key.toLowerCase()==='v')setMode('select');
 if(e.key.startsWith('Arrow')&&state.selected.size){e.preventDefault();const moving=new Set(phase.movable().map(i=>i.id));if(!moving.size)return;if(!e.repeat)remember();for(const item of state.board.items)if(moving.has(item.id)){const d=e.shiftKey?20:2;item.x+=(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0);item.y+=(e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0);}render();change();}
});
document.addEventListener('keyup',e=>{if(e.code==='Space'){spaceHeld=false;$('canvas').classList.toggle('hand',state.mode==='pan');}});
window.addEventListener('blur',()=>{spaceHeld=false;if(gesture)finishGesture(true);});
window.addEventListener('resize',()=>phase.updateControls());
const features=initFeatures({state,$,viewing,viewerId,api,request,modal,head,toast,remember,change,render,select,selected,centerPoint,openBoard,flush,uid,mediaURL,endEditing,navigate:id=>workspace.navigate(id),searchDialog:()=>workspace.palette()});
const mediaVisibility=initMediaVisibility({state,$,viewing,mediaURL,decorate:(node,item)=>features.decorate(node,item),loadPreview:loadLinkPreview});
document.addEventListener('openboard-clear-media-cache',()=>{mediaVisibility.clearCache();toast('In-memory media previews cleared. Original files are unchanged.');});
const phase=initInteraction({state,$,viewing,toast,remember,change,render,renderSelection,endEditing,uid,api,request,centerPoint,worldPoint,features,removeSelected,duplicate,addNote,pasteText,startEditing,editMediaCaption,mediaSourceDialog,rangeDialog,reviewMedia:()=>phaseMedia.reviewMedia(selected()),showInBurrow:item=>item?.origin?.app==='burrow'&&burrowPanel?.openBurrow(item.origin.key),focusSelection:()=>fit(phase.selected()),isGesturing:()=>!!gesture?.moved,onboardingEvent:event=>onboarding.signal(event)});
bind();
initStudio({state,$});
let viewerRoot=null;
async function openAnyBoard(id){if(!viewing)return openBoard(id);try{const b=await api(id===viewerRoot?"/s/"+viewerId+"/board":"/s/"+viewerId+"/boards/"+id);state.board=b;state.camera=clone(b.camera);$("world").replaceChildren();render();fit();}catch(e){toast(e.message);}}
const typography=initTypography({state,$,viewing,modify:modifySelection,format:formatNote,locked:features.locked});
const presentation=initPresentation({state,$,viewing,modal,head,escape,toast,remember,change,flush,endEditing,render,cameraRender,clearControls:()=>{phase.reset();phase.closeMenu();typography.hide();},busy:()=>uploadBusy});
const workspace=initWorkspace({state,$,viewing,modal,head,escape,toast,uid,remember,change,render,endEditing,flush,api,request,cameraRender,persistCamera,fit,zoom,properties:()=>phase.toggleProperties(),updateControls:()=>phase.updateControls(),openAnyBoard,renderLibrary,deleteBoardDialog,selected:()=>phase.selected(),centerPoint,select,onboardingEvent:event=>onboarding.signal(event),startOnboarding:()=>onboarding.start(),showHistory:versions});
const phaseMedia=initMediaWorkflow({$,state,viewing,toast,escape,head,modal,render,change,remember,save,endEditing,dimensions,mediaURL,uid,api,selected,relinkAsset,revealOriginal,busy:()=>uploadBusy,setBusy:value=>{uploadBusy=value;}});
const onboarding=initOnboarding({state,$,viewing,modal,api,request,flush,openBoard,fit,toast,escape,newBoard,gesturing:()=>!!gesture,clearSelection:()=>select(null)});
const shareStatus=initShareStatus({state,$,api,toast,openDialog:shareDialog,viewing});
const production=initProduction({state,$,viewing,modal,head,escape,toast,uid,remember,change,render,endEditing,flush,request,api,openBoard,phase,fit,cameraRender,persistCamera});
const historyWorkspace=initHistoryWorkspace({state,$,viewing,modal,head,escape,toast,api,request,flush,openBoard});
initSpeech({$,state,viewing,api,toast,modal,head,escape,remember,render,change,pasteText,centerPoint,features});
if(!viewing)initBurrowConnection({$,api,request,modal,head,toast});
const burrowPanel=viewing?null:initBurrowPanel({$,state,api,request,toast,uid,remember,render,change,endEditing,select,fit,worldPoint,centerPoint,isGesturing:()=>!!gesture?.moved});
async function init(){
 if(viewing){await loadViewer();return;}
 try{Object.assign(state,await api('/api/bootstrap'));state.boards=await api('/api/boards');const fresh=!state.boards.length;
  if(fresh){const board=await request('/api/boards','POST',{title:'My first board',items:[],camera:{x:80,y:70,z:1}});state.boards.push(board);}
  const last=localStorage.getItem('openboard-last');await openBoard(state.boards.find(b=>b.id===last)?.id||state.boards[0].id);onboarding.maybeStart(fresh);burrowPanel.restore();
 }catch(e){status('App unavailable',true);toast('Openboard is not running. Use Launch Openboard to start it, then refresh this window.',10000);}
}
init();

// Pick up append-only web clips while idle; conflicting editor drafts retain the usual recovery path.
if(!viewing)setInterval(async()=>{if(!state.board||state.presentationActive||state.editing||gesture||uploadBusy||$('dialog').open||state.saving||state.conflict||state.savedEpoch<state.epoch)return;const id=state.board.id,revision=state.board.revision;try{const fresh=await api('/api/boards/'+id);if(!state.presentationActive&&state.board?.id===id&&state.board.revision===revision&&state.savedEpoch===state.epoch&&!state.editing&&!gesture&&fresh.revision>revision){const ids=new Set(state.board.items.map(i=>i.id)),added=fresh.items.filter(i=>!ids.has(i.id)&&i.origin?.app==='burrow').length;state.board=fresh;state.history=[];state.future=[];render();toast(added?added+' new Burrow '+(added===1?'reference':'references')+' arrived.':'New content arrived from another window or the web clipper.');}}catch{}},4000);
