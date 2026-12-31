import {openTools} from './skip-onboarding.mjs';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const root=process.cwd(),baseline=!!process.env.OPENBOARD_PERF_BASELINE,packaged=baseline||!!process.env.OPENBOARD_TEST_PACKAGED;
const run=path.join(root,'.cache','test-performance-'+(baseline?'baseline-':'')+Date.now());
const payload=packaged?path.join(root,'release/win-unpacked/resources/app'):root;
const runtime=packaged?path.join(root,'release/win-unpacked/resources/runtime/node.exe'):process.execPath;
const port=baseline?'51201':'51203',viewPort=baseline?'51202':'51204',base='http://127.0.0.1:'+port;
await fs.mkdir(run,{recursive:true});
let server,browser,key,page;const report={baseline,packaged,results:[],checks:[],errors:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const check=s=>{report.checks.push(s);console.log('PASS',s);};
async function api(route,method='GET',body){
 const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();
}
async function asset(filename){const form=new FormData();form.append('file',new Blob([await fs.readFile(path.join(root,'public/onboarding-demo',filename))]),filename);
 const response=await fetch(base+'/api/media',{method:'POST',headers:{'X-Openboard-Key':key},body:form});assert.ok(response.ok);return(await response.json()).id;}
async function ram(){
 try{const cdp=await browser.newBrowserCDPSession(),{processInfo}=await cdp.send('SystemInfo.getProcessInfo');await cdp.detach();const ids=processInfo.map(p=>Number(p.id)).filter(Number.isInteger);
  const out=execFileSync('powershell.exe',['-NoLogo','-NoProfile','-Command','Get-Process -Id '+ids.join(',')+" -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum | Select-Object -ExpandProperty Sum"],{encoding:'utf8',windowsHide:true});return Math.round(Number(out.trim())/1048576);}
 catch{return null;}
}
const stats=a=>{a=a.filter(Number.isFinite).sort((a,b)=>a-b);return{samples:a.length,p50:+(a[Math.floor(a.length*.5)]||0).toFixed(2),p95:+(a[Math.min(a.length-1,Math.floor(a.length*.95))]||0).toFixed(2),max:+(a.at(-1)||0).toFixed(2),over50ms:a.filter(x=>x>50).length};};
async function profileMouse(p,pressed=false){
 await p.evaluate(()=>{window.perfFrames=[];window.perfInputs=[];window.perfHandler=e=>{const t=e.timeStamp;requestAnimationFrame(()=>window.perfInputs.push(performance.now()-t));};document.getElementById('canvas').addEventListener('pointermove',window.perfHandler);let last=performance.now();window.perfSampling=true;function tick(t){if(!window.perfSampling)return;window.perfFrames.push(t-last);last=t;requestAnimationFrame(tick);}requestAnimationFrame(tick);});
 const b=await p.locator('#canvas').boundingBox(),cx=b.x+b.width*.55,cy=b.y+b.height*.55;
 for(let i=0;i<5;i++){await p.mouse.move(cx,cy);await p.mouse.down({button:'middle'});await p.mouse.move(cx-320,cy-125,{steps:16});await p.mouse.up({button:'middle'});await p.mouse.move(cx-320,cy-125);await p.mouse.down({button:'middle'});await p.mouse.move(cx,cy,{steps:16});await p.mouse.up({button:'middle'});}
 const metrics=await p.evaluate(()=>{window.perfSampling=false;document.getElementById('canvas').removeEventListener('pointermove',window.perfHandler);return{frames:window.perfFrames,inputs:window.perfInputs};});
 return {frames:stats(metrics.frames),inputToNextFrame:stats(metrics.inputs)};
}
const counts=p=>p.evaluate(()=>({cards:document.querySelectorAll('.board-item').length,images:document.querySelectorAll('.board-item img').length,videos:document.querySelectorAll('.board-item video').length,loaded:document.querySelectorAll('[data-media-state=loaded]').length,summary:document.querySelectorAll('[data-media-state=summary]').length,heapMiB:Math.round((performance.memory?.usedJSHeapSize||0)/1048576),mediaURLs:performance.getEntriesByType('resource').filter(r=>r.name.includes('/media/')).length}));
try{
 server=spawn(runtime,['server.mjs'],{cwd:payload,env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:port,OPENBOARD_VIEW_PORT:viewPort,OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},windowsHide:true,stdio:'ignore'});
 for(let i=0;i<100&&!key;i++){try{key=(await(await fetch(base+'/api/bootstrap')).json()).key;}catch{}if(!key)await wait(100);}assert.ok(key);
 const img=await asset('study-1.png'),img2=await asset('study-2.png'),video=await asset('motion-study.mp4');
 const initial=(await api('/api/boards'))[0];const setups=[];
 for(const n of [100,500,2000]){
   const created=await api('/api/boards','POST',{title:'Perf '+n,items:[],camera:{x:55,y:45,z:1}}),board=await api('/api/boards/'+created.id);
   const common={color:'#ffffff',fontSize:18,html:'',caption:''},columns=n===100?10:n===500?20:40;
   board.items=Array.from({length:n},(_,i)=>{const type=i<3||i%37===0?'video':i%4===0?'link':i%2===0?'text':'image';const item={...common,id:'card-'+i,type,x:Math.floor(i%columns)*345,y:Math.floor(i/columns)*245,w:315,h:220};
    if(type==='image')item.asset=i%3===0?img:img2;else if(type==='video')item.asset=video;else if(type==='link')Object.assign(item,{url:'https://example.com/reference/'+i,title:'Reference '+i,preview:{title:'Reference '+i,canonical:'https://example.com/reference/'+i}});else item.html='<p>Project note '+i+' — visual development and reference.</p>';return item;});
   await api('/api/boards/'+created.id,'PUT',board);setups.push({n,id:created.id});
 }
 for(const {n,id} of setups){
   browser=await chromium.launch({channel:'chrome',headless:true});page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,colorScheme:'light'});page.on('pageerror',e=>report.errors.push(e.message));
   await page.addInitScript(b=>{localStorage.setItem('openboard-last',b);localStorage.setItem('openboard-onboarding-v1',JSON.stringify({status:'skipped'}));},id);
   const start=performance.now();await page.goto(base);if(await page.locator('#onboard-skip').isVisible())await page.locator('#onboard-skip').click();await page.waitForFunction(n=>document.querySelectorAll('.board-item').length===n,n,{timeout:60000});const initialMS=Math.round(performance.now()-start);
   await wait(1200);const before=await counts(page),mib=await ram();assert.equal(before.cards,n);
   const decoded=await page.evaluate(async()=>{const clips=[...document.querySelectorAll('[data-id=card-0] video,[data-id=card-1] video,[data-id=card-2] video')];await Promise.all(clips.map(v=>{v.muted=true;return v.play();}));await new Promise(r=>setTimeout(r,500));return clips.map(v=>({width:v.videoWidth,time:v.currentTime,decoded:v.getVideoPlaybackQuality().totalVideoFrames}));});
   assert.equal(decoded.length,3);assert.ok(decoded.every(v=>v.width>0&&v.time>0&&v.decoded>0));await page.locator('.board-item video').evaluateAll(vs=>vs.forEach(v=>v.pause()));
   const interaction=await profileMouse(page);await wait(250);
   if(!baseline&&n===100){
    // The selection and caret are retained while the camera pans; this does
    // not force all other offscreen media to hydrate.
    const canvas=await page.locator('#canvas').boundingBox(),note=page.locator('[data-id=card-10] .item-body');
    await note.click();assert.ok(await note.evaluate(el=>el.isContentEditable&&document.activeElement===el));
    await page.mouse.move(canvas.x+canvas.width*.5,canvas.y+canvas.height*.65);await page.mouse.down({button:'middle'});await page.mouse.move(canvas.x+canvas.width*.5+140,canvas.y+canvas.height*.65+60,{steps:10});await page.mouse.up({button:'middle'});
    assert.ok(await note.evaluate(el=>el.isContentEditable&&document.activeElement===el));await page.keyboard.press('End');await page.keyboard.type(' Preserved caret.');await page.waitForFunction(()=>document.getElementById('save-status').textContent==='Saved on this computer');
    assert.ok((await api('/api/boards/'+id)).items.find(i=>i.id==='card-10').html.includes('Preserved caret.'));
    // Reverse pan to the initial region; selection pin preserves a loaded image.
    await page.mouse.move(canvas.x+canvas.width*.5+140,canvas.y+canvas.height*.65+60);await page.mouse.down({button:'middle'});await page.mouse.move(canvas.x+canvas.width*.5,canvas.y+canvas.height*.65,{steps:10});await page.mouse.up({button:'middle'});
    await page.keyboard.press('Escape');const still=page.locator('[data-id=card-11]');await still.locator('.item-grip').click();await still.locator('img').evaluate(el=>window.preservedStill=el);
    await page.mouse.move(canvas.x+canvas.width*.5,canvas.y+canvas.height*.65);await page.mouse.wheel(1500,0);await wait(250);
    assert.ok(await still.evaluate(el=>el.classList.contains('selected')&&window.preservedStill?.isConnected));
    await page.mouse.wheel(-1500,0);await wait(250);
    // Return camera through Fit and select first video in the next test.
    await page.keyboard.press('Escape');
    check('Editing, caret, autosave and mounted selection survive ordinary middle-drag pan');
   }
   let lowZoom=null;
   if(!baseline){const first=page.locator('[data-id=card-0] video');await first.evaluate(async v=>{v.currentTime=0;v.muted=true;await v.play();window.preservedVideo=v;});
    await page.locator('#fit').click();await wait(200);
    lowZoom=await counts(page);assert.ok(lowZoom.videos<=3,'low zoom should defer unpinned videos');
    assert.ok(await page.evaluate(()=>window.preservedVideo?.isConnected&&!window.preservedVideo.paused),'active video must remain mounted at low zoom');
    await first.evaluate(v=>v.pause());await page.waitForFunction(()=>!document.querySelector('[data-id=card-0] video'),null,{timeout:10000});assert.ok(lowZoom.summary>=Math.floor(n*.7));
    if(n===100){await openTools(page);await page.locator('#settings').click();await page.locator('#clear-media-previews').click();assert.equal(await page.locator('.media-summary.has-thumb').count(),0);await page.getByRole('button',{name:'Close',exact:true}).click();check('In-memory media preview cache is explicitly clearable');}
    // Full geometry remains navigable, with independently loaded previews on demand.
    await page.locator('#minimap').click({position:{x:8,y:8}});await page.keyboard.press('0');await wait(250);
    check(n+' cards: preserved active playback, released paused offscreen/low-zoom decoder, retained geometry');
   }
   report.results.push({n,initialMS,before,processWorkingSetMiB:mib,decoded,interaction,lowZoom});console.log(JSON.stringify(report.results.at(-1)));
   await browser.close();browser=null;page=null;await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));
 }
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.status='failed';report.error=e.stack;console.error(e);await page?.screenshot({path:path.join(run,'failure.png'),timeout:10000}).catch(()=>{});process.exitCode=1;}
finally{await browser?.close().catch(()=>{});if(server){const exited=once(server,'exit');await api('/api/shutdown','POST').catch(()=>{});await Promise.race([exited,wait(2000)]);if(server.exitCode===null)server.kill();}await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));console.log('Report:',run);}

