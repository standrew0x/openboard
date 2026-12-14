import { templates, templateSeed, stylePresets } from './production-model.js';
import {noteFonts,normalizeTypography} from './typography.js';
import { boundsOf } from './geometry.js';
export const templateControls=()=>'<label>Start from<select id="new-template">'+templates.map(t=>'<option value="'+t[0]+'">'+t[1]+'</option>').join('')+'</select></label><label class="check"><input type="checkbox" id="template-sections" checked> Include named sections</label>';
export function initProduction(c){
 const {state,$,viewing,modal,head,escape:esc,toast,uid,remember,change,render,endEditing,flush,request,api,openBoard,phase,fit,cameraRender,persistCamera}=c;
 if(viewing){const b=document.createElement('button');b.id='viewer-saved-views';b.textContent='Saved views';b.hidden=true;$('topbar').insertBefore(b,$('view-badge'));b.onclick=()=>{const all=state.board?.views||[];modal(head('Saved views')+'<div class="production-view-list">'+all.map(v=>'<button data-view="'+v.id+'">'+esc(v.title)+'</button>').join('')+'</div>');document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{const v=all.find(v=>v.id===el.dataset.view),canvas=$('canvas');$('dialog').close();state.camera={x:canvas.clientWidth/2-v.cx*v.z,y:canvas.clientHeight/2-v.cy*v.z,z:v.z};cameraRender();});};return {render(){b.hidden=!(state.board?.views||[]).length;}};}
 let receipt=null,drag=null,active=null,lineId=null,connecting=null,targetNode=null,raf=0;
 const canvas=$('canvas'),world=$('world'),list=$('board-list');
 const button=document.createElement('button');button.id='production-menu';button.textContent='Project';button.title='Project templates, styles and saved views';$('header-actions').insertBefore(button,$('board-options'));button.onclick=menu;
 const controls=document.createElement('div');controls.id='production-selection';controls.hidden=true;controls.innerHTML='<button id="connect-handle" title="Drag to another card to connect" aria-label="Connect selected card">↗</button><button id="transfer-handle" draggable="true" title="Drag cards to a board in the library; Ctrl to copy" aria-label="Transfer selected cards">⇢</button>';canvas.append(controls);
 const undoButton=document.createElement('button');undoButton.id='production-undo-transfer';undoButton.hidden=true;undoButton.textContent='Undo last transfer';undoButton.onclick=undoTransfer;canvas.append(undoButton);
 const handle=$('connect-handle'),transfer=$('transfer-handle');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='connection-preview';svg.setAttribute('aria-hidden','true');svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4"/>';svg.hidden=true;canvas.append(svg);
 const endpoint=document.createElement('div');endpoint.id='production-endpoints';endpoint.hidden=true;endpoint.innerHTML='<button data-endpoint="from" title="Drag start to a different card" aria-label="Move connection start"></button><button data-endpoint="to" title="Drag end to a different card" aria-label="Move connection end"></button>';canvas.append(endpoint);
 const item=id=>state.board?.items.find(i=>i.id===id),node=id=>world.querySelector('[data-id="'+id+'"]');
 const selection=()=>state.selected.size?phase.selected():[];
 function update(mut){endEditing();remember();mut();render();change();}
 function openThen(fn){$('dialog').close();fn();}
 function templateDialog(){
 modal(head('Add a project structure')+'<p>Insert reusable starter cards below your existing content. Nothing on your board is replaced.</p>'+templateControls()+'<div class="actions"><button class="primary" id="insert-template">Insert template</button></div>');
 $('new-template').querySelector('option[value=blank]').remove();
 $('insert-template').onclick=()=>{
 const current=[...state.board.items,...(state.board.sections||[])],box=boundsOf(current),seed=templateSeed($('new-template').value,uid,$('template-sections').checked,{x:box?.x||0,y:box?.bottom||0});
 if(state.board.items.length+seed.items.length>2000||(state.board.sections||[]).length+seed.sections.length>200){toast('There is not enough room to insert this template.');return;}
 $('dialog').close();update(()=>{state.board.items.push(...seed.items);(state.board.sections??=[]).push(...seed.sections);state.selected=new Set(seed.items.map(i=>i.id));});fit(seed.items);toast('Project structure inserted.');
 };
 }
 function menu(){
 if(!state.board)return;
 modal(head('Project tools')+'<p>Plan a project, reuse visual styles, save a location, or move cards between boards.</p><div class="production-menu-grid"><button id="production-template"><strong>Templates</strong><span>Add a reusable project structure</span></button><button id="production-styles"><strong>Board &amp; note styles</strong><span>Apply or save a reusable style</span></button><button id="production-views"><strong>Saved views</strong><span>Return to named canvas locations</span></button><button id="production-transfer"><strong>Move / copy cards</strong><span>Transfer the selected cards</span></button><button id="production-burrow"><strong>Burrow arrivals</strong><span>Choose this board’s reference destination</span></button><button id="production-undo" '+(receipt?'':'disabled')+'><strong>Undo last transfer</strong><span>Restore the prior saved board contents</span></button></div>');
 $('production-template').onclick=()=>openThen(templateDialog);
 $('production-styles').onclick=()=>openThen(styles);
 $('production-views').onclick=()=>openThen(views);
 $('production-transfer').disabled=!selection().length||state.boards.length<2;
 $('production-transfer').onclick=()=>openThen(()=>transferDialog());
 $('production-burrow').onclick=()=>openThen(burrow);
 $('production-undo').onclick=()=>openThen(undoTransfer);
 }
 function userStyles(){
 try{const arr=JSON.parse(localStorage.getItem('openboard-note-styles')||'[]');return Array.isArray(arr)?arr.filter(s=>s&&typeof s.title==='string'&&/^#[a-f0-9]{6}$/i.test(s.color)&&Number.isFinite(s.fontSize)).slice(0,25):[];}catch{return [];}
 }
 function styles(){
 const presets=[...stylePresets,...userStyles()],notes=selection().filter(i=>i.type==='text'&&!i.locked&&!item(i.columnId)?.locked);
 modal(head('Board & note styles')+'<p>Choose color, typeface, size and spacing for your selected notes, or save the first selected note as your own local style.</p><div class="production-style-list">'+presets.map((s,i)=>'<button data-style="'+i+'" '+(notes.length?'':'disabled')+'><span class="style-swatch" style="background:'+s.color+'">Aa</span><span>'+esc(s.title)+' · '+s.fontSize+' px · '+(noteFonts[s.fontFamily]?.label||'System sans')+'</span></button>').join('')+'</div><form id="save-style"><label>New style name<input id="new-style-name" maxlength="50" placeholder="e.g. Client feedback" required></label><div class="actions"><button class="primary" '+(notes.length?'':'disabled')+'>Save current style</button></div></form>'+(!notes.length?'<p>Select an unlocked text note to use styles.</p>':'')+'<hr><h3>Section style</h3><p>Apply a consistent tone to the existing section frames on this board.</p><div class="production-section-styles">'+[['neutral','Neutral'],['blue','Blueprint'],['sage','Studio green'],['amber','Warm paper'],['rose','Review rose'],['none','Outline only']].map(([tone,name])=>'<button data-section-tone="'+tone+'" '+((state.board.sections||[]).length?'':'disabled')+'>'+name+'</button>').join('')+'</div>');
 document.querySelectorAll('[data-section-tone]').forEach(b=>b.onclick=()=>{$('dialog').close();update(()=>state.board.sections.forEach(s=>s.tone=b.dataset.sectionTone));toast('Section style applied.');});
 document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{const s=presets[+b.dataset.style];$('dialog').close();update(()=>notes.forEach(i=>Object.assign(i,{color:s.color,fontSize:s.fontSize,fontFamily:"system",textAlign:"left",lineSpacing:"normal",...normalizeTypography(s)})));});
 $('save-style').onsubmit=e=>{e.preventDefault();const note=notes[0],name=$('new-style-name').value.trim(),arr=userStyles();if(!note||!name)return;try{localStorage.setItem('openboard-note-styles',JSON.stringify([{title:name,color:note.color,fontSize:note.fontSize,...normalizeTypography(note)},...arr].slice(0,25)));$('dialog').close();toast('Note style saved on this computer.');}catch{toast('Could not save this style.');}};
 }
 function captureView(){const {x,y,z}=state.camera;return {cx:(canvas.clientWidth/2-x)/z,cy:(canvas.clientHeight/2-y)/z,z};}
 function views(){
 const all=state.board.views||[];
 modal(head('Saved views')+'<p>Save a named camera position. Jump back to it without moving any cards.</p><div class="production-view-list">'+(all.length?all.map(v=>'<div><button data-view="'+v.id+'">'+esc(v.title)+' <span>'+Math.round(v.z*100)+'%</span></button><button data-view-edit="'+v.id+'" title="Rename saved view">Rename</button><button data-view-remove="'+v.id+'" title="Remove saved view" class="danger">Remove</button></div>').join(''):'<p>No saved views yet.</p>')+'</div><form id="save-view"><label>Save current location<input id="view-title" maxlength="120" required placeholder="e.g. First draft"></label><div class="actions"><button class="primary" '+(all.length>=100?'disabled':'')+'>Save view</button></div></form>');
 $('save-view').onsubmit=e=>{e.preventDefault();const title=$('view-title').value.trim();if(!title)return;$('dialog').close();update(()=>(state.board.views??=[]).push({id:uid(),title,...captureView()}));toast('Saved view: '+title);};
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{const v=all.find(v=>v.id===b.dataset.view);$('dialog').close();state.camera={x:canvas.clientWidth/2-v.cx*v.z,y:canvas.clientHeight/2-v.cy*v.z,z:v.z};cameraRender();persistCamera();schedule();});
 document.querySelectorAll('[data-view-edit]').forEach(b=>b.onclick=()=>{const v=all.find(v=>v.id===b.dataset.viewEdit);$('dialog').close();modal(head('Rename saved view')+'<form id="rename-view"><label>Name<input id="view-rename" required maxlength="120" value="'+esc(v.title)+'"></label><div class="actions"><button class="primary">Save name</button></div></form>');$('rename-view').onsubmit=e=>{e.preventDefault();const name=$('view-rename').value.trim();if(!name)return;$('dialog').close();update(()=>v.title=name);};});
 document.querySelectorAll('[data-view-remove]').forEach(b=>b.onclick=()=>{$('dialog').close();update(()=>state.board.views=all.filter(v=>v.id!==b.dataset.viewRemove));views();});
 }
 function burrow(){
 const sections=(state.board.sections||[]).filter(s=>!s.collapsed);
 modal(head('Burrow arrivals')+'<p>References sent from your paired Burrow desktop app arrive in this board’s Inbox or the section you select. Existing cards are not moved.</p><form id="burrow-destination-form"><label>Destination<select id="burrow-destination"><option value="">Inbox · Burrow</option>'+sections.map(s=>'<option value="'+s.id+'" '+(s.id===state.board.burrowDestination?'selected':'')+'>'+esc(s.title)+'</option>').join('')+'</select></label><div class="actions"><button class="primary">Save destination</button></div></form>');
 $('burrow-destination-form').onsubmit=e=>{e.preventDefault();const dest=$('burrow-destination').value;$('dialog').close();update(()=>state.board.burrowDestination=dest||'');toast('Burrow destination saved.');};
 }
 function transferDialog(target='',mode='move',ids=selection().map(i=>i.id)){
 const sourceId=state.board.id,boards=state.boards.filter(b=>b.id!==sourceId);
 if(!ids.length||!boards.length)return;
 modal(head('Transfer cards')+'<p>Move or copy '+ids.length+' selected card'+(ids.length===1?'':'s')+'. Groups and columns stay together; internal connections and original media references are preserved.</p><form id="transfer-form"><label>Destination board<select id="transfer-destination">'+boards.map(b=>'<option value="'+b.id+'" '+(b.id===target?'selected':'')+'>'+esc(b.title)+'</option>').join('')+'</select></label><label>Action<select id="transfer-mode"><option value="move" '+(mode==='move'?'selected':'')+'>Move cards</option><option value="copy" '+(mode==='copy'?'selected':'')+'>Copy cards</option></select></label><p class="small">A moved nested board stays linked; if it belongs to the source board, its library parent moves with it. Connections to cards outside the selection stay in version history.</p><div id="transfer-error" class="dialog-error"></div><div class="actions"><button type="button" data-close>Cancel</button><button class="primary">Transfer cards</button></div></form>');
 $('transfer-form').onsubmit=async e=>{e.preventDefault();const submit=e.submitter,dest=$('transfer-destination').value,m=$('transfer-mode').value;submit.disabled=true;
 try{if(state.board.id!==sourceId||!await flush())throw Error('Save your board before transferring cards.');const result=await request('/api/card-transfers','POST',{sourceId,targetId:dest,revision:state.board.revision,ids,mode:m});receipt=result.receipt;undoButton.hidden=false;undoButton.textContent='Undo '+m;$('dialog').close();state.boards=await api('/api/boards');await openBoard(sourceId);toast((m==='copy'?'Copied ':'Moved ')+result.count+' cards to '+result.targetTitle+'.');}catch(err){if($('transfer-error'))$('transfer-error').textContent=err.message;else toast(err.message);submit.disabled=false;}};
 }
 async function undoTransfer(){
 if(!receipt)return;undoButton.disabled=true;
 try{if(!await flush())throw Error('Save your work before undoing the transfer.');await request('/api/card-transfers/'+receipt+'/undo','POST',{});receipt=null;undoButton.hidden=true;const id=state.board.id;state.boards=await api('/api/boards');await openBoard(id);toast('Transfer undone.');}catch(e){toast(e.message);}finally{undoButton.disabled=false;}
 }
 transfer.addEventListener('click',()=>transferDialog());
 transfer.addEventListener('dragstart',e=>{const ids=selection().map(i=>i.id);if(!ids.length){e.preventDefault();return;}drag={ids,sourceId:state.board.id};e.dataTransfer.effectAllowed='copyMove';e.dataTransfer.setData('application/x-openboard-card-transfer','selected');document.body.classList.add('card-transfer-active');});
 function clearDrop(){list.querySelectorAll('.transfer-target').forEach(e=>e.classList.remove('transfer-target'));document.body.classList.remove('card-transfer-active');drag=null;}
 transfer.addEventListener('dragend',clearDrop);
 list.addEventListener('dragover',e=>{if(!drag)return;const b=e.target.closest('.board-link[data-board]');if(!b||b.dataset.board===drag.sourceId)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=e.ctrlKey||e.altKey?'copy':'move';list.querySelectorAll('.transfer-target').forEach(n=>n.classList.toggle('transfer-target',n===b));b.classList.add('transfer-target');});
 list.addEventListener('dragleave',e=>{const b=e.target.closest('.board-link');if(b&&!b.contains(e.relatedTarget))b.classList.remove('transfer-target');});
 list.addEventListener('drop',e=>{if(!drag)return;const b=e.target.closest('.board-link[data-board]');if(!b||b.dataset.board===drag.sourceId)return;e.preventDefault();e.stopPropagation();const ids=drag.ids,mode=e.ctrlKey||e.altKey?'copy':'move',dest=b.dataset.board;clearDrop();transferDialog(dest,mode,ids);});
 const rel=e=>{const rect=canvas.getBoundingClientRect();return{x:e.clientX-rect.left,y:e.clientY-rect.top};};
 const visible=(r,cr)=>r.right>cr.left&&r.left<cr.right&&r.bottom>cr.top&&r.top<cr.bottom;
 function selectedNode(){const items=selection();return items.length===1?node(items[0].id):null;}
 function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;position();});}
 function position(){
 if(!state.board)return;if(!state.selected.size&&!lineId){controls.hidden=true;endpoint.hidden=true;editButton.hidden=true;return;}const cr=canvas.getBoundingClientRect(),items=selection(),n=items.length===1?node(items[0].id):null,selectedBox=n?.getBoundingClientRect();
 let box=selectedBox;
 if(!box&&items.length){const b=boundsOf(items),z=state.camera.z;box={left:cr.left+state.camera.x+b.x*z,top:cr.top+state.camera.y+b.y*z,right:cr.left+state.camera.x+b.right*z,bottom:cr.top+state.camera.y+b.bottom*z};}
 controls.hidden=!box||!visible(box,cr)||!!state.editing||state.mode==='pan';handle.hidden=items.length!==1;
 if(!controls.hidden){controls.style.left=Math.max(4,Math.min(cr.width-74,box.right-cr.left+8))+'px';controls.style.top=Math.max(4,Math.min(cr.height-44,(box.top+box.bottom)/2-cr.top-16))+'px';}
 const line=state.board.connections?.find(l=>l.id===lineId);
 const path=line&&world.querySelector('[data-connection="'+line.id+'"]');
 endpoint.hidden=!line||!path||items.length>0;editButton.hidden=endpoint.hidden;
 if(!endpoint.hidden){const len=path.getTotalLength(),a=path.getPointAtLength(0),b=path.getPointAtLength(len),{x,y,z}=state.camera;
 for(const [n,pt] of [[endpoint.children[0],a],[endpoint.children[1],b]]){n.style.left=(x+pt.x*z)+'px';n.style.top=(y+pt.y*z)+'px';}}
 }
 new MutationObserver(schedule).observe(world,{attributes:true,attributeFilter:['style']});
 window.addEventListener('resize',schedule);
 function clearConnect(){if(targetNode)targetNode.classList.remove('connection-target');targetNode=null;connecting=null;svg.hidden=true;canvas.classList.remove('connecting-cards');}
 function hit(e){const n=document.elementFromPoint(e.clientX,e.clientY)?.closest('.board-item');return n&&!n.hidden?n:null;}
 function preview(e){if(!connecting)return;const p=rel(e);svg.querySelector('path').setAttribute('d','M '+connecting.start.x+' '+connecting.start.y+' L '+p.x+' '+p.y);svg.hidden=false;const n=hit(e);if(n!==targetNode){targetNode?.classList.remove('connection-target');targetNode=n;if(n&&n.dataset.id!==connecting.other)n.classList.add('connection-target');}}
 function endConnect(e){if(!connecting)return;const n=hit(e),g=connecting,to=n?.dataset.id;clearConnect();if(!to||to===g.other||!item(to))return;update(()=>{state.board.connections??=[];if(g.line){const l=state.board.connections.find(l=>l.id===g.line);if(l)l[g.side]=to;}else{const l={id:uid(),from:g.other,to,label:'',color:'#64786b',arrow:true,curved:false};state.board.connections.push(l);lineId=l.id;}});toast(g.line?'Connection updated.':'Connection created.');}
 function dragConnect(e,other,side=null,id=null){
 if(e.button!==0||!other)return;e.stopPropagation();e.preventDefault();const start=rel(e);connecting={start,other,line:id,side};canvas.classList.add('connecting-cards');e.currentTarget.setPointerCapture(e.pointerId);preview(e);
 }
 handle.addEventListener('pointerdown',e=>dragConnect(e,selection()[0]?.id));
 handle.addEventListener('pointermove',e=>{if(connecting)preview(e);});handle.addEventListener('pointerup',endConnect);handle.addEventListener('pointercancel',clearConnect);
 handle.addEventListener('click',e=>{if(e.detail===0){const id=selection()[0]?.id;if(id)connectionEditor(null,id);}});
 transfer.addEventListener('pointerdown',e=>e.stopPropagation());
 for(const b of endpoint.children){b.addEventListener('pointerdown',e=>{const l=state.board.connections?.find(l=>l.id===lineId),side=b.dataset.endpoint;if(l)dragConnect(e,side==='from'?l.to:l.from,side,l.id);});b.addEventListener('pointermove',e=>{if(connecting)preview(e);});b.addEventListener('pointerup',endConnect);b.addEventListener('pointercancel',clearConnect);}
 canvas.addEventListener('pointerdown',e=>{const path=e.target.closest('[data-connection]');if(path&&!viewing&&e.button===0&&state.mode!=='pan'){e.preventDefault();e.stopImmediatePropagation();lineId=path.dataset.connection;state.selected.clear();render();schedule();}else if(!e.target.closest('#production-endpoints,#production-selection,#connection-edit-selected,#production-undo-transfer')){lineId=null;schedule();}},true);
 canvas.addEventListener('dblclick',e=>{const path=e.target.closest('[data-connection]');if(path){e.preventDefault();e.stopImmediatePropagation();connectionEditor(path.dataset.connection);}},true);
 canvas.addEventListener('contextmenu',e=>{const path=e.target.closest('[data-connection]');if(path){e.preventDefault();e.stopImmediatePropagation();connectionEditor(path.dataset.connection);}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&connecting){clearConnect();e.stopImmediatePropagation();}if((e.key==='Delete'||e.key==='Backspace')&&lineId&&!state.selected.size&&!$('dialog').open&&!(document.activeElement?.matches('input,textarea,[contenteditable=true]'))){e.preventDefault();e.stopImmediatePropagation();const id=lineId;lineId=null;update(()=>state.board.connections=state.board.connections.filter(l=>l.id!==id));}},true);
 function connectionEditor(id,from){
 const l=state.board.connections?.find(l=>l.id===id);
 const options=selected=>state.board.items.map(i=>'<option value="'+i.id+'" '+(i.id===selected?'selected':'')+'>'+esc((i.title||i.caption||i.html?.replace(/<[^>]+>/g,'')||i.type).slice(0,90))+'</option>').join('');
 const endpoints=l?'':'<label>From<select id="direct-from">'+options(from)+'</select></label><label>To<select id="direct-to">'+options(state.board.items.find(i=>i.id!==from)?.id)+'</select></label>';
 modal(head(l?'Edit connection':'Connect cards')+'<form id="direct-connection">'+endpoints+'<label>Label<input maxlength="120" id="direct-label" value="'+esc(l?.label||'')+'"></label><label>Color<input type="color" id="direct-color" value="'+(l?.color||'#64786b')+'"></label><label class="check"><input type="checkbox" id="direct-arrow" '+(l?.arrow===false?'':'checked')+'> Arrow</label><label class="check"><input type="checkbox" id="direct-curve" '+(l?.curved?'checked':'')+'> Curved line</label><div id="direct-error" class="dialog-error"></div><div class="actions">'+(l?'<button type="button" class="danger" id="remove-direct">Remove connection</button>':'')+'<button class="primary">Save connection</button></div></form>');
 $('direct-connection').onsubmit=e=>{e.preventDefault();const props={id:l?.id||uid(),from:l?.from||$('direct-from').value,to:l?.to||$('direct-to').value,label:$('direct-label').value,color:$('direct-color').value,arrow:$('direct-arrow').checked,curved:$('direct-curve').checked};if(props.from===props.to){$('direct-error').textContent='Choose two different cards.';return;}$('dialog').close();update(()=>{if(l)Object.assign(l,props);else(state.board.connections??=[]).push(props);});};
 if(l)$('remove-direct').onclick=()=>{$('dialog').close();lineId=null;update(()=>state.board.connections=state.board.connections.filter(v=>v.id!==l.id));};
 }
 // Selecting a line reveals endpoint handles and its small edit control, rather than a list of every connection.
 const editButton=document.createElement('button');editButton.id='connection-edit-selected';editButton.textContent='Edit connection';editButton.title='Edit or remove selected connection';editButton.hidden=true;canvas.append(editButton);editButton.onclick=()=>connectionEditor(lineId);
 function afterRender(){if(active!==state.board?.id){active=state.board?.id;lineId=null;clearConnect();}editButton.hidden=!lineId||!!state.selected.size;position();}
 return {render:afterRender};
}

