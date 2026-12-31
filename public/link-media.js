import { embedSpec, cleanPreview } from './embeds.js';
import { applyVideoRange, applyVimeoRange } from './playback-range.js';

export function clearLinkMedia(node){
  const container=node.querySelector('.link-preview');if(!container)return;
  container._disposeEmbed?.();container._disposeEmbed=null;
  for(const media of container.querySelectorAll('video')){media.pause();media.removeAttribute('src');media.load();}
  container.replaceChildren();container.hidden=true;delete container.dataset.key;delete container.dataset.url;delete container.dataset.embedActive;
}
// `still` is the zoomed-out form: the picture only, without players or website frames.
export function renderLinkMedia(node,item,still=false) {
  const preview=cleanPreview(item.preview)||{},spec=embedSpec(preview.canonical||item.url)||embedSpec(item.url);
  const container=node.querySelector('.link-preview');
  if(!container)return;
  const direct=preview.kind&&preview.media?{kind:preview.kind,media:preview.media}:spec;
  const key=JSON.stringify([still,item.url,Boolean(item.preview),preview.image,direct?.kind,direct?.media,spec?.frame]);
  if(container.dataset.key===key)return;
  if(container.dataset.url===item.url&&container.querySelector('iframe,video'))return;
  clearLinkMedia(node);container.dataset.key=key;container.dataset.url=item.url;
  container.hidden=!spec&&!preview.image&&!direct?.media;
  const image=preview.image||spec?.image;
  const unavailable=()=>{
    const message=document.createElement('p');message.className='preview-unavailable';message.textContent='Preview unavailable. You can still open the original.';container.append(message);
  };
  if(still){
    const source=direct?.kind==='image'?direct.media:image;
    if(source){const img=document.createElement('img');img.src=source;img.alt=item.title||'Link preview';img.loading='lazy';img.referrerPolicy='no-referrer';img.draggable=false;img.onerror=()=>img.remove();container.append(img);}
    else if(direct?.kind==='video'){const video=document.createElement('video');video.preload='metadata';video.muted=true;video.src=direct.media;container.append(video);}
    else container.hidden=true;
  }else if(direct?.kind==='image'){
    const img=document.createElement('img');img.src=direct.media;img.alt=item.title||'Linked image';img.loading='lazy';img.referrerPolicy='no-referrer';img.draggable=false;img.onerror=()=>{img.remove();unavailable();};container.append(img);
  }else if(direct?.kind==='video'){
    const video=document.createElement('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.src=direct.media;if(image)video.poster=image;
    video.onerror=unavailable;container.append(video);
    applyVideoRange(video,item.playbackRange);
  }else if(spec?.frame){
    const button=document.createElement('button');button.className='load-embed';button.type='button';
    if(image){const img=document.createElement('img');img.src=image;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.draggable=false;img.onerror=()=>img.remove();button.append(img);}
    const label=document.createElement('span');label.textContent=['YouTube','Vimeo'].includes(spec.provider)?'Play on board':`Show ${spec.provider} post`;button.append(label);container.append(button);
    const openPlayer=(fromUser=true)=>{
      container.replaceChildren();container.dataset.embedActive=fromUser?'user':'auto';
      const frame=document.createElement('iframe');
      let frameURL=spec.frame;
      if(spec.provider==='Vimeo'&&item.playbackRange)frameURL+='#t='+item.playbackRange.start/1000+'s';
      if(spec.provider==='YouTube'&&item.playbackRange){const url=new URL(frameURL);url.searchParams.set('start',Math.floor(item.playbackRange.start/1000));url.searchParams.set('end',Math.ceil(item.playbackRange.end/1000));frameURL=url.href;}
      frame.src=frameURL;frame.title=`${spec.provider}: ${item.title||'embedded post'}`;
      frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='autoplay; fullscreen; encrypted-media; picture-in-picture';frame.allowFullscreen=true;
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation');
      const close=document.createElement('button');close.className='close-embed';close.textContent='Close player';close.type='button';
      const dispose=spec.provider==='Vimeo'?applyVimeoRange(frame,item.playbackRange):()=>{};
      container._disposeEmbed=dispose;close.onclick=()=>{clearLinkMedia(node);container.dataset.collapsed='true';renderLinkMedia(node,item);};container.append(frame,close);
    };
    button.onclick=()=>openPlayer(true);
    // A public social post's own embed can supply the visual preview when its
    // website does not expose a separate thumbnail. No arbitrary embed HTML runs here.
    if(item.preview&&!image&&!['YouTube','Vimeo'].includes(spec.provider)&&!container.dataset.collapsed)openPlayer(false);
  }else if(image){
    const img=document.createElement('img');img.src=image;img.alt=item.title||'Link preview';img.loading='lazy';img.referrerPolicy='no-referrer';img.draggable=false;img.onerror=()=>{img.remove();unavailable();};container.append(img);
  }
}
