import {drawAnnotation} from './board-view.js';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const fullCrop=()=>({x:0,y:0,w:1,h:1});
const neutral=()=>({brightness:0,contrast:0,saturation:0});
const keys=['brightness','contrast','saturation'];
const defaults=()=>({rotation:0,crop:fullCrop(),strokes:[]});
const isFull=c=>c.x===0&&c.y===0&&c.w===1&&c.h===1;
export function imageEditMetadata(annotation) {
 const a=structuredClone(annotation||defaults());a.adjustments={...neutral(),...a.adjustments};
 if(keys.every(k=>a.adjustments[k]===0))delete a.adjustments;
 if(!a.rotation&&isFull(a.crop)&&!a.strokes.length&&!a.adjustments)return undefined;
 return a;
}
export function cropPreset(ratio,iw,ih) {
 if(!Number.isFinite(ratio)||ratio<=0||iw<=0||ih<=0)return fullCrop();
 const aspect=iw/ih, w=clamp(ratio/aspect,.05,1),h=clamp(aspect/ratio,.05,1);
 return{x:(1-w)/2,y:(1-h)/2,w,h};
}
export function openImageEditor(c,item,onSave) {
 const {$,head,modal,toast,mediaURL}=c,dialog=$('dialog');
 const annotation={...defaults(),...structuredClone(item.annotation||{})};
 annotation.adjustments={...neutral(),...annotation.adjustments};
 const adjustmentMarkup=keys.map(k=>'<label class="image-adjust-row" for="adjust-'+k+'"><span>'+k[0].toUpperCase()+k.slice(1)+'</span><output id="adjust-'+k+'-value">0</output><input id="adjust-'+k+'" type="range" min="-100" max="100" step="1" value="0"></label>').join('');
 modal(head('Edit image')+'<p class="image-edit-intro">Adjust, crop or mark up this image. Edits are saved with this card; your original file is never modified.</p><div class="image-edit-layout"><div class="image-edit-main"><div class="image-edit-preview-bar"><span id="image-stage-label">Original orientation</span><button id="annotation-preview" type="button" aria-pressed="false">Preview result</button></div><div class="image-edit-stage"><canvas id="annotation-canvas" aria-label="Draw or crop image"></canvas><div id="image-editor-unavailable" hidden>The original image is unavailable. Relink it before editing.</div></div><p id="rotation-status" class="small" role="status"></p></div><div class="image-edit-controls"><div class="image-edit-section"><div class="image-edit-section-head"><strong>Adjustments</strong><button id="adjust-reset" class="image-edit-text" type="button">Reset</button></div>'+adjustmentMarkup+'</div><div class="image-edit-section"><div class="image-edit-section-head"><strong>Crop &amp; markup</strong><button id="annotation-rotate" class="image-edit-text" type="button">Rotate 90°</button></div><label for="annotation-mode">Tool</label><select id="annotation-mode"><option value="draw">Draw</option><option value="crop">Crop rectangle</option></select><div id="crop-controls"><label for="annotation-ratio">Crop preset</label><select id="annotation-ratio"><option value="free">Freeform</option><option value="1">Square · 1:1</option><option value="1.3333333333333333">Standard · 4:3</option><option value="1.7777777777777777">Wide · 16:9</option><option value="0.5625">Portrait · 9:16</option></select><button id="crop-reset" type="button">Use entire image</button></div><div id="markup-controls" class="image-markup-controls"><label for="ink-color">Pen color<input type="color" id="ink-color" value="#d73939"></label><label for="ink-width">Pen width<select id="ink-width"><option value="3">Thin</option><option value="7" selected>Medium</option><option value="15">Thick</option></select></label><button id="annotation-undo" type="button">Undo stroke</button></div></div></div></div><div class="actions image-edit-actions"><button id="annotation-reset" type="button">Reset all edits</button><span></span><button data-close>Cancel</button><button id="save-annotation" class="primary" disabled>Save image edits</button></div>');
 dialog.classList.add('image-editor-open');dialog.addEventListener('close',()=>dialog.classList.remove('image-editor-open'),{once:true});
 const canvas=$('annotation-canvas'),stage=canvas.parentElement,img=new Image();let drawing=null,preview=false,raf=0,loaded=false;
 const sizePreview=()=>{if(!canvas.width||!canvas.height)return;const scale=Math.min(4,(stage.clientWidth-10)/canvas.width,(stage.clientHeight-10)/canvas.height);if(scale<=0)return;canvas.style.width=(canvas.width*scale)+'px';canvas.style.height=(canvas.height*scale)+'px';};
 const resize=new ResizeObserver(sizePreview);resize.observe(stage);dialog.addEventListener('close',()=>resize.disconnect(),{once:true});
 const point=e=>{const r=canvas.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};};
 const setCrop=(x,y,w,h)=>{w=clamp(w,.05,1);h=clamp(h,.05,1);annotation.crop={x:clamp(x,0,1-w),y:clamp(y,0,1-h),w,h};};
 function modeUI(){
   const crop=$('annotation-mode').value==='crop';$('crop-controls').hidden=!crop;$('markup-controls').hidden=crop;
   canvas.dataset.mode=preview?'preview':crop?'crop':'draw';
 }
 function syncAdjust(){
   for(const k of keys){const value=Math.round(annotation.adjustments[k]||0);$('adjust-'+k).value=value;$('adjust-'+k+'-value').textContent=value>0?'+'+value:String(value);}
 }
 function paint(){
   raf=0;if(!canvas.isConnected||!loaded)return;
   const mode=$('annotation-mode').value;
   drawAnnotation(canvas,img,preview?annotation:{...annotation,crop:fullCrop(),rotation:0},1600);sizePreview();
   if(!preview&&(!isFull(annotation.crop)||mode==='crop')){
     const ctx=canvas.getContext('2d'),{x,y,w,h}=annotation.crop,cw=canvas.width,ch=canvas.height,rect={x:x*cw,y:y*ch,w:w*cw,h:h*ch};
     ctx.save();ctx.fillStyle='rgba(10,15,22,.53)';ctx.beginPath();ctx.rect(0,0,cw,ch);ctx.rect(rect.x,rect.y,rect.w,rect.h);ctx.fill('evenodd');
     ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(2,cw/500);ctx.strokeRect(rect.x,rect.y,rect.w,rect.h);
     if(mode==='crop'){
       ctx.strokeStyle='#fff8';ctx.lineWidth=Math.max(1,cw/800);ctx.beginPath();
       for(const n of [1,2]){ctx.moveTo(rect.x+rect.w*n/3,rect.y);ctx.lineTo(rect.x+rect.w*n/3,rect.y+rect.h);ctx.moveTo(rect.x,rect.y+rect.h*n/3);ctx.lineTo(rect.x+rect.w,rect.y+rect.h*n/3);}ctx.stroke();
       const handle=Math.max(8,Math.min(cw,ch)/35);ctx.fillStyle='#fff';for(const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]])ctx.fillRect(clamp(rect.x+dx*rect.w-handle/2,0,cw-handle),clamp(rect.y+dy*rect.h-handle/2,0,ch-handle),handle,handle);
     }
     ctx.restore();
   }
   const crop=annotation.crop,swap=annotation.rotation===90||annotation.rotation===270,w=Math.round(img.naturalWidth*crop.w),h=Math.round(img.naturalHeight*crop.h);
   $('rotation-status').textContent=(swap?h:w)+' × '+(swap?w:h)+' px · '+annotation.rotation+'° · '+annotation.strokes.length+' strokes';
   $('image-stage-label').textContent=preview?'Result preview':'Original orientation';
 }
 const schedule=()=>{if(!raf)raf=requestAnimationFrame(paint);};
 function setPreview(value){preview=value;$('annotation-preview').setAttribute('aria-pressed',String(value));$('annotation-preview').textContent=value?'Return to editing':'Preview result';modeUI();schedule();}
 function cropDrag(p){
  const {start,original,kind,handle}=drawing;
  if(kind==='move'){setCrop(original.x+p.x-start.x,original.y+p.y-start.y,original.w,original.h);return;}
  if(kind==='handle'){
   const ax=handle[0]===0?original.x+original.w:original.x,ay=handle[1]===0?original.y+original.h:original.y;
   const nx=handle[0]===0?clamp(p.x,0,ax-.05):clamp(p.x,ax+.05,1);
   const ny=handle[1]===0?clamp(p.y,0,ay-.05):clamp(p.y,ay+.05,1);
   setCrop(Math.min(ax,nx),Math.min(ay,ny),Math.abs(ax-nx),Math.abs(ay-ny));return;
  }
  const x1=Math.min(start.x,p.x),y1=Math.min(start.y,p.y),w=Math.max(.05,Math.abs(p.x-start.x)),h=Math.max(.05,Math.abs(p.y-start.y));setCrop(x1,y1,w,h);
 }
 img.onload=()=>{if(!canvas.isConnected)return;loaded=true;$('save-annotation').disabled=false;syncAdjust();modeUI();paint();};
 img.onerror=()=>{if(!canvas.isConnected)return;canvas.hidden=true;$('image-editor-unavailable').hidden=false;toast('The original image is unavailable. Relink it first.');};
 img.src=mediaURL(item);syncAdjust();modeUI();
 canvas.onpointerdown=e=>{
   if(!loaded||preview||e.button!==0)return;e.preventDefault();const p=point(e),mode=$('annotation-mode').value;
   if(mode==='draw'){
     if(annotation.strokes.length>=300){toast('This image already has 300 strokes. Undo or reset a stroke first.');return;}
     const stroke={color:$('ink-color').value,width:Number($('ink-width').value),points:[[p.x*1000,p.y*1000]]};annotation.strokes.push(stroke);drawing={kind:'draw',stroke};
   }else{
     const original={...annotation.crop};let handle=null;const r=canvas.getBoundingClientRect();
     for(const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]])if(Math.abs((p.x-original.x-dx*original.w)*r.width)<12&&Math.abs((p.y-original.y-dy*original.h)*r.height)<12){handle=[dx,dy];break;}
     const inside=p.x>original.x&&p.x<original.x+original.w&&p.y>original.y&&p.y<original.y+original.h;
     drawing={kind:!isFull(original)&&handle?'handle':!isFull(original)&&inside?'move':'crop',start:p,original,handle};
     $('annotation-ratio').value='free';
   }
   canvas.setPointerCapture(e.pointerId);schedule();
 };
 canvas.onpointermove=e=>{if(!drawing)return;const p=point(e);if(drawing.kind==='draw'){if(drawing.stroke.points.length<2000)drawing.stroke.points.push([p.x*1000,p.y*1000]);}else cropDrag(p);schedule();};
 canvas.onpointerup=canvas.onpointercancel=()=>{drawing=null;schedule();};
 for(const k of keys)$('adjust-'+k).oninput=e=>{annotation.adjustments[k]=Number(e.target.value);syncAdjust();schedule();};
 $('adjust-reset').onclick=()=>{annotation.adjustments=neutral();syncAdjust();schedule();};
 $('annotation-mode').onchange=()=>{if(preview)setPreview(false);modeUI();schedule();};
 $('annotation-ratio').onchange=e=>{if(e.target.value==='free')return;annotation.crop=cropPreset(Number(e.target.value),img.naturalWidth,img.naturalHeight);schedule();};
 $('crop-reset').onclick=()=>{annotation.crop=fullCrop();$('annotation-ratio').value='free';schedule();};
 $('annotation-preview').onclick=()=>setPreview(!preview);
 $('annotation-undo').onclick=()=>{annotation.strokes.pop();schedule();};
 $('annotation-rotate').onclick=()=>{annotation.rotation=(annotation.rotation+90)%360;if(!preview)setPreview(true);else schedule();};
 $('annotation-reset').onclick=()=>{Object.assign(annotation,defaults(),{adjustments:neutral()});$('annotation-ratio').value='free';syncAdjust();setPreview(false);};
 $('save-annotation').onclick=()=>{if(!loaded)return;const result=imageEditMetadata(annotation);onSave(result);dialog.close();};
}