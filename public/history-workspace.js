import { visibleHeight,isHidden } from './board-view.js';
import { boundsOf } from './geometry.js';
const kindName={text:'Note',image:'Image',video:'Video',audio:'Audio',link:'Link',column:'Column',board:'Nested board',tasks:'Checklist'};
const date=value=>value?new Date(value).toLocaleString():'Unknown date';
const cardText=i=>String(i.title||i.caption||(i.type==='text'?i.html?.replace(/<[^>]*>/g,' '):'')||kindName[i.type]||'Card').replace(/\s+/g,' ').trim().slice(0,100);
const compare=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function versionDifference(snapshot,current){
 const before=new Map(snapshot.items.map(i=>[i.id,i])),now=new Map(current.items.map(i=>[i.id,i]));
 return {olderOnly:snapshot.items.filter(i=>!now.has(i.id)).length,currentOnly:current.items.filter(i=>!before.has(i.id)).length,changed:snapshot.items.filter(i=>now.has(i.id)&&!compare(i,now.get(i.id))).length};
}

/** Paint a read-only, lightweight overview without fetching embedded URLs, thumbnails or original files. */
function paint(canvas,board){
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,dark=document.documentElement.dataset.theme==='dark';
 ctx.fillStyle=dark?'#252a32':'#f1f3f7';ctx.fillRect(0,0,w,h);
 const cards=board.items.filter(i=>!isHidden(board,i)),sections=(board.sections||[]).map(s=>({...s,h:s.collapsed?50:s.h}));
 const bounds=boundsOf([...cards,...sections]);
 if(!bounds){ctx.fillStyle=dark?'#aab3c1':'#798797';ctx.font='14px Segoe UI';ctx.textAlign='center';ctx.fillText('Empty canvas',w/2,h/2);return;}
 const z=Math.min((w-32)/Math.max(bounds.w,1),(h-32)/Math.max(bounds.h,1)),x=(w-bounds.w*z)/2-bounds.x*z,y=(h-bounds.h*z)/2-bounds.y*z;
 const rect=(i,fill,stroke)=>{const X=x+i.x*z,Y=y+i.y*z,W=Math.max(2,i.w*z),H=Math.max(2,visibleHeight(i)*z);ctx.fillStyle=fill;ctx.fillRect(X,Y,W,H);if(stroke){ctx.strokeStyle=stroke;ctx.strokeRect(X+.5,Y+.5,Math.max(0,W-1),Math.max(0,H-1));}};
 for(const s of sections)rect(s,dark?'#3b4654':'#dde4ee',dark?'#566579':'#bdc9d8');
 const live=new Map(cards.map(i=>[i.id,i]));ctx.strokeStyle=dark?'#798da5':'#8d9bad';ctx.lineWidth=1;
 for(const line of board.connections||[]){const a=live.get(line.from),b=live.get(line.to);if(!a||!b)continue;ctx.beginPath();ctx.moveTo(x+(a.x+a.w/2)*z,y+(a.y+a.h/2)*z);ctx.lineTo(x+(b.x+b.w/2)*z,y+(b.y+b.h/2)*z);ctx.stroke();}
 for(const i of cards){const media=['image','video','audio','link'].includes(i.type),fill=media?(dark?'#526278':'#b8c8d8'):(i.color==='#ffffff'?(dark?'#434a55':'#fff'):i.color);rect(i,fill,dark?'#626b78':'#b6c0cc');const width=i.w*z,height=visibleHeight(i)*z;if(width>40&&height>18){const X=x+i.x*z,Y=y+i.y*z;ctx.save();ctx.beginPath();ctx.rect(X+3,Y+3,width-6,height-6);ctx.clip();ctx.font='10px Segoe UI';ctx.fillStyle=(dark&&i.color==='#ffffff')||media&&dark?'#f0f3f7':'#344050';ctx.textAlign='left';ctx.fillText(media?(kindName[i.type]||'Card'):cardText(i),X+6,Y+13,Math.max(1,width-12));ctx.restore();}}
}
export function initHistoryWorkspace(c){
 const {state,$,viewing,modal,head,escape:esc,toast,api,request,flush,openBoard}=c;
 let run=0;
 async function open(){
 if(viewing||!state.board)return;
 const id=state.board.id,seq=++run;
 if(!await flush()||state.board?.id!==id||seq!==run)return;
 modal(head('Version history')+'<div class="history-workspace"><p class="history-loading" role="status">Reading saved versions…</p></div>');
 try{
 const [current,revisions]=await Promise.all([api('/api/boards/'+id),api('/api/boards/'+id+'/history')]);
 if(seq!==run||!$('dialog').open||state.board?.id!==id)return;
 modal(head('Version history')+'<div class="history-workspace"><p class="history-subhead">Browse recent saves of <strong>'+esc(current.title)+'</strong>. The current board is always preserved before an in-place restore.</p><div class="history-layout"><nav id="history-list" aria-label="Saved versions"><button data-history-current class="history-version" aria-current="true"><span class="history-version-tag">Current</span><strong>Version '+current.revision+'</strong><span>'+esc(date(current.updated))+'</span></button><p class="history-divider">Previous saves · '+revisions.length+'</p>'+revisions.map(v=>'<button class="history-version" data-version="'+v.revision+'"><strong>Version '+v.revision+'</strong><span>'+esc(date(v.saved))+'</span><small>'+esc(v.title||'Board')+' · '+(v.itemCount??'—')+' cards</small></button>').join('')+(!revisions.length?'<p class="history-empty">Earlier versions appear after your next save.</p>':'')+'</nav><section id="history-preview" aria-live="polite" aria-label="Version preview"></section></div><div class="history-footer"><span>Up to 50 recent saves are kept locally.</span><button id="history-refresh">Refresh history</button></div></div>');
 const list=$('history-list'),preview=$('history-preview');let selected=current,loading=false,versionRun=0;
 function render(snapshot,isCurrent){
 selected=snapshot;
 const d=versionDifference(snapshot,current),diff=isCurrent?'This is the current saved board.':d.olderOnly+' cards only in this version · '+d.currentOnly+' only in current · '+d.changed+' changed';
 const subtitle=esc(date(isCurrent?current.updated:revisions.find(v=>v.revision===snapshot.revision)?.saved||snapshot.updated));
 preview.innerHTML='<div class="history-preview-heading"><div><p class="history-eyebrow">'+(isCurrent?'Current saved board':'Saved version '+snapshot.revision)+'</p><h3>'+esc(snapshot.title)+'</h3><p>'+subtitle+'</p></div><span class="history-revision">v'+snapshot.revision+'</span></div><canvas width="680" height="300" class="history-map" aria-label="A miniature preview of this version"></canvas><div class="history-metrics"><span><strong>'+snapshot.items.length+'</strong> Cards</span><span><strong>'+(snapshot.sections||[]).length+'</strong> Sections</span><span><strong>'+(snapshot.connections||[]).length+'</strong> Connections</span><span><strong>'+(snapshot.views||[]).length+'</strong> Views</span></div><p class="history-diff">'+diff+'</p><details class="history-card-list"><summary>Browse card titles in this version</summary><ul>'+snapshot.items.slice(0,50).map(i=>'<li><span>'+esc(kindName[i.type]||'Card')+'</span>'+esc(cardText(i))+'</li>').join('')+(snapshot.items.length>50?'<li>And '+(snapshot.items.length-50)+' more cards.</li>':'')+'</ul></details>'+
 (!isCurrent?'<div class="history-restore-actions"><button id="history-copy">Restore as a new board</button><button class="primary" id="history-replace">Restore this board</button></div><div id="history-confirm" hidden class="history-confirm"><strong>Restore version '+snapshot.revision+' to this board?</strong><p>Your current version '+current.revision+' will stay in this history. Existing nested-board cards will continue to reference their original boards.</p><div class="actions"><button id="history-cancel-confirm">Cancel</button><button id="confirm-history-restore" class="primary">Restore version</button></div></div><p id="history-error" class="dialog-error" role="alert"></p>':'<p class="history-muted">Choose a previous save to compare or restore.</p>');
 paint(preview.querySelector('canvas'),snapshot);
 if(!isCurrent){$('history-copy').onclick=()=>restore(snapshot,'copy');$('history-replace').onclick=()=>{$('history-confirm').hidden=false;$('confirm-history-restore').focus();};$('history-cancel-confirm').onclick=()=>{$('history-confirm').hidden=true;$('history-replace').focus();};$('confirm-history-restore').onclick=()=>restore(snapshot,'replace');}
 }
 function mark(button){for(const b of list.querySelectorAll('button')){b.classList.toggle('history-active',b===button);if(b===button)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');}}
 async function choose(button){
 if(loading)return;
 const rev=Number(button.dataset.version);mark(button);const generation=++versionRun;
 if(!rev){render(current,true);return;}
 preview.innerHTML='<p class="history-loading" role="status">Loading version '+rev+'…</p>';
 try{const snapshot=await api('/api/boards/'+id+'/history/'+rev);if(generation!==versionRun||seq!==run||!preview.isConnected)return;render(snapshot,false);}
 catch(e){if(generation===versionRun&&preview.isConnected)preview.innerHTML='<p role="alert">'+esc(e.message)+'</p>';}
 }
 async function restore(snapshot,mode){
 if(loading||selected!==snapshot||state.board?.id!==id)return;loading=true;
 const buttons=[...preview.querySelectorAll('button'),...list.querySelectorAll('button'),$('history-refresh')];buttons.forEach(b=>b.disabled=true);
 try{
 if(!await flush())throw Error('Save your current changes before restoring.');
 const saved=await request('/api/boards/'+id+'/history/'+snapshot.revision+'/restore','POST',{mode,expectedRevision:current.revision});
 state.boards=await api('/api/boards');$('dialog').close();await openBoard(saved.id);
 toast(mode==='copy'?'Saved version restored as a new board.':'Version '+snapshot.revision+' restored. The previous current version remains in history.');
 }catch(e){const error=$('history-error');if(error)error.textContent=e.message;else toast(e.message);}
 finally{loading=false;buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});}
 }
 for(const b of list.querySelectorAll('button'))b.onclick=()=>choose(b);
 list.onkeydown=e=>{if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;const all=[...list.querySelectorAll('button')],i=all.indexOf(document.activeElement);if(i<0)return;e.preventDefault();e.stopPropagation();const next=e.key==='Home'?0:e.key==='End'?all.length-1:Math.max(0,Math.min(all.length-1,i+(e.key==='ArrowDown'?1:-1)));all[next].focus();choose(all[next]);};
 $('history-refresh').onclick=()=>open();mark(list.querySelector('button'));render(current,true);
 }catch(e){const pane=document.querySelector('.history-workspace');if(seq===run&&pane)pane.innerHTML='<p role="alert">'+esc(e.message)+'</p>';else toast(e.message);}
 }
 return {open};
}

