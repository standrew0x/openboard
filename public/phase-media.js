import { embedSpec } from './embeds.js';
import { renderLinkMedia } from './link-media.js';
import { applyVideoRange } from './playback-range.js';
import { isHidden, visibleHeight, drawAnnotation } from './board-view.js';
import {captureVideoFrame,frameTimeLabel,frameFileName} from './frame-capture.js';

const GAP=24;
const overlaps=(a,b)=>a.x<b.x+b.w+GAP&&a.x+a.w+GAP>b.x&&a.y<b.y+b.h+GAP&&a.y+a.h+GAP>b.y;
const mediaType=item=>['image','video'].includes(item.type)||item.type==='link'&&(item.preview?.image||item.preview?.media||embedSpec(item.preview?.canonical||item.url)||embedSpec(item.url));
export function layoutMedia(sizes,point,obstacles=[],layout='grid'){
  if(!sizes.length)return [];
  const columns=layout==='stack'?1:Math.min(3,Math.ceil(Math.sqrt(sizes.length)));
  const width=Math.max(...sizes.map(s=>s.w)), rects=[];
  let y=0;
  for(let i=0;i<sizes.length;i+=columns){
    const row=sizes.slice(i,i+columns);
    row.forEach((size,j)=>rects.push({x:j*(width+GAP),y,w:size.w,h:size.h}));
    y+=Math.max(...row.map(s=>s.h))+GAP;
  }
  const span=Math.max(...rects.map(r=>r.x+r.w)),height=Math.max(...rects.map(r=>r.y+r.h));
  const origin={x:Math.round(point.x-(sizes.length===1?span/2:width/2)),y:Math.round(point.y-(sizes[0].h/2))};
  const hitsAt=p=>obstacles.filter(o=>rects.some(r=>overlaps({...r,x:r.x+p.x,y:r.y+p.y},o)));
  const startHits=hitsAt(origin);let best=origin;
  // Try all four directions from the drop point and choose the nearest free
  // area instead of pushing every batch downward off the current canvas.
  if(startHits.length){
    const candidates=['down','right','left','up'].map(direction=>{
      const p={...origin};
      for(let tries=0;tries<=obstacles.length;tries++){
        const hits=hitsAt(p);if(!hits.length)break;
        if(direction==='down')p.y=Math.max(p.y+GAP,...hits.map(o=>Math.ceil(o.y+o.h+GAP)));
        if(direction==='up')p.y=Math.min(p.y-GAP,...hits.map(o=>Math.floor(o.y-height-GAP)));
        if(direction==='right')p.x=Math.max(p.x+GAP,...hits.map(o=>Math.ceil(o.x+o.w+GAP)));
        if(direction==='left')p.x=Math.min(p.x-GAP,...hits.map(o=>Math.floor(o.x-span-GAP)));
      }
      return p;
    });
    best=candidates.sort((a,b)=>Math.hypot(a.x-origin.x,a.y-origin.y)-Math.hypot(b.x-origin.x,b.y-origin.y))[0];
  }
  return rects.map(r=>({...r,x:r.x+best.x,y:r.y+best.y}));
}
const formatTime=seconds=>Number.isFinite(seconds)?Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'):'';
function make(tag,cls,content){const node=document.createElement(tag);if(cls)node.className=cls;if(content!==undefined)node.textContent=content;return node;}

