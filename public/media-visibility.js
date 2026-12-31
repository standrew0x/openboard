import { renderLinkMedia, clearLinkMedia } from './link-media.js';
import { applyVideoRange } from './playback-range.js';

// Geometry stays in the world for selection, minimap, snapping and export. A
// cheap screen-space test runs once per animation frame; only near cards own
// network-backed preview elements. A wider keep margin prevents edge churn.
const LOAD_MARGIN=240, KEEP_MARGIN=390, MIN_WIDTH=100, MIN_HEIGHT=72;
// Zoomed-out cards show small stills instead of full files, so a whole board stays visible cheaply.
const LIMIT_BYTES=48*1024*1024, LIMIT_COUNT=300, STILL_WIDTH=240, STILL_HEIGHT=150;
export function initMediaVisibility({state,$,viewing,mediaURL,decorate,loadPreview}){
 const cards=new Map(), thumbnails=new Map(), requested=new Set(), previewQueue=[], stillQueue=new Map(), failedStills=new Set();
 let stillsBusy=0,frame=0,boardId=null,bytes=0,inFlight=0,viewport=null;
 const thumbKey=item=>item.type+':'+item.asset+(item.type==='video'?':'+(item.playbackRange?.start||0):'');
 function clearCache(){thumbnails.clear();stillQueue.clear();failedStills.clear();bytes=0;for(const {node} of cards.values()){const el=node.querySelector('.media-summary');if(el){el.style.removeProperty('background-image');el.classList.remove('has-thumb');}}setTimeout(()=>{for(const entry of cards.values())entry.near=undefined;schedule();},400);}
 function reset(){
  if(frame)cancelAnimationFrame(frame);frame=0;
  for(const {node,isMedia} of cards.values())if(isMedia)release(node);
  cards.clear();clearCache();requested.clear();previewQueue.length=0;boardId=state.board?.id||null;
 }
 function begin(){if(boardId!==state.board?.id)reset();}
 function track(node,item){const entry=cards.get(item.id);if(entry?.node===node)entry.item=item;else cards.set(item.id,{node,item,isMedia:['image','video','link'].includes(item.type)});}
 function forget(id){const entry=cards.get(id);if(entry){if(entry.isMedia)release(entry.node);cards.delete(id);}}
 function release(node){if(node.dataset.type==='link'){clearLinkMedia(node);return;}for(const media of node.querySelectorAll('.media-body > img,.media-body > video')){if(media.tagName==='VIDEO'){media.pause();media.removeAttribute('src');media.load();}else media.removeAttribute('src');media.remove();}node.querySelector('.annotated-image')?.remove();node.querySelector('.media-error')?.remove();}
 function lookupThumb(item){if(item.annotation)return null;const key=thumbKey(item),cached=thumbnails.get(key);if(!cached)return null;thumbnails.delete(key);thumbnails.set(key,cached);return cached.url;}
 function makeThumb(node,item){
  // Memory only, never writes or changes the original. Capture a tiny still
  // from a decoded local image when available, never decode just for cache.
  if(item.type!=='image'||item.annotation||thumbnails.has(thumbKey(item)))return;
  const img=node.querySelector('.media-body > img');
  if(img?.complete&&img.naturalWidth)storeThumb(item,img,img.naturalWidth,img.naturalHeight);
 }
 function storeThumb(item,source,ow,oh){
  try{const scale=Math.min(1,STILL_WIDTH/ow,STILL_HEIGHT/oh);
    const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(ow*scale));c.height=Math.max(1,Math.ceil(oh*scale));c.getContext('2d').drawImage(source,0,0,c.width,c.height);
    const url=c.toDataURL('image/jpeg',.65),cost=(url.length+thumbKey(item).length)*2+c.width*c.height*4;
    while(thumbnails.size&&(thumbnails.size>=LIMIT_COUNT||bytes+cost>LIMIT_BYTES)){const oldest=thumbnails.keys().next().value;bytes-=thumbnails.get(oldest).cost;thumbnails.delete(oldest);for(const {node,item} of cards.values())if(thumbKey(item)===oldest){const el=node.querySelector('.media-summary');el?.style.removeProperty('background-image');el?.classList.remove('has-thumb');}}
    if(cost<=LIMIT_BYTES){thumbnails.set(thumbKey(item),{url,cost});bytes+=cost;}
  }catch{}
 }
 // Reads one small still from a stored file that is only visible zoomed out.
 function captureStill(item){return new Promise((resolve,reject)=>{
  const url=mediaURL(item),timer=setTimeout(()=>reject(Error('timeout')),15000),finish=fn=>value=>{clearTimeout(timer);fn(value);};resolve=finish(resolve);reject=finish(reject);
  if(item.type==='image'){const img=new Image();img.decoding='async';img.onload=()=>{storeThumb(item,img,img.naturalWidth,img.naturalHeight);resolve();};img.onerror=reject;img.src=url;return;}
  const video=document.createElement('video'),end=()=>{video.removeAttribute('src');video.load();};video.muted=true;video.preload='auto';
  video.onloadeddata=()=>{const at=Math.min((item.playbackRange?.start||0)/1000+.1,Math.max(0,(video.duration||0)-.05));video.onseeked=()=>{storeThumb(item,video,video.videoWidth,video.videoHeight);end();resolve();};video.currentTime=at;};
  video.onerror=()=>{end();reject();};video.src=url;
 });}
 function paintThumbs(key){for(const {node,item,isMedia} of cards.values())if(isMedia&&item.type!=='link'&&thumbKey(item)===key&&node.dataset.mediaState==='summary')paintSummary(node,item);}
 function pumpStills(){
  while(stillsBusy<3&&stillQueue.size){const [key,item]=stillQueue.entries().next().value;stillQueue.delete(key);if(thumbnails.has(key))continue;
   stillsBusy++;captureStill(item).catch(()=>failedStills.add(key)).finally(()=>{stillsBusy--;paintThumbs(key);pumpStills();});}
 }
 function mediaError(node){if(node.querySelector('.media-error'))return;const error=document.createElement('div');error.className='media-error';error.textContent=viewing?'This media is unavailable. Its owner may need to relink the original file.':'This file is unavailable or unsupported. Select the card to check its location or relink it.';node.querySelector('.media-body').append(error);}
 function updateLocal(node,item){
  let media=node.querySelector('.media-body > '+(item.type==='video'?'video':'img'));
  if(!media){
   media=document.createElement(item.type==='video'?'video':'img');media.draggable=false;
   if(item.type==='video'){media.controls=true;media.playsInline=true;media.preload='metadata';}
   else{media.alt=item.caption||'Image';media.decoding='async';}
   node.querySelector('.media-body').prepend(media);media.addEventListener('error',()=>{if(media.isConnected)mediaError(node);});
  }
  media.style.objectFit=item.mediaFit==='cover'?'cover':'contain';
  if(item.type==='video'){applyVideoRange(media,item.playbackRange);let badge=node.querySelector('.duration-badge');if(!badge){badge=document.createElement('span');badge.className='duration-badge';badge.hidden=true;node.querySelector('.item-grip').append(badge);}
   const update=()=>{const d=media.duration;badge.textContent=Number.isFinite(d)?Math.floor(d/60)+':'+String(Math.floor(d%60)).padStart(2,'0'):'';badge.hidden=!badge.textContent;};
   if(!media.dataset.durationBound){media.addEventListener('loadedmetadata',update);media.dataset.durationBound='true';}if(media.readyState>=1)update();
  }
  const url=mediaURL(item);
  if(media.getAttribute('src')!==url){node.querySelector('.media-error')?.remove();media.src=url;}
  if(item.type==='image')decorate(node,item);
 }
 function summary(node,item,near){
  const wasLoaded=node.dataset.mediaState==='loaded';
  if(wasLoaded){if(near)makeThumb(node,item);release(node);}
  node.dataset.mediaState='summary';
  if(item.type==='link'){if(near)renderLinkMedia(node,item,true);return;} // picture, text and source stay visible
  if(!near){node.querySelector('.media-summary')?.remove();return;}
  let el=node.querySelector('.media-summary');
  if(!el){el=document.createElement('div');el.className='media-summary';const label=document.createElement('span');label.textContent=item.type==='video'?'Video':'Image';el.append(label);node.querySelector('.media-body').prepend(el);}
  paintSummary(node,item);
  const key=thumbKey(item);if(!thumbnails.has(key)&&!failedStills.has(key)){stillQueue.set(key,item);pumpStills();}
 }
 function paintSummary(node,item){
  const el=node.querySelector('.media-summary');if(!el)return;
  el.toggleAttribute('data-video',item.type==='video');el.style.backgroundSize=item.mediaFit==='cover'?'cover':'contain';
  const thumb=lookupThumb(item);if(thumb){el.style.backgroundImage='url("'+thumb+'")';el.classList.add('has-thumb');}else{el.style.removeProperty('background-image');el.classList.remove('has-thumb');}
 }
 function active(node){const v=node.querySelector('video');return !!(v&&!v.paused&&!v.ended)||!!node.querySelector('.link-preview[data-embed-active=user] iframe');}
 function pump(){
  while(inFlight<3&&previewQueue.length){const queued=previewQueue.shift();const current=cards.get(queued.item.id);if(boardId!==queued.boardId||current?.item!==queued.item||current.node.dataset.mediaState!=='loaded'||current.item.preview){requested.delete(queued.key);continue;}
   inFlight++;Promise.resolve(loadPreview(queued.item)).catch(()=>{}).finally(()=>{inFlight--;pump();});}
 }
 function enqueue(item){if(viewing||item.preview)return;const key=boardId+':'+item.id+':'+item.url;if(requested.has(key))return;requested.add(key);previewQueue.push({item,key,boardId});}
 function sync(updateLoaded=false){
  if(frame)cancelAnimationFrame(frame);frame=0;if(!state.board)return;begin();
  const {x,y,z}=state.camera;viewport??={width:$('canvas').clientWidth,height:$('canvas').clientHeight};const {width,height}=viewport;
  for(const [id,entry] of cards){const {node,item,isMedia}=entry;
   if(!node.isConnected){forget(id);continue;}
   const loaded=node.dataset.mediaState==='loaded',margin=loaded?KEEP_MARGIN:LOAD_MARGIN;
   const left=item.x*z+x,top=item.y*z+y,w=item.w*z,h=item.h*z;
   const near=left<width+margin&&left+w>-margin&&top<height+margin&&top+h>-margin;
   const readable=w>=MIN_WIDTH&&h>=MIN_HEIGHT;
   const selected=state.selected.has(id),activeSelection=state.editing===id||selected&&state.selected.size===1,pinned=loaded&&(selected||active(node));
   // Keep article geometry; expensive descendants far from the viewport
   // do not paint or lay out. Selected/editing/playing cards are exempt.
   const culled=!near&&!activeSelection&&!pinned;
   if(entry.culled!==culled){entry.culled=culled;node.toggleAttribute('data-culled',culled);}
   if(!isMedia)continue;
   const wanted=!node.hidden&&(pinned||(near&&(readable||item.type==='image'&&item.annotation))||(state.selected.size===1&&state.selected.has(id)));
   if(wanted){if(!loaded||updateLoaded){node.dataset.mediaState='loaded';node.querySelector('.media-summary')?.remove();if(item.type==='link'){renderLinkMedia(node,item);enqueue(item);}else updateLocal(node,item);}}
   else if(loaded||!node.dataset.mediaState||updateLoaded||entry.near!==near)summary(node,item,near);
   entry.near=near;
  }
  pump();
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(()=>sync());}
 window.addEventListener('blur',()=>{setTimeout(()=>{const frame=document.activeElement;if(frame?.matches('.link-preview iframe'))frame.parentElement.dataset.embedActive='user';},0);});window.addEventListener('resize',()=>{viewport=null;schedule();});new ResizeObserver(()=>{viewport=null;schedule();}).observe($('canvas'));
 $('canvas').addEventListener('pause',schedule,true);$('canvas').addEventListener('ended',schedule,true);
 return {begin,track,forget,sync,schedule,clearCache,reset};
}

