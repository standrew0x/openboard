import {escape as esc,layoutColumns,isHidden,visibleHeight,connectionSVG,drawAnnotation} from './board-view.js';
import {embedSpec} from './embeds.js';
import {scopedExportBoard} from './export-scope.js';
import {applyTypography} from './typography.js';
window.exportReady=(async()=>{
 const id=location.pathname.split('/').pop(),response=await fetch('/api/boards/'+encodeURIComponent(id));if(!response.ok)throw Error('The board could not be loaded.');let options={};try{if(location.hash)options=JSON.parse(decodeURIComponent(location.hash.slice(1)));}catch{throw Error('The export scope could not be read.');}const {board,scope}=scopedExportBoard(await response.json(),options);
 const items=board.items.filter(i=>!isHidden(board,i)),world=document.getElementById('export-world'),warnings=[];
 const sections=(board.sections||[]).map(s=>({...s,h:s.collapsed?50:s.h})),bounds=[...items,...sections];
 const targeted=scope.kind!=='board'||scope.contactSheet;const x=targeted&&bounds.length?Math.min(...bounds.map(i=>i.x)):Math.min(0,...bounds.map(i=>i.x)),y=targeted&&bounds.length?Math.min(...bounds.map(i=>i.y)):Math.min(0,...bounds.map(i=>i.y)),right=Math.max(x+140,...bounds.map(i=>i.x+i.w)),bottom=Math.max(y+100,...bounds.map(i=>i.y+visibleHeight(i)));
 const bw=right-x+80,bh=bottom-y+130,scale=Math.min(1,6000/bw,6000/bh,Math.sqrt(24e6/(bw*bh))),width=Math.max(320,Math.ceil(bw*scale)),height=Math.max(240,Math.ceil(bh*scale));
 world.style.transform=`translate(${(40-x)*scale}px,${(90-y)*scale}px) scale(${scale})`;document.body.style.width=width+'px';document.body.style.height=height+'px';document.getElementById('export-title').textContent=board.title;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('connections');svg.innerHTML=connectionSVG(board);world.append(svg);
 for(const s of sections){const el=document.createElement('div');el.className='export-section';el.dataset.tone=s.tone;Object.assign(el.style,{left:s.x+'px',top:s.y+'px',width:s.w+'px',height:s.h+'px'});el.textContent=s.title+(s.collapsed?' (collapsed)':'');world.append(el);}
 const pending=[];
 function image(url,host,annotation,label){const img=new Image();img.referrerPolicy='no-referrer';host.append(img);pending.push(new Promise(resolve=>{let settled=false;const done=()=>{if(settled)return;settled=true;resolve();};const error=()=>{if(settled)return;img.hidden=true;const p=document.createElement('div');p.className='export-placeholder';p.textContent=label+' unavailable';host.append(p);warnings.push(label+' unavailable');done();};img.onload=()=>{if(settled)return;if(annotation){const canvas=document.createElement('canvas');drawAnnotation(canvas,img,annotation);img.replaceWith(canvas);}done();};img.onerror=error;img.src=url;setTimeout(error,9000);}));}
 for(const [n,i] of items.entries()){
  const node=document.createElement('article');node.className='board-item'+(i.type==='column'?' column-card':'');Object.assign(node.style,{left:i.x+'px',top:i.y+'px',width:i.w+'px',height:visibleHeight(i)+'px',background:i.color,zIndex:i.type==='column'?'-2':String(n)});
  node.innerHTML=`<div class="item-grip"><span>${esc(i.type.toUpperCase())}</span></div>`;
  if(i.type==='text'){const body=document.createElement('div');body.className='item-body';body.style.fontSize=(i.fontSize||20)+'px';applyTypography(body,i);body.innerHTML=i.html;node.append(body);}
  else if(i.type==='column'||i.type==='board')node.insertAdjacentHTML('beforeend',`<div class="feature-body"><strong>${esc(i.title)}</strong>${i.type==='board'?'<p>Nested board</p>':''}</div>`);
  else if(i.type==='tasks')node.insertAdjacentHTML('beforeend',`<div class="feature-body"><strong>${esc(i.title)}</strong>${(i.tasks||[]).map(t=>`<div class="export-task" style="margin-left:${t.depth*18}px">${t.done?'☑':'☐'} ${esc(t.text)}${t.due?`<small> · ${esc(t.due)}</small>`:''}</div>`).join('')}</div>`);
  else if(i.type==='audio')node.insertAdjacentHTML('beforeend',`<div class="feature-body"><strong>♪ ${esc(i.caption||'Audio')}</strong></div>`);
  else if(i.type==='link'){const body=document.createElement('div');body.className='export-link';const spec=embedSpec(i.url),preview=i.preview||{};const url=preview.image||spec?.image||(preview.kind==='image'?preview.media:spec?.kind==='image'?spec.media:null);if(url)image(url,body,null,'Web preview');body.insertAdjacentHTML('beforeend',`<strong>${esc(i.title)}</strong><div>${esc(i.url)}</div><p>${esc(i.caption)}</p>`);node.append(body);}
  else{const body=document.createElement('div');body.className='export-media';if(i.mediaFit==='cover')body.classList.add('media-fill');node.append(body);if(i.type==='image')image('/media/'+i.asset,body,i.annotation,'Image');else{
    const video=document.createElement('video');video.muted=true;video.preload='auto';video.src='/media/'+i.asset;
    pending.push(new Promise(resolve=>{let settled=false;const done=ok=>{if(settled)return;settled=true;if(ok){const canvas=document.createElement('canvas');canvas.width=Math.min(1600,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);body.prepend(canvas);}else{warnings.push('Video still unavailable');body.insertAdjacentHTML('afterbegin','<div class="export-placeholder">Video</div>');}video.removeAttribute('src');video.load();resolve();};video.onloadeddata=()=>{if(video.duration>.2)video.currentTime=Math.min(video.duration-.05,(i.playbackRange?.start||0)/1000+.1);else done(true);};video.onseeked=()=>done(true);video.onerror=()=>done(false);setTimeout(()=>done(false),9000);}));
   }const caption=document.createElement('div');caption.className='export-caption';caption.textContent=i.caption||i.type;body.append(caption);}
  if(i.labels?.length)node.insertAdjacentHTML('beforeend',`<div class="card-labels">${i.labels.map(l=>`<span style="--label-color:${l.color}">${esc(l.name)}</span>`).join('')}</div>`);world.append(node);
 }
 await Promise.all(pending);await document.fonts.ready;return {width,height,title:board.title,warnings:[...new Set(warnings)]};
})();
