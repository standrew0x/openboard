import {openTools} from './skip-onboarding.mjs';
import { skipOnboarding } from './skip-onboarding.mjs';
import { _electron, chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { layoutMedia } from '../public/phase-media.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const run=path.join(root,'.cache','test-phase-media-'+Date.now()),data=path.join(run,'data'),base='http://127.0.0.1:51231';
const originals=path.join(run,'originals');await fs.mkdir(originals,{recursive:true});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
const pic=path.join(originals,'first.png'),pic2=path.join(originals,'third.png'),bad=path.join(originals,'bad.png'),movie=path.join(originals,'motion.mp4');
const mp4=await fs.readFile(path.join(root,'tests','fixtures','playback-test.mp4'));await fs.writeFile(pic,png);await fs.writeFile(pic2,png);await fs.writeFile(bad,'invalid');await fs.writeFile(movie,mp4);
const report={checks:[],errors:[]};const check=label=>{report.checks.push(label);console.log('PASS',label);};
const env={...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials'),OPENBOARD_DATA:data,OPENBOARD_PORT:'51231',OPENBOARD_VIEW_PORT:'51232',OPENBOARD_DESKTOP_PROFILE:path.join(run,'profile')};
let server,key,desktop,page,browser,log='';
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
async function api(url,method='GET',body){const r=await fetch(base+url,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();}
async function saved(){await page.getByText('Saved on this computer',{exact:true}).waitFor({timeout:20000});}
async function waitImport(){await page.locator('#media-import-dismiss').waitFor({state:'visible',timeout:25000});await saved();}
async function playing(p){const v=p.locator('#media-review-stage video');await v.waitFor();await v.evaluate(async e=>{e.muted=true;await e.play();});await p.waitForFunction(()=>document.querySelector('#media-review-stage video')?.currentTime>.25);await v.evaluate(e=>e.pause());}
try{
 const sizes=[{w:300,h:210},{w:280,h:380},{w:320,h:200},{w:240,h:170}],obstacles=[{x:0,y:0,w:300,h:330}],grid=layoutMedia(sizes,{x:200,y:120},obstacles,'grid'),stack=layoutMedia(sizes,{x:200,y:120},obstacles,'stack');
 for(const cards of [grid,stack])cards.forEach((r,i)=>{assert.ok(!overlap(r,obstacles[0]));for(const r2 of cards.slice(i+1))assert.ok(!overlap(r,r2));});
 assert.ok(grid[0].x!==grid[1].x);assert.equal(stack[0].x,stack[1].x);check('Deterministic grid and stack placement avoids existing cards and internal overlaps.');
 server=spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/bootstrap');if(r.ok){key=(await r.json()).key;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
 assert.ok(key,log);desktop=await _electron.launch({args:[path.join(root,'desktop','main.cjs')],env,timeout:30000});
 page=await desktop.firstWindow();page.on('pageerror',e=>report.errors.push(e.message));await skipOnboarding(page);await saved();
 const boardId=(await api('/api/boards'))[0].id,board=()=>api('/api/boards/'+boardId);
 await page.locator('#media-input').setInputFiles([pic,bad,movie]);await waitImport();
 assert.match(await page.locator('#media-import-summary').textContent(),/2 of 3 added.*1 failed/);
 let b=await board();assert.equal(b.items.length,2);assert.ok(!overlap(...b.items));assert.equal((await fs.readdir(path.join(data,'media'))).length,0);check('Linked batch independently imports valid files, reports failed files, lays cards out without overlap and uses zero stored copies.');
 const retry=page.locator('.media-queue-row').filter({hasText:'bad.png'});await retry.getByRole('button',{name:'Retry',exact:true}).click();await waitImport();assert.match(await retry.textContent(),/Use PNG, JPEG/i);
 await retry.locator('input').setInputFiles(pic2);await waitImport();b=await board();assert.equal(b.items.length,3);assert.match(await page.locator('#media-import-summary').textContent(),/3 of 3 added/);assert.ok(b.items.every((i,n)=>b.items.slice(n+1).every(j=>!overlap(i,j))));check('Failed entry retries independently and accepts a replacement file; successes are never added twice.');
 await page.locator('#media-import-dismiss').click();await openTools(page);await page.locator('#media-layout').selectOption('stack');
 await page.evaluate(()=>{const fake=new DataTransfer();fake.items.add(new File(['x'],'one.png'));fake.items.add(new File(['x'],'two.png'));document.querySelector('#canvas').dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:fake,clientX:800,clientY:350}));});
 await page.locator('#media-drop-ghosts').waitFor({state:'visible'});assert.equal(await page.locator('.media-drop-ghost').count(),2);assert.match(await page.locator('#drop-mode').textContent(),/no copies.*stack/i);await page.screenshot({path:path.join(run,'drop-preview.png')});
 await page.evaluate(()=>document.querySelector('#canvas').dispatchEvent(new DragEvent('dragleave',{bubbles:true})));assert.equal(await page.locator('#media-drop-ghosts').isVisible(),false);check('Dragging multiple files shows an actual stack placement preview and no-copy status.');
 await page.locator('#review-gallery').click();await page.locator('#media-review-stage img').waitFor();await page.waitForFunction(()=>document.querySelector('#media-review-stage img')?.naturalWidth>0);
 await page.screenshot({path:path.join(run,'review-image.png')});let found=false;for(let i=0;i<3;i++){if(await page.locator('#media-review-stage video').count()){found=true;break;}await page.locator('#media-review-next').click();}assert.ok(found);await playing(page);await page.screenshot({path:path.join(run,'review-video.png')});await page.getByRole('button',{name:'Close',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});assert.equal(await page.locator('#media-review-stage video').count(),0);check('Focused media review displays real images, supports next/previous navigation, plays the actual linked MP4, and tears down the player on close.');
 const share=await api('/api/shares','POST',{boardId,password:'Phase-media-test-password',remote:false});
 browser=await chromium.launch({channel:'msedge',headless:true});const viewer=await browser.newPage({viewport:{width:1280,height:900}});
 await viewer.goto(share.url);await viewer.locator('#viewer-password').fill('Phase-media-test-password');await viewer.getByRole('button',{name:'Open board',exact:true}).click();assert.equal(await viewer.locator('#repair-media').isVisible(),false);
 await viewer.locator('#review-gallery').click();found=false;for(let i=0;i<3;i++){if(await viewer.locator('#media-review-stage video').count()){found=true;break;}await viewer.locator('#media-review-next').click();}assert.ok(found);await playing(viewer);assert.equal(await viewer.locator('#media-review-source').textContent(),'');assert.equal(await viewer.evaluate(()=>typeof window.openboardDesktop),'undefined');check('An independent password-protected view-only browser can browse media and play original video without native file actions.');
 await api('/api/shares/'+share.id,'DELETE');await viewer.close();
 const moved=path.join(originals,'renamed-picture.png'),moved2=path.join(originals,'renamed-third.png');await fs.rename(pic,moved);await fs.rename(pic2,moved2);
 await openTools(page);await page.locator('#repair-media').click();await page.getByText('2 file(s) to repair',{exact:true}).waitFor();
 await page.screenshot({path:path.join(run,'repair.png')});
 const row=page.locator('.media-repair-row').filter({hasText:'first.png'});let choose=page.waitForEvent('filechooser');await row.getByRole('button',{name:'Choose original'}).click();await (await choose).setFiles(moved);await page.getByText('1 file(s) to repair',{exact:true}).waitFor();
 const row2=page.locator('.media-repair-row').filter({hasText:'third.png'});choose=page.waitForEvent('filechooser');await row2.getByRole('button',{name:'Choose original'}).click();await (await choose).setFiles(moved2);await page.getByText('0 file(s) to repair',{exact:true}).waitFor();await page.getByRole('button',{name:'Done',exact:true}).click();await saved();
 b=await board();for(const item of b.items)assert.equal((await api('/api/media/'+item.asset+'/info')).available,true);assert.deepEqual(await fs.readFile(moved),png);assert.deepEqual(await fs.readFile(moved2),png);assert.deepEqual(await fs.readFile(movie),mp4);assert.equal((await fs.readdir(path.join(data,'media'))).length,0);check('Batch repair locates two missing original files, relinks both in one workflow, persists and preserves every original byte with no managed copies.');
 // Provider requests remain isolated: deliberately block the public thumbnail
 // and frame, and verify that the fallback source is always visible.
 b=await board();b.items.push({id:'provider-fallback-test',type:'link',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',title:'Provider fallback (offline test)',preview:{unavailable:true},x:-500,y:-3000,w:480,h:440,color:'#ffffff',fontSize:20,html:'',caption:''});
 await api('/api/boards/'+boardId,'PUT',b);await page.route(/youtube-nocookie\.com|i\.ytimg\.com/,r=>r.abort());await page.reload();await saved();
 await page.locator('#review-gallery').click();assert.match(await page.locator('#media-review-title').textContent(),/Provider fallback/);
 const source=page.getByRole('link',{name:'Open source website'});assert.equal(await source.getAttribute('href'),'https://www.youtube.com/watch?v=dQw4w9WgXcQ');await page.locator('#media-review-stage .load-embed').click();assert.equal(await page.locator('#media-review-stage iframe').count(),1);assert.equal(await source.isVisible(),true);await page.getByRole('button',{name:'Close',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});check('Offline provider poster launches its sandboxed player while the direct source link stays available if embedding fails.');
 // Explicitly choose copy mode for this independent cancellation check.
 await openTools(page);await page.locator('#media-storage').selectOption('copy');await page.route('**/api/media',async route=>{await new Promise(r=>setTimeout(r,650));await route.continue();});
 await page.locator('#media-input').setInputFiles([moved,movie,moved2]);await page.locator('#media-import-cancel').waitFor({state:'visible'});await page.locator('#media-import-cancel').click();await waitImport();
 assert.match(await page.locator('#media-import-summary').textContent(),/1 of 3 added.*2 remaining.*Managed copies/);
 await page.locator('.media-queue-row').getByRole('button',{name:'Resume',exact:true}).first().click();await waitImport();assert.match(await page.locator('#media-import-summary').textContent(),/2 of 3 added.*1 remaining/);
 assert.deepEqual(await fs.readFile(moved),png);assert.deepEqual(await fs.readFile(movie),mp4);check('Stopping after the in-flight file and resuming an individual waiting file works; copy mode remains explicit and originals unchanged.');
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.status='failed';report.error=e.stack;console.error(e);await page?.screenshot({path:path.join(run,'failure.png')}).catch(()=>{});process.exitCode=1;}
finally{await browser?.close().catch(()=>{});await desktop?.close().catch(()=>{});if(server&&server.exitCode===null){const ended=once(server,'exit');await api('/api/shutdown','POST').catch(()=>{});await Promise.race([ended,new Promise(r=>setTimeout(r,2000))]);if(server.exitCode===null)server.kill();}await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));console.log('Report:',run);}