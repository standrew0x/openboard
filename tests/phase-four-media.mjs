import { skipOnboarding } from './skip-onboarding.mjs';
import { _electron, chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { extendItem } from '../board-model.mjs';
import { cropPreset, imageEditMetadata } from '../public/image-editor.js';
import { frameSize, frameTimeLabel } from '../public/frame-capture.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),run=path.join(root,'.cache','test-phase-four-media-'+Date.now());
const data=path.join(run,'data'),originals=path.join(run,'originals'),base='http://127.0.0.1:51331',packaged=process.env.OPENBOARD_TEST_PACKAGED==='1',distribution=path.join(root,'release/win-unpacked'),payload=packaged?path.join(distribution,'resources/app'):root,runtime=packaged?path.join(distribution,'resources/runtime/node.exe'):process.execPath;
await fs.mkdir(originals,{recursive:true});
const pic=path.join(originals,'color-source.png'),movie=path.join(originals,'motion-source.mp4');
const originalVideo=await fs.readFile(path.join(root,'tests','fixtures','playback-test.mp4'));await fs.writeFile(movie,originalVideo);
const report={packaged,checks:[],errors:[]};const check=message=>{report.checks.push(message);console.log('PASS',message);};
const env={...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials'),OPENBOARD_DATA:data,OPENBOARD_PORT:'51331',OPENBOARD_VIEW_PORT:'51332',OPENBOARD_DESKTOP_PROFILE:path.join(run,'profile')};
const hash=value=>createHash('sha256').update(value).digest('hex');
let server,key,desktop,page,browser,log='';
async function api(url,method='GET',body){const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(response.ok,await response.clone().text());return response.json();}
async function saved(){await page.getByText('Saved on this computer',{exact:true}).waitFor({timeout:20000});}
async function saveMedia(files){await page.locator('#media-input').setInputFiles(files);await page.locator('#media-import-dismiss').waitFor({state:'visible',timeout:20000});await saved();await page.locator('#media-import-dismiss').click();}
async function pixels(locator){return locator.evaluate(c=>({width:c.width,height:c.height,pixel:[...c.getContext('2d').getImageData(Math.floor(c.width*.2),Math.floor(c.height*.35),1,1).data]}));}
async function grayscale(shape){const {pixel}=shape;assert.ok(Math.max(...pixel.slice(0,3))-Math.min(...pixel.slice(0,3))<=1,'Expected grayscale pixel: '+pixel);assert.equal(pixel[3],255);}
const setSlider=(p,k,value)=>p.locator('#adjust-'+k).evaluate((input,n)=>{input.value=n;input.dispatchEvent(new Event('input',{bubbles:true}));},value);
async function close(p=page){await p.getByRole('button',{name:'Close',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});}
try{
 assert.deepEqual(cropPreset(1,320,160),{x:.25,y:0,w:.5,h:1});assert.equal(imageEditMetadata({rotation:0,crop:{x:0,y:0,w:1,h:1},strokes:[],adjustments:{brightness:0,contrast:0,saturation:0}}),undefined);
 const normal=extendItem({type:'image',annotation:{adjustments:{brightness:200,contrast:-250,saturation:'40',unknown:20}},frameCapture:{timeMs:1250,sourceName:'Sample'}},{},(x,lo,hi,fallback)=>Number.isFinite(Number(x))?Math.max(lo,Math.min(hi,Number(x))):fallback);
 assert.deepEqual(normal.annotation.adjustments,{brightness:100,contrast:-100,saturation:0});assert.deepEqual(normal.frameCapture,{timeMs:1250,sourceName:'Sample'});
 assert.deepEqual(frameSize(7680,4320),{width:4096,height:2304});assert.equal(frameTimeLabel(1250),'00:01.250');check('Validated crop geometry, reversible neutral metadata, bounded finite adjustments and maximum frame dimensions.');
 server=spawn(runtime,['server.mjs'],{cwd:payload,env,windowsHide:true,stdio:['ignore','pipe','pipe']});server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/bootstrap');if(r.ok){key=(await r.json()).key;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
 assert.ok(key,log);desktop=await _electron.launch({...(packaged?{executablePath:path.join(distribution,'Openboard.exe'),args:[]}:{args:[path.join(root,'desktop','main.cjs')]}),env,timeout:30000});
 page=await desktop.firstWindow();page.on('pageerror',e=>report.errors.push(e.message));await skipOnboarding(page);await saved();
 const source=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=160;const g=c.getContext('2d');g.fillStyle='rgb(64,128,192)';g.fillRect(0,0,320,160);g.fillStyle='rgb(180,70,40)';g.fillRect(160,0,160,160);return c.toDataURL('image/png').split(',')[1];}),'base64');
 await fs.writeFile(pic,source);
 const boardId=(await api('/api/boards'))[0].id,board=()=>api('/api/boards/'+boardId);
 await saveMedia(pic);let b=await board();const imageId=b.items[0].id;const card=id=>page.locator('.board-item[data-id="'+id+'"]');
 assert.equal((await fs.readdir(path.join(data,'media'))).length,0);
 await page.locator('#annotate-image').click();const surface=page.locator('#annotation-canvas');await page.locator('#save-annotation').waitFor();await page.waitForFunction(()=>!document.querySelector('#save-annotation').disabled);
 await setSlider(page,'brightness',50);await page.locator('#annotation-preview').click();
 await page.waitForFunction(()=>{const c=document.querySelector('#annotation-canvas');return c.getContext('2d').getImageData(30,30,1,1).data[0]===96;});
 assert.deepEqual((await pixels(surface)).pixel,[96,192,255,255]);assert.equal((await board()).items[0].annotation,undefined);check('Brightness adjustment previews exact changed pixels without persisting any edits before Save.');
 await setSlider(page,'contrast',20);await setSlider(page,'saturation',-100);await page.locator('#annotation-mode').selectOption('crop');await page.locator('#annotation-ratio').selectOption('1');await page.locator('#annotation-preview').click();
 await page.waitForFunction(()=>document.querySelector('#annotation-canvas').width===160&&document.querySelector('#annotation-canvas').height===160);
 const editedPixels=await pixels(surface);await grayscale(editedPixels);await page.locator('#annotation-rotate').click();
 await page.waitForFunction(()=>document.querySelector('#rotation-status').textContent.includes('90°'));
 await page.screenshot({path:path.join(run,'adjustments-preview.png')});
 await page.locator('#save-annotation').click();await saved();b=await board();const savedEdit=b.items[0].annotation;
 assert.deepEqual(savedEdit.adjustments,{brightness:50,contrast:20,saturation:-100});assert.deepEqual(savedEdit.crop,{x:.25,y:0,w:.5,h:1});assert.equal(savedEdit.rotation,90);assert.deepEqual(await fs.readFile(pic),source);assert.equal((await fs.readdir(path.join(data,'media'))).length,0);
 await page.waitForFunction(()=>{const c=document.querySelector('.annotated-image');return c?.width===160&&c.height===160;});await grayscale(await pixels(card(imageId).locator('.annotated-image')));check('Adjustments, centered crop and rotation save as card metadata; rendered board pixels are adjusted, originals untouched, and zero additional media files are stored.');
 await page.locator('#annotate-image').click();await page.waitForFunction(()=>!document.querySelector('#save-annotation').disabled);await page.locator('#adjust-reset').click();
 assert.equal(await page.locator('#adjust-brightness').inputValue(),'0');await page.locator('#annotation-reset').click();await page.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual((await board()).items[0].annotation,savedEdit);check('Reset controls work locally; Cancel discards changes and retains the saved edits.');
 await saveMedia(movie);b=await board();const videoItem=b.items.find(i=>i.type==='video');assert.ok(videoItem);
 assert.equal((await fs.readdir(path.join(data,'media'))).length,0);await page.locator('#review-media').click();const video=page.locator('#media-review-stage video');
 await video.waitFor();await video.evaluate(async v=>{v.pause();await new Promise(resolve=>{v.addEventListener('seeked',resolve,{once:true});v.currentTime=1.1;});});
 await page.waitForFunction(()=>!document.querySelector('#save-video-frame').disabled);
 const expected=await video.evaluate(v=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const g=c.getContext('2d',{alpha:false});g.drawImage(v,0,0);return{width:c.width,height:c.height,timeMs:Math.round(v.currentTime*1000),pixel:[...g.getImageData(30,30,1,1).data]};});
 await page.locator('#save-video-frame').click();await page.getByText('Frame added to your board as a stored PNG.',{exact:true}).waitFor({timeout:20000});await saved();
 await page.screenshot({path:path.join(run,'frame-capture.png')});b=await board();const frame=b.items.find(i=>i.frameCapture);assert.ok(frame);assert.equal(frame.frameCapture.timeMs,expected.timeMs);assert.match(frame.frameCapture.sourceName,/motion-source/);assert.equal((await api('/api/media/'+frame.asset+'/info')).storage,'copy');
 const storedFile=await fs.readFile(path.join(data,'media',frame.asset));assert.deepEqual([...storedFile.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(storedFile.readUInt32BE(16),expected.width);assert.equal(storedFile.readUInt32BE(20),expected.height);
 const sample=await page.evaluate(async asset=>{const img=new Image();img.src='/media/'+asset;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const g=c.getContext('2d',{alpha:false});g.drawImage(img,0,0);return [...g.getImageData(30,30,1,1).data];},frame.asset);
 assert.deepEqual(sample,expected.pixel);assert.deepEqual(await fs.readFile(movie),originalVideo);assert.deepEqual(await fs.readFile(pic),source);assert.equal((await fs.readdir(path.join(data,'media'))).length,1);await close();check('Video still extraction captures the exact paused frame into one explicitly stored full-resolution PNG; source video and image bytes remain unchanged.');
 await page.reload();await saved();assert.deepEqual(await api('/api/boards/'+boardId).then(b=>b.items.find(i=>i.id===imageId).annotation),savedEdit);
 await page.locator('#review-gallery').click();let found=false;for(let i=0;i<3;i++){if(await page.locator('.media-review-annotation').waitFor({timeout:1500}).then(()=>true,()=>false)){found=true;break;}if(await page.locator('#media-review-next').isDisabled())break;await page.locator('#media-review-next').click();}assert.ok(found);const focused=await pixels(page.locator('.media-review-annotation'));await grayscale(focused);assert.equal(focused.width,160);await close();check('Reopening retains edits and focused media review renders the same adjusted/cropped pixels.');
 const zipResponse=await fetch(base+'/api/boards/'+boardId+'/backup');assert.equal(zipResponse.status,200);
 const zip=Buffer.from(await zipResponse.arrayBuffer()),form=new FormData();form.append('file',new Blob([zip],{type:'application/zip'}),'media-edits.zip');
 const restoredResponse=await fetch(base+'/api/restore',{method:'POST',headers:{'X-Openboard-Key':key},body:form});assert.equal(restoredResponse.status,201);
 const restored=await restoredResponse.json();assert.deepEqual(restored.items.find(i=>i.id===imageId).annotation,savedEdit);const restoredFrame=restored.items.find(i=>i.frameCapture);assert.deepEqual(restoredFrame.frameCapture,frame.frameCapture);assert.equal(hash(Buffer.from(await(await fetch(base+'/media/'+restoredFrame.asset)).arrayBuffer())),hash(storedFile));check('Portable backup and independent restore preserve edit metadata and exact captured PNG bytes.');
 const share=await api('/api/shares','POST',{boardId,password:'Phase4-media-test',remote:false});browser=await chromium.launch({channel:'msedge',headless:true});const viewer=await browser.newPage({viewport:{width:1280,height:900}});
 await viewer.goto(share.url);await viewer.locator('#viewer-password').fill('Phase4-media-test');await viewer.getByRole('button',{name:'Open board',exact:true}).click();
 await viewer.locator('.board-item').first().waitFor();await viewer.locator('#review-gallery').click();found=false;
 for(let i=0;i<3;i++){
   if((await viewer.locator('#media-review-title').textContent()).includes('color-source')){found=true;break;}
   if(await viewer.locator('#media-review-next').isDisabled())break;await viewer.locator('#media-review-next').click();
 }
 assert.ok(found);await viewer.locator('.media-review-annotation').waitFor({timeout:15000});await grayscale(await pixels(viewer.locator('.media-review-annotation')));await close(viewer);
 await viewer.locator('#review-gallery').click();found=false;
 for(let i=0;i<3;i++){if(await viewer.locator('#media-review-stage video').count()){found=true;break;}await viewer.locator('#media-review-next').click();}
 assert.ok(found);const v=viewer.locator('#media-review-stage video');await v.evaluate(async el=>{el.muted=true;await el.play();});await viewer.waitForFunction(()=>document.querySelector('#media-review-stage video').currentTime>.2);assert.equal(await viewer.locator('#save-video-frame').isVisible(),false);assert.equal(await viewer.locator('#annotate-image').isVisible(),false);
 await api('/api/shares/'+share.id,'DELETE');await viewer.close();check('Password-protected viewers see the adjusted image and original playback, but have no edit or frame-extraction controls.');
 // Reset all image metadata through the owner UI and confirm it removes the edited canvas.
 await page.reload();await saved();await page.locator('#fit').click();
 await card(imageId).locator('.item-grip').click();if(!await page.locator('#annotate-image').isVisible())await page.locator('#header-properties').click();
 await page.locator('#annotate-image').click();await page.waitForFunction(()=>!document.querySelector('#save-annotation').disabled);await page.locator('#annotation-reset').click();await page.locator('#save-annotation').click();await saved();
 assert.equal((await board()).items.find(i=>i.id===imageId).annotation,undefined);assert.deepEqual(await fs.readFile(pic),source);check('Saving Reset all edits removes the image adjustment metadata and restores the source image.');
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.status='failed';report.error=e.stack;console.error(e);await page?.screenshot({path:path.join(run,'failure.png')}).catch(()=>{});process.exitCode=1;}
finally{await browser?.close().catch(()=>{});await desktop?.close().catch(()=>{});if(server&&server.exitCode===null){const ended=once(server,'exit');await api('/api/shutdown','POST').catch(()=>{});await Promise.race([ended,new Promise(r=>setTimeout(r,2000))]);if(server.exitCode===null)server.kill();}await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));console.log('Report:',run);}