import {skipOnboarding} from './skip-onboarding.mjs';
import {burrowLibrary,identity} from './burrow-fixture.mjs';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(),run=path.join(root,'.cache','test-burrow-panel-'+Date.now()),port=50441,base='http://127.0.0.1:'+port,library=path.join(run,'Burrow library');
await fs.mkdir(run,{recursive:true});
let server,browser,key,page,token,writer,log='';
const report={checks:[],errors:[]},pass=name=>{report.checks.push(name);console.log('PASS '+name);};
const api=async(route,method='GET',body)=>{const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();};
const native=async(route,body)=>{const r=await fetch(base+'/integrations/burrow/v1'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Openboard-Client':'burrow',...(token?{'X-Openboard-Capability':token}:{})},body:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();};
const shot=name=>page.screenshot({path:path.join(run,name+'.png')});
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
 const painter=await browser.newPage(),paint=(hue,w,h,type,label)=>painter.evaluate(([hue,w,h,type,label])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,`hsl(${hue} 55% 42%)`);g.addColorStop(1,`hsl(${hue+50} 60% 68%)`);x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle='#fff';x.font=`600 ${Math.round(w/9)}px sans-serif`;x.fillText(label,w*.08,h*.55);return c.toDataURL(type).split(',')[1];},[hue,w,h,type,label]).then(d=>Buffer.from(d,'base64'));
 const poster=path.join(run,'poster.png');await fs.writeFile(poster,await paint(210,600,900,'image/png','Poster'));
 const names=['Title card study','Neon signage','Opening credits','Grid poster','Paper texture','Street at night','Type specimen'];
 const refs=[{id:1,name:'Blue poster',note:'Loud type, tight crop',path:poster,width:600,height:900,at:1000,thumb:await paint(210,240,360,'image/webp','Poster')},
  {id:2,name:'Launch film clip',kind:'video',state:'linked',source:'https://vimeo.com/769881316',clip:[1234,4567],width:640,height:360,at:999,thumb:await paint(20,320,180,'image/webp','Film')},
  {id:3,name:'Moved away',path:path.join(run,'gone.png'),at:998,thumb:await paint(330,320,180,'image/webp','Gone')}];
 for(let i=0;i<150;i++)refs.push({id:100+i,name:names[i%7]+' '+(i+1),path:poster,width:i%3?320:240,height:i%3?180:300,at:500-i,thumb:i<24?await paint(i*37%360,240,i%3?135:300,'image/webp',String(i+1)):null});
 writer=await burrowLibrary(library,{refs,boards:[{id:7,name:'Title cards',items:[1,2]}],thumb:await paint(160,240,135,'image/webp','…')});
 server=spawn(process.execPath,['server.mjs'],{cwd:root,windowsHide:true,env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:String(port),OPENBOARD_VIEW_PORT:String(port+1),OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<100&&!key;i++){try{key=(await(await fetch(base+'/api/bootstrap')).json()).key;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(key,log);
 const board=await api('/api/boards','POST',{title:'Moodboard',items:[]}),saved=()=>api('/api/boards/'+board.id);
 page=await browser.newPage({viewport:{width:1360,height:860},deviceScaleFactor:2});page.setDefaultTimeout(8000);page.on('pageerror',e=>report.errors.push(e.message));
 // The desktop bridge is stood in for here; the packaged window is tried separately.
 await page.addInitScript(()=>{if(location.pathname==='/'){window.opened=[];window.openboardDesktop={openBurrow:async key=>{window.opened.push(key??null);return window.openResult||{opened:true};}};}});
 await page.goto(base);await skipOnboarding(page);
 const panel=page.locator('#burrow-panel'),tiles=page.locator('.burrow-tile'),cards=page.locator('#canvas article'),toast=text=>page.getByText(text,{exact:false}).first().waitFor({timeout:6000});
 const settled=async(check,what)=>{for(let i=0;i<60;i++){const b=await saved();if(check(b.items))return b.items;await page.waitForTimeout(100);}assert.fail('Never saved: '+what+' '+JSON.stringify((await saved()).items).slice(0,600));};

 assert.equal(await panel.isVisible(),false);await page.keyboard.press('b');await panel.waitFor();
 await panel.getByRole('button',{name:'Connect Burrow'}).waitFor();await shot('unpaired');
 token=(await native('/pair',{code:(await api('/api/burrow/pairing','POST',{})).code})).token;
 await panel.getByRole('button',{name:'Open Burrow'}).waitFor({timeout:8000});await shot('waiting');
 await panel.getByRole('button',{name:'Open Burrow'}).click();assert.deepEqual(await page.evaluate(()=>window.opened),[null]);
 const exe=path.join(run,'burrow.exe');await fs.writeFile(exe,'not run');await native('/library',{root:library,identity,exe});
 await tiles.first().waitFor({timeout:8000});assert.equal(await page.locator('#burrow-status').innerText(),'153 references');
 pass('Panel explains pairing, offers to open Burrow, then fills in without a reload');

 await page.waitForFunction(()=>document.querySelectorAll('.burrow-thumb.ready').length>5);assert.equal(await tiles.count(),60);
 assert.ok(!(await page.content()).includes(key),'owner key is not in the page');
 await page.locator('#burrow-list').evaluate(async list=>{for(let i=0;i<40&&document.querySelectorAll('.burrow-tile').length<153;i++){list.scrollTop=list.scrollHeight;await new Promise(r=>setTimeout(r,120));}});
 assert.equal(await tiles.count(),153);assert.equal(await tiles.evaluateAll(n=>new Set(n.map(x=>x.dataset.id)).size),153);
 pass('Thumbnails load and scrolling loads every reference once');

 const search=page.getByLabel('Search Burrow references');await search.fill('tight crop');await page.waitForFunction(()=>document.querySelectorAll('.burrow-tile').length===1);
 await search.fill('zzz');await toast('No references match your search.');await search.press('Escape');assert.equal(await search.inputValue(),'');assert.ok(await panel.isVisible());
 await page.getByLabel('Burrow board').selectOption({label:'Title cards (2)'});await page.waitForFunction(()=>document.querySelectorAll('.burrow-tile').length===2);
 await page.getByLabel('Burrow board').selectOption('');await page.waitForFunction(()=>document.querySelectorAll('.burrow-tile').length===60);
 pass('Search and board filter');

 const box=await page.locator('#canvas').boundingBox(),drop={x:box.x+box.width*.35,y:box.y+box.height*.5};
 const from=await tiles.nth(0).boundingBox();await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(from.x+from.width/2+12,from.y+20,{steps:3});await page.mouse.move(drop.x,drop.y,{steps:8});
 await page.locator('.media-drop-ghost').waitFor();await shot('dragging');await page.mouse.up();
 let [item]=await settled(i=>i.length===1,'dropped card');assert.equal(item.type,'image');assert.equal(item.origin.key,identity+'-1');assert.match(item.caption,/Loud type/);
 const card=await cards.first().boundingBox();assert.ok(Math.abs(card.x+card.width/2-drop.x)<4&&Math.abs(card.y+card.height/2-drop.y)<40,'landed at '+JSON.stringify({card,drop}));
 assert.equal((await api('/api/media/'+item.asset+'/info')).storage,'linked');assert.equal(await page.locator('.media-drop-ghost').count(),0);
 assert.match(await tiles.first().getAttribute('aria-label'),/already on this board/);
 pass('Dragged reference lands where it was dropped, linked, with its note');

 await page.locator('#canvas').click({position:{x:12,y:box.height*.5}});await page.keyboard.press('Control+z');await settled(i=>i.length===0,'undo');assert.match(await tiles.first().getAttribute('aria-label'),/add to board/);
 await page.keyboard.press('Control+y');await settled(i=>i.length===1,'redo');
 await tiles.first().click();await toast('already on the board');assert.equal((await saved()).items.length,1);
 pass('Undo, redo and duplicates');

 await tiles.nth(0).focus();await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement.dataset.id),'2');await page.keyboard.press('Enter');
 const two=await settled(i=>i.length===2,'keyboard add'),clip=two.find(i=>i.type==='link');assert.deepEqual(clip.playbackRange,{start:1234,end:4567});assert.equal(clip.url,'https://vimeo.com/769881316');
 const a=two.find(i=>i.type==='image');assert.ok(clip.x>=a.x+a.w||a.x>=clip.x+clip.w||clip.y>=a.y+a.h||a.y>=clip.y+clip.h,'cards do not overlap');
 await page.locator('.burrow-tile[data-id="3"]').click();await toast('original file could not be found');assert.equal((await saved()).items.length,2);
 pass('Keyboard adds a clip with its range beside existing cards; a missing file is explained');

 await cards.first().click({button:'right'});await page.locator('#selection-menu,[role=menu]').getByRole('button',{name:'Show in Burrow'}).click();
 const asked=(await page.evaluate(()=>window.opened)).at(-1);assert.ok(two.some(i=>i.origin.key===asked),String(asked));
 await page.evaluate(()=>window.openResult={error:'This reference was deleted from Burrow.'});await cards.first().click({button:'right'});await page.locator('#selection-menu,[role=menu]').getByRole('button',{name:'Show in Burrow'}).click();await toast('This reference was deleted from Burrow.');
 await page.keyboard.press('Escape');
 pass('Show in Burrow asks for the right reference and reports problems');

 for(const theme of ['light','dark']){await page.evaluate(t=>window.openboardTheme.set(t),theme);await page.getByRole('button',{name:'Fit all content',exact:true}).click();await page.waitForTimeout(500);await shot('panel-'+theme);}
 await page.setViewportSize({width:820,height:620});await page.waitForTimeout(300);await shot('panel-narrow');
 const fits=await page.evaluate(()=>{const p=document.getElementById('burrow-panel').getBoundingClientRect(),c=document.getElementById('canvas').getBoundingClientRect();return {right:p.right,canvas:c.width,wide:document.documentElement.scrollWidth<=innerWidth};});assert.ok(fits.wide&&fits.canvas>200,JSON.stringify(fits));
 await page.setViewportSize({width:1360,height:860});
 await page.reload();await tiles.first().waitFor();await page.locator('#burrow-close').click();assert.equal(await panel.isVisible(),false);await page.reload();await page.locator('#burrow-toggle').waitFor();await page.waitForTimeout(400);assert.equal(await panel.isVisible(),false);
 pass('Light, dark and narrow layouts; remembers whether it was open');

 const share=await api('/api/shares','POST',{boardId:board.id,password:'a-long-password'}),viewer=await browser.newPage();viewer.on('pageerror',e=>report.errors.push('viewer: '+e.message));
 const calls=[];viewer.on('request',r=>calls.push(r.url()));await viewer.goto(share.url);await viewer.locator('input[type=password]').fill('a-long-password');await viewer.keyboard.press('Enter');await viewer.locator('article').first().waitFor({timeout:10000});
 assert.equal(await viewer.locator('#burrow-panel:visible,#burrow-toggle').count(),0);await viewer.keyboard.press('b');await viewer.waitForTimeout(200);assert.equal(await viewer.locator('#burrow-panel:visible').count(),0);
 await viewer.locator('article').first().click({button:'right'});assert.equal(await viewer.getByText('Show in Burrow').count(),0);assert.ok(!calls.some(u=>u.includes('/api/burrow')));assert.ok(!(await viewer.content()).includes(identity));
 pass('Shared view has no panel, no menu item and no trace of Burrow');
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.status='failed';report.error=e.message;await shot('failure').catch(()=>{});console.error(e);process.exitCode=1;}
finally{
 await browser?.close();try{writer?.close();}catch{}
 if(server&&server.exitCode===null){await api('/api/shutdown','POST',{}).catch(()=>{});await new Promise(r=>setTimeout(r,500));if(server.exitCode===null)server.kill();}
 await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));console.log('Report: '+path.join(run,'report.json'));
}