const fold=value=>String(value||'').toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');
function appendHighlight(parent,text,query){
 const terms=[...new Set(fold(query).split(/\s+/).filter(Boolean))].sort((a,b)=>b.length-a.length),value=String(text||'');
 if(!terms.length){parent.textContent=value;return;}
 const source=fold(value);if(source.length!==value.length){parent.textContent=value;return;}
 let pos=0;while(pos<value.length){let found=-1,token='';for(const t of terms){const index=source.indexOf(t,pos);if(index>=0&&(found<0||index<found)){found=index;token=t;}}
 if(found<0){parent.append(document.createTextNode(value.slice(pos)));break;}
 parent.append(document.createTextNode(value.slice(pos,found)));const mark=document.createElement('mark');mark.textContent=value.slice(found,found+token.length);parent.append(mark);pos=found+token.length;}
}
export function createLibraryPalette(c){
 const {state,$,viewing,modal,head,escape:esc,toast,api,flush,navigate,jump,sections,fit,revealItem}=c;
 const commands=[['New board','new-board'],['Add text note','add-note'],['Add media','add-media'],['Add link','add-link'],['Browse Burrow references','burrow-toggle'],['Add section','add-section'],['Fit all content','fit'],['Fit selection','@fit'],['Toggle properties','header-properties'],['Focus mode','focus-mode'],['Present board','present-board'],['Appearance','appearance'],['Workspace settings','settings'],['Run tutorial again','@tutorial'],['Share board','share'],['Back up board','backup'],['Export board','export-board'],['Board options','board-options'],['Project tools, templates and saved views','production-menu'],['Version history','@history']];
 function open(){
 if(viewing||!state.board)return;
 modal(head('Find or run a command')+'<div class="library-palette"><label class="sr-only" for="content-search">Search board content</label><div class="library-search-field"><span aria-hidden="true">⌕</span><input id="content-search" type="search" placeholder="Search boards, cards, notes or actions…" aria-label="Search board content" autofocus aria-controls="search-results"></div><div class="library-search-filters"><label>Scope<select id="search-scope" aria-label="Search scope"><option value="all">All boards</option><option value="current">This board</option></select></label><label>Type<select id="search-kind" aria-label="Result type"><option value="all">All results</option><option value="board">Boards</option><option value="card">Cards</option><option value="section">Sections</option><option value="command">Commands</option></select></label><span id="search-state" role="status"></span></div><div id="search-results" class="command-results" aria-label="Search results"></div><p class="palette-hint"><kbd>↑</kbd> <kbd>↓</kbd> to navigate · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p></div>');
 const input=$('content-search'),scope=$('search-scope'),kind=$('search-kind'),results=$('search-results'),status=$('search-state');let generation=0,timer,active=0,rows=[],loading=false,pendingEnter=false;
 const alive=()=>input.isConnected&&$('dialog').open;
 const key=r=>r.kind+':'+(r.boardId||'')+':'+(r.command||r.itemId||r.sectionId||'');
 function localCommands(q){if(!['all','command'].includes(kind.value))return [];const tokens=fold(q).split(/\s+/).filter(Boolean);return commands.filter(([name,id])=>(id.startsWith('@')||$(id))&&(!q||tokens.every(t=>fold(name).includes(t))||(name==='Appearance'&&['dark','light','theme','system'].some(term=>term.includes(q))))).slice(0,q?12:6).map(([title,id])=>({kind:'command',title,command:id,context:'Command',action:()=>{$('dialog').close();if(id==='@fit')fit(c.selected());else if(id==='@tutorial')c.startOnboarding();else if(id==='@history')c.showHistory();else $(id)?.click();}}));}
 const boardPath=id=>{const index=new Map(state.boards.map(b=>[b.id,b])),seen=new Set(),path=[];while(id&&index.has(id)&&!seen.has(id)){seen.add(id);const b=index.get(id);path.unshift(b.title);id=b.parentId;}return path;};
 function localBoards(q){
 if(!['all','board'].includes(kind.value))return [];
 const tokens=fold(q).split(/\s+/).filter(Boolean);
 return state.boards.filter(b=>(scope.value==='all'||b.id===state.board.id)&&(!q||tokens.every(t=>fold(b.title).includes(t)))).slice(0,q?12:5).map(b=>({kind:'board',title:b.title,boardId:b.id,context:boardPath(b.id).join(' / '),action:async()=>{$('dialog').close();await navigate(b.id);}}));
 }
 function remoteRow(r){
 const where=(r.boardPath?.length?r.boardPath:[r.boardTitle]).join(' / ')+(r.sectionTitle?' / '+r.sectionTitle:'');
 return {...r,kind:r.kind||(r.itemId?'card':r.sectionId?'section':'board'),context:where,action:async()=>{$('dialog').close();try{await navigate(r.boardId);if(state.board?.id!==r.boardId){toast('Could not open that board.');return;}if(r.sectionId){const s=sections().find(v=>v.id===r.sectionId);if(s)jump(s);else toast('That section has changed or been removed.');}else if(r.itemId){const i=state.board.items.find(v=>v.id===r.itemId);if(i)revealItem(i);else toast('That card has changed or been removed.');}}catch(e){toast(e.message);}}};
 }
 function updateMark(){
 for(const [i,b] of [...results.querySelectorAll('button.search-result')].entries()){b.classList.toggle('command-active',i===active);if(i===active){b.setAttribute('aria-current','true');b.scrollIntoView({block:'nearest'});}else b.removeAttribute('aria-current');}
 }
 function invoke(){const row=rows[active];if(row)row.action();else if(loading)pendingEnter=true;}
 function display(next,{reset=false}={}){
 if(!alive())return;
 const previous=rows[active]&&key(rows[active]),unique=new Set();rows=next.filter(r=>{const id=key(r);if(unique.has(id))return false;unique.add(id);return true;});
 active=reset?0:Math.max(0,rows.findIndex(r=>key(r)===previous));results.replaceChildren();
 if(!rows.length){const empty=document.createElement('p');empty.className='small search-empty';empty.textContent=loading?'Searching saved content…':'No matching boards, cards, sections or commands.';results.append(empty);}
 let lastGroup='';const labels={command:'Commands',board:'Boards',card:'Cards',section:'Sections'};
 for(const [i,row] of rows.entries()){
 if(row.kind!==lastGroup){const heading=document.createElement('div');heading.className='search-group-heading';heading.textContent=labels[row.kind]||'Results';results.append(heading);lastGroup=row.kind;}
 const b=document.createElement('button');b.type='button';b.className='search-result library-result';b.dataset.result=String(i);b.tabIndex=-1;
 const badge=document.createElement('span');badge.className='search-type';badge.textContent=row.kind==='card'?(kindName[row.cardType]||'Card'):labels[row.kind]?.replace(/s$/,'')||'Result';
 const title=document.createElement('strong');appendHighlight(title,row.title,input.value);
 const description=document.createElement('span');description.className='search-result-context';description.textContent=row.context||'';
 const text=document.createElement('div');text.className='search-result-main';text.append(title,description);
 if(row.kind==='card'&&row.snippet&&row.snippet!==row.title){const snippet=document.createElement('span');snippet.className='search-result-snippet';appendHighlight(snippet,row.snippet,input.value);text.append(snippet);}
 b.append(badge,text);b.onmouseenter=()=>{active=i;updateMark();};b.onclick=()=>row.action();results.append(b);}
 status.textContent=loading?'Searching…':input.value.trim()?(rows.length+(rows.length===1?' result':' results')):'Start typing';updateMark();
 if(pendingEnter&&rows.length){pendingEnter=false;invoke();}
 }
 function search(){
 clearTimeout(timer);const gen=++generation,q=input.value.trim(),local=[...localCommands(q.toLowerCase()),...localBoards(q)];pendingEnter=false;loading=!!q&&kind.value!=='command';
 display(local,{reset:true});if(!loading)return;
 timer=setTimeout(async()=>{
 try{
 const clean=await flush();if(!alive()||gen!==generation)return;
 const params=new URLSearchParams({q,kind:kind.value,limit:'80'});if(scope.value==='current')params.set('board',state.board.id);
 const res=await api('/api/search?'+params.toString());if(!alive()||gen!==generation)return;
 loading=false;
 const grouped=['board','section','card'].flatMap(k=>res.filter(r=>(r.kind||(r.itemId?'card':r.sectionId?'section':'board'))===k).map(remoteRow));
 // Matching library content follows exact command matches. Board rows use server context and ranking.
 display([...localCommands(q.toLowerCase()),...grouped]);
 if(!clean)status.textContent+=' · saved content only';
 }catch(e){if(gen===generation&&alive()){loading=false;display(local);status.textContent='Search unavailable';toast(e.message);}}
 },130);
 }
 input.oninput=search;scope.onchange=search;kind.onchange=search;
 const keys=e=>{if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();if(!rows.length)return;active=e.key==='Home'?0:e.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,active+(e.key==='ArrowDown'?1:-1)));updateMark();}else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();invoke();}};
 input.onkeydown=keys;results.onkeydown=keys;
 input.focus();search();
 }
 return {open};
}

