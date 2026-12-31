// Cards keep their contents when the board is zoomed out, checklists update at once, and menus stay readable.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {skipOnboarding} from './skip-onboarding.mjs';
const run=path.resolve('.cache','test-zoom-out-'+Date.now()),base='http://127.0.0.1:51521';await fs.mkdir(run,{recursive:true});let server,browser;const errors=[],check=s=>console.log('PASS',s);
try{
 server=spawn(process.execPath,['server.mjs'],{env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:'51521',OPENBOARD_VIEW_PORT:'51522',OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},windowsHide:true,stdio:'ignore'});
 let key;for(let i=0;i<100&&!key;i++){try{key=(await(await fetch(base+'/api/bootstrap')).json()).key;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(key);
 const headers={'X-Openboard-Key':key},upload=async f=>{const form=new FormData();form.append('file',new Blob([await fs.readFile(f)]),path.basename(f));return(await(await fetch(base+'/api/media',{method:'POST',headers,body:form})).json()).id;};
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});const page=await browser.newPage({viewport:{width:1440,height:900},colorScheme:'dark'});page.on('pageerror',e=>errors.push(e.message));
 const png=path.join(run,'red.png');{const p=await browser.newPage({viewport:{width:320,height:180}});await p.setContent('<body style="margin:0;background:#e02020">');await p.screenshot({path:png});await p.close();}
 const clip=(await fs.readdir('tests/fixtures')).find(f=>/\.(mp4|webm)$/.test(f)),image=await upload(png),video=await upload(path.join('tests/fixtures',clip));
 const made=await(await fetch(base+'/api/boards',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({title:'Zoom',items:[],camera:{x:0,y:0,z:1}})})).json(),board=await(await fetch(base+'/api/boards/'+made.id)).json(),common={color:'#ffffff',fontSize:18,caption:''};
 board.items=[{...common,id:'n',type:'text',html:'<p>Still readable</p>',x:0,y:0,w:300,h:160},{...common,id:'i',type:'image',html:'',asset:image,x:340,y:0,w:320,h:220},{...common,id:'v',type:'video',html:'',asset:video,x:700,y:0,w:320,h:220}];board.camera={x:300,y:200,z:.1};
 const put=await fetch(base+'/api/boards/'+board.id,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(board)});assert.equal(put.status,200);
 await page.goto(base);await skipOnboarding(page);
 await page.waitForFunction(()=>document.querySelector('[data-id=i] .has-thumb')&&document.querySelector('[data-id=v] .has-thumb'),null,{timeout:20000});check('Zoomed out to 10%, images and videos show a picture');
 assert.equal(await page.locator('[data-id=n] .item-body').evaluate(e=>getComputedStyle(e).contentVisibility),'visible');check('Zoomed out, notes keep their text');
 assert.equal(await page.locator('.board-item video').count(),0);check('Zoomed-out videos do not keep a player open');
 await page.keyboard.press('0');await page.waitForTimeout(300);await page.locator('#add-tasks').click();const card=page.locator('.board-item[data-type=tasks]');await card.locator('.task-text').fill('First');await card.locator('.task-text').press('Tab');
 await card.locator('.task-text').fill('First thing');await card.locator('.task-check').click();
 await page.waitForFunction(()=>document.querySelector('.task-row.done .task-text')?.value==='First thing');assert.ok(await card.locator('.task-check').evaluate(e=>e===document.activeElement));check('Ticking a task crosses it out at once, even right after typing');
 assert.deepEqual(await card.locator('.task-row button').evaluateAll(b=>b.map(x=>x.className)),['task-outdent','task-indent','task-remove']);
 await card.locator('.task-remove').click();await page.waitForFunction(()=>!document.querySelector('.task-row'));check('Removing a task updates the list at once');
 await page.locator('#selection-tools button').last().click();const ends=await page.locator('#selection-menu kbd').evaluateAll(k=>k.map(x=>Math.round(x.getBoundingClientRect().right)));assert.ok(ends.length>=5&&new Set(ends).size===1);check('Menu shortcuts line up');
 await page.waitForTimeout(400);assert.equal(await page.locator('#world').evaluate(e=>getComputedStyle(e).willChange),'auto');check('The board is redrawn sharply after moving');
 assert.deepEqual(errors,[]);
}finally{await browser?.close();server?.kill();}