export function initMediaWorkflow(c){
  const {$,state,viewing,toast,escape,head,modal,render,change,remember,save,endEditing,dimensions,mediaURL,uid,api}=c;
  const queue=$('media-import-queue'), layout=$('media-layout'), drop=$('media-drop-ghosts'), dialog=$('dialog');
  let job=null,review=null,repairBoard=null,repairInputId=null,repairState=null;
  layout.value=localStorage.getItem('openboard-media-layout')==='stack'?'stack':'grid';
  layout.onchange=()=>localStorage.setItem('openboard-media-layout',layout.value);
  const obstacles=()=>state.board.items.map(i=>({x:i.x,y:i.y,w:i.w,h:visibleHeight(i)}));
  const sectionName=point=>state.board?.sections?.find(s=>!s.collapsed&&point.x>=s.x&&point.x<=s.x+s.w&&point.y>=s.y&&point.y<=s.y+s.h)?.title;
  function previewDrop(point,count){
    if(viewing||!state.board)return;
    count=Math.min(12,Math.max(1,count||1));const sizes=Array.from({length:count},()=>({w:count===1?420:320,h:count===1?275:218}));
    const camera=state.camera,rects=layoutMedia(sizes,point,obstacles(),layout.value);
    const ghosts=rects.map(r=>{const el=make('div','media-drop-ghost');el.style.cssText='left:'+(camera.x+r.x*camera.z)+'px;top:'+(camera.y+r.y*camera.z)+'px;width:'+(r.w*camera.z)+'px;height:'+(r.h*camera.z)+'px';return el;});
    drop.replaceChildren(...ghosts);drop.hidden=false;
    $('drop-mode').textContent=($('media-storage').value==='linked'?'Link originals · no copies':'Store managed copies')+(count>1?' · '+layout.value+' layout':'')+(sectionName(point)?' · '+sectionName(point):'')+' · approximate placement';
  }
  function clearDrop(){drop.hidden=true;drop.replaceChildren();}
  function showQueue(){
    if(!job)return;queue.hidden=false;
    const success=job.entries.filter(e=>e.status==='done').length,failed=job.entries.filter(e=>e.status==='failed').length,waiting=job.entries.filter(e=>e.status==='pending'||e.status==='working').length,total=job.entries.length;
    $('media-import-title').textContent=job.running?(job.cancel?'Stopping after the current file…':(job.mode==='linked'?'Linking originals':'Copying media')):failed?'Import completed with issues':waiting?'Import paused':'Import complete';
    $('media-import-summary').textContent=success+' of '+total+' added'+(failed?' · '+failed+' failed':'')+(waiting?' · '+waiting+' remaining':'')+' · '+(job.mode==='linked'?'No media copies':'Managed copies');
    $('media-import-progress').max=total;$('media-import-progress').value=total-waiting;
    $('media-import-cancel').hidden=!job.running;$('media-import-cancel').disabled=!!job.cancel;$('media-import-dismiss').hidden=job.running;
    const rows=[];
    for(const entry of job.entries){
      const row=make('div','media-queue-row');const text=make('div','media-queue-text');text.append(make('strong','',entry.name),make('small','',entry.error||({done:'Added to board',failed:'Could not add',working:'Working…',pending:'Waiting'}[entry.status])));row.append(text);
      if(!job.running&&['failed','pending'].includes(entry.status)){
        const button=make('button','',entry.status==='failed'?'Retry':'Resume');button.type='button';button.onclick=()=>run(job,[entry]);
        row.append(button);
        if(entry.status==='failed'){
          const replace=make('label','media-retry-file','Choose file');const input=make('input');input.type='file';input.accept='image/*,video/*,audio/*';input.onchange=()=>{if(input.files[0]){entry.file=input.files[0];entry.name=entry.file.name;run(job,[entry]);}};replace.append(input);row.append(replace);
        }
      }
      rows.push(row);
    }
    $('media-import-list').replaceChildren(...rows);
  }
  async function run(batch,entries){
    if(c.busy()||batch.board!==state.board?.id){toast('Return to the original board before retrying this import.');return;}
    c.setBusy(true);batch.running=true;batch.cancel=false;endEditing();const staged=[];
    try{
      for(const entry of entries){
        if(batch.cancel)break;
        entry.status='working';entry.error='';showQueue();
        try{
          const file=entry.file;let asset;
          if(batch.mode==='linked') [asset]=await window.openboardDesktop.linkFiles([file]);
          else{const form=new FormData();form.append('file',file);asset=await api('/api/media',{method:'POST',body:form});}
          const type=asset.mime.startsWith('video')?'video':asset.mime.startsWith('audio')?'audio':'image',size=await dimensions(file,type);
          const w=Math.round(entries.length===1?Math.min(560,Math.max(240,size.w)):Math.min(440,Math.max(240,Math.min(size.w,320))));
          const h=type==='audio'?size.h:Math.round(Math.max(170,Math.min(900,w*size.h/size.w+60)));
          staged.push({entry,type,asset,w,h});
          entry.status='done';entry.file=null;
        }catch(error){entry.status='failed';entry.error=error.message||'The file could not be added.';}
        showQueue();
      }
      if(staged.length){
        if(state.board?.id!==batch.board)throw Error('The board changed. Retry from its original location.');
        const rects=layoutMedia(staged,batch.point,obstacles(),batch.layout);
        remember();state.selected.clear();
        for(const [i,{entry,type,asset}]of staged.entries()){
          const item={id:uid(),type,asset:asset.id,...rects[i],color:'#ffffff',fontSize:20,caption:entry.name,html:''};
          state.board.items.push(item);state.selected.add(item.id);
        }
        render();change();await save();
        const count=staged.length;
        if(!batch.cancel&&!batch.entries.some(e=>e.status==='failed'||e.status==='pending'))toast(batch.mode==='linked'?count+' files linked. No media copies were made.':count+' '+(count===1?'file':'files')+' added. Originals preserved.');
        else toast(count+' added. Remaining files can be resumed or retried in the import panel.');
      }else if(batch.entries.some(e=>e.status==='failed'))toast('Some files could not be added. See the import panel for details.',7000);
    }catch(error){toast(error.message,7000);}finally{c.setBusy(false);batch.running=false;$('media-input').value='';showQueue();}
  }
  async function importFiles(files,point,mode){
    if(viewing||c.busy()||!state.board)return;const list=[...files];if(!list.length)return;
    if(mode==='linked'&&!window.openboardDesktop){
      modal(head('Keep the original files')+'<p>Use the Openboard desktop window to link files in their current location. Launch Openboard from its shortcut, then drop the files there.</p><p>No files have been copied. You can explicitly choose Copy into Openboard in the Local files menu if you want managed copies instead.</p><div class="actions"><button data-close>OK</button></div>');return;
    }
    if(job?.entries.some(entry=>['pending','failed'].includes(entry.status))&&job.board===state.board.id){
      toast('The previous import has unresolved files. Retry or dismiss it before starting another batch.');return;
    }
    job={board:state.board.id,point,mode,layout:layout.value,cancel:false,running:false,entries:list.map(file=>({file,name:file.name,status:'pending',error:''}))};await run(job,job.entries);
  }
  $('media-import-cancel').onclick=()=>{if(job?.running){job.cancel=true;showQueue();}};
  $('media-import-dismiss').onclick=()=>{if(!job?.running){job=null;queue.hidden=true;}};

  function stopReviewPlayer(){
    if(!review)return;
    const stage=$('media-review-stage'),player=stage?.querySelector('video');
    if(player){player.pause();player.removeAttribute('src');player.load();}
    stage?.replaceChildren();
  }
  function closeReview(){if(!review)return;stopReviewPlayer();review=null;dialog.classList.remove('media-review-open');}
  function reviewMedia(item=null){
    if(!state.board||dialog.open)return;
    const cards=state.board.items.filter(i=>(mediaType(i)||i.id===item?.id&&i.type==='link')&&!isHidden(state.board,i)).sort((a,b)=>a.y-b.y||a.x-b.x);
    if(!cards.length){toast('There is no visible media to review on this board.');return;}
    endEditing();review={cards,index:Math.max(0,cards.findIndex(i=>i.id===item?.id))};
    for(const video of $('world').querySelectorAll('video'))video.pause();
    modal(head('Media review')+'<div id="media-review-stage"></div><div class="media-review-footer"><div class="media-review-info"><strong id="media-review-title"></strong><span id="media-review-meta"></span><div id="media-review-source"></div><div id="media-review-frame" hidden><button id="save-video-frame">Save frame to board</button><span id="media-review-frame-status" role="status">Creates a separate PNG. Original video stays unchanged.</span></div></div><div class="media-review-nav"><button id="media-review-prev" aria-label="Previous media">‹ <span>Previous</span></button><span id="media-review-count" aria-live="polite"></span><button id="media-review-next" aria-label="Next media"><span>Next</span> ›</button></div></div>');
    dialog.classList.add('media-review-open');
    $('media-review-prev').onclick=()=>navigate(-1);$('media-review-next').onclick=()=>navigate(1);showReview();
  }
  function navigate(delta){if(!review)return;const next=review.index+delta;if(next<0||next>=review.cards.length)return;stopReviewPlayer();review.index=next;showReview();}
  function frameControls(item,video){
    const row=$('media-review-frame'),button=$('save-video-frame'),status=$('media-review-frame-status');
    if(viewing)return;row.hidden=false;
    const ready=()=>video.readyState>=2&&!video.seeking&&!video.error;
    let working=false;
    const sync=()=>{if(video.isConnected&&row.isConnected)button.disabled=working||!ready();};
    for(const name of ['loadeddata','canplay','seeking','seeked','emptied','error'])video.addEventListener(name,sync);
    button.onclick=async()=>{
      if(working||!ready())return;
      if(c.busy()){status.textContent='Let the current media import finish, then try again.';return;}
      const boardId=state.board.id,sourceName=(item.caption||'Video').slice(0,160);
      working=true;c.setBusy(true);sync();status.textContent='Saving an independent PNG…';
      try{
        const still=await captureVideoFrame(video),form=new FormData();
        const name=frameFileName(sourceName,still.timeMs);form.append('file',still.blob,name);
        const asset=await api('/api/media',{method:'POST',body:form});
        if(state.board?.id!==boardId)throw Error('Return to the source board before adding a frame.');
        const w=Math.min(560,Math.max(240,still.width)),h=Math.max(170,Math.min(900,w*still.height/still.width+60));
        const [rect]=layoutMedia([{w,h}],{x:item.x+item.w+GAP+w/2,y:item.y+h/2},obstacles(),'grid');
        remember();const frame={id:uid(),type:'image',asset:asset.id,...rect,color:'#ffffff',fontSize:20,caption:'Still from '+sourceName+' · '+frameTimeLabel(still.timeMs),html:'',frameCapture:{timeMs:still.timeMs,sourceName}};
        state.board.items.push(frame);state.selected=new Set([frame.id]);render();change();const saved=await save();
        if(button.isConnected&&video.isConnected)status.textContent=saved?'Frame added to your board as a stored PNG.':'Frame added. Keep Openboard open until your board saves.';
        toast('Video still added as a separate PNG. Original unchanged.');
      }catch(error){if(button.isConnected&&video.isConnected)status.textContent=error.message;else toast(error.message,6500);}
      finally{working=false;c.setBusy(false);sync();}
    };
    sync();
  }
  function showReview(){
    const item=review.cards[review.index],stage=$('media-review-stage'),source=$('media-review-source'),meta=$('media-review-meta');
    stage.replaceChildren();source.replaceChildren();const frameControlsRow=$( 'media-review-frame' );frameControlsRow.hidden=true;$( 'save-video-frame' ).onclick=null;$( 'media-review-frame-status' ).textContent='Creates a separate PNG. Original video stays unchanged.';
    $('media-review-count').textContent=(review.index+1)+' / '+review.cards.length;
    $('media-review-prev').disabled=review.index===0;$('media-review-next').disabled=review.index===review.cards.length-1;
    $('media-review-title').textContent=item.title||item.caption||'Untitled media';
    meta.textContent=item.type==='image'?'Image':item.type==='video'?'Video':'Online reference';
    const fallback=message=>{stage.replaceChildren(make('div','media-review-empty',message));};
    if(item.type==='link'){
      const wrap=make('div','media-review-link'),preview=make('div','link-preview');wrap.append(preview);stage.append(wrap);renderLinkMedia(wrap,item);
      if(preview.hidden)fallback('The source does not provide an embedded preview.');
      let url;try{url=new URL(item.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)url=null;}catch{}
      if(url){const a=make('a','media-source-link','Open source website ↗');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';source.append(a);}
      const provider=embedSpec(item.preview?.canonical||item.url)?.provider;if(provider)meta.textContent=provider+' · Source-controlled playback';
    }else{
      const media=make(item.type==='image'?'img':'video');
      if(item.type==='video'){media.controls=true;media.playsInline=true;media.preload='metadata';applyVideoRange(media,item.playbackRange);media.addEventListener('loadedmetadata',()=>{if(media.isConnected)meta.textContent=['Video',formatTime(media.duration),item.playbackRange?'Range '+formatTime(item.playbackRange.start/1000)+' – '+formatTime(item.playbackRange.end/1000):''].filter(Boolean).join(' · ');});}
      else{media.alt=item.caption||'Board image';media.addEventListener('load',()=>{
        if(!media.isConnected)return;
        let width=media.naturalWidth,height=media.naturalHeight;
        if(item.annotation){const canvas=make('canvas','media-review-annotation');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',media.alt+' — edited image');drawAnnotation(canvas,media,item.annotation);width=canvas.width;height=canvas.height;media.replaceWith(canvas);}
        meta.textContent='Image · '+width+' × '+height+(item.frameCapture?' · Video still '+frameTimeLabel(item.frameCapture.timeMs):'');
      });}
      media.onerror=()=>{if(media.isConnected)fallback('This media is unavailable. '+(viewing?'Ask the board owner to check the original.':'Check the original file or relink it.'));};
      media.src=mediaURL(item);stage.append(media);if(item.type==='video')frameControls(item,media);
      if(!viewing)api('/api/media/'+item.asset+'/info').then(info=>{
        if(!review||review.cards[review.index]!==item)return;
        if(info.storage==='linked'&&info.available&&window.openboardDesktop?.revealOriginal){const reveal=make('button','media-source-link','Show original in Explorer ↗');reveal.onclick=()=>c.revealOriginal(item);source.append(reveal);}
        else source.append(make('span','muted',info.storage==='linked'?'Linked original':'Stored in Openboard'));
      }).catch(()=>{});
    }
  }
  dialog.addEventListener('close',()=>{if(review)closeReview();repairBoard=null;repairInputId=null;});
  dialog.addEventListener('keydown',e=>{if(!review||e.target.closest('video,iframe,input'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();navigate(e.key==='ArrowLeft'?-1:1);}});
  $('review-gallery').onclick=()=>reviewMedia();$('review-media').onclick=()=>reviewMedia(c.selected());$('review-link').onclick=()=>reviewMedia(c.selected());
  $('canvas').addEventListener('dblclick',e=>{
    const card=e.target.closest('.board-item');if(!card||!e.target.closest('.media-body img,.media-body .annotated-image,.media-body video,.media-body .media-deferred,.link-preview>img'))return;
    const item=state.board?.items.find(i=>i.id===card.dataset.id);if(!item||!mediaType(item))return;
    e.preventDefault();e.stopImmediatePropagation();reviewMedia(item);
  },true);
  // Read fresh owner-only status, not cached status from the last selection.
  async function repair(){
    if(viewing||!state.board||dialog.open)return;const board=state.board;repairBoard=board.id;repairState={loading:true,rows:[]};const session=repairState;renderRepair(true);
    const linked=board.items.filter(i=>i.asset),groups=new Map();
    for(const item of linked){if(!groups.has(item.asset))groups.set(item.asset,[]);groups.get(item.asset).push(item);}
    const entries=[...groups.entries()];
    for(let i=0;i<entries.length;i+=8){
      if(repairBoard!==board.id||repairState!==session||!dialog.open)return;
      await Promise.all(entries.slice(i,i+8).map(async([asset,items])=>{
        try{const info=await api('/api/media/'+asset+'/info');if(!info.available)session.rows.push({asset,items,info,error:'',fixed:false});}catch(error){session.rows.push({asset,items,info:{name:items[0].caption,problem:error.message},error:'',fixed:false});}
      }));
    }
    if(repairBoard!==board.id||repairState!==session||!dialog.open)return;
    repairState.loading=false;renderRepair();
  }
  function renderRepair(open=false){
    const markup=head('Repair missing media')+'<p>Check this board for missing or changed original files. Choose replacements from their current locations; no originals are copied.</p><div id="media-repair-status" role="status"></div><div id="media-repair-list"></div><div class="actions"><button data-close>Done</button></div>';
    if(open)modal(markup);
    const list=$('media-repair-list'),status=$('media-repair-status');if(!list)return;
    status.textContent=repairState.loading?'Checking files…':repairState.rows.length?repairState.rows.filter(r=>!r.fixed).length+' file(s) to repair':'All media files are available.';
    list.replaceChildren(...repairState.rows.map(row=>{
      const block=make('div','media-repair-row'),text=make('div','media-queue-text');text.append(make('strong','',row.info.name||row.items[0].caption||'Media'),make('small','',row.fixed?'Relinked · '+row.items.length+' card(s)':row.error||row.info.problem||'Unavailable'));
      if(row.info.sourcePath)text.append(make('small','media-repair-path',row.info.sourcePath));block.append(text);
      if(!row.fixed){const button=make('button','','Choose original');button.disabled=!window.openboardDesktop||!!row.working;button.onclick=()=>{repairInputId=row.asset;$('media-repair-input').click();};block.append(button);}
      return block;
    }));
  }
  $('media-repair-input').onchange=async e=>{
    const file=e.target.files[0],assetId=repairInputId,boardId=repairBoard;repairInputId=null;e.target.value='';
    if(!file||!repairState||boardId!==state.board?.id||!dialog.open)return;const row=repairState.rows.find(r=>r.asset===assetId);if(!row)return;
    row.working=true;renderRepair();
    try{
      const [asset]=await window.openboardDesktop.linkFiles([file]);if(!asset.mime.startsWith(row.items[0].type+'/'))throw Error('Choose the same kind of media as the original.');
      if(repairBoard!==boardId||!dialog.open||state.board.id!==boardId)return;
      const current=state.board.items.filter(i=>i.asset===assetId);if(!current.length)return;
      remember();for(const item of current)c.relinkAsset(item,asset);row.fixed=true;row.error='';render();change();await save();toast('Original file relinked. No copy was made.');
    }catch(error){row.error=error.message;}finally{row.working=false;if(repairBoard===boardId&&dialog.open)renderRepair();}
  };
  $('repair-media').onclick=repair;
  return {importFiles,previewDrop,clearDrop,reviewMedia,repair};
}