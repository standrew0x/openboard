import {skipOnboarding} from './skip-onboarding.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const live=process.argv.includes('--live'),run=path.join(root,'.cache',`test-embeds-${live?'live-':''}${Date.now()}`),base='http://127.0.0.1:49531';
await fs.mkdir(run,{recursive:true});let server,key,log='',browser,page;
const report={mode:live?'Actual external providers':'Deterministic UI fixtures, not provider availability',checks:[],outcomes:[],errors:[]};
const check=s=>{report.checks.push(s);console.log('PASS',s);};
async function api(url,method='GET',body){const r=await fetch(base+url,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();}
async function saved(){await page.getByText('Saved on this computer',{exact:true}).waitFor();}
async function add(url){await page.getByRole('button',{name:'Add link',exact:true}).click();await page.locator('#link-url').fill(url);await page.locator('#link-form').getByRole('button',{name:'Add link',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});await saved();return page.locator('.board-item').last();}
try{
 server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials'),OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_PORT:'49531',OPENBOARD_VIEW_PORT:'49532'},windowsHide:true,stdio:['ignore','pipe','pipe']});server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<100;i++){try{const b=await(await fetch(base+'/api/bootstrap')).json();key=b.key;break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(key,log);
 browser=await chromium.launch({channel:'msedge',headless:true});const context=await browser.newContext({viewport:{width:1440,height:960}});page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64'),video=await fs.readFile(path.join(root,'tests','fixtures','playback-test.mp4'));
 if(!live){
  await context.route('**/api/link-preview',route=>route.fulfill({json:{canonical:route.request().postDataJSON().url}}));
  await context.route('https://i.ytimg.com/**',route=>route.fulfill({body:png,contentType:'image/png'}));
  await context.route('https://media.openboard.invalid/**',route=>route.fulfill({body:route.request().url().includes('.mp4')?video:png,contentType:route.request().url().includes('.mp4')?'video/mp4':'image/png'}));
  for(const host of ['www.youtube-nocookie.com','www.instagram.com','platform.twitter.com','assets.pinterest.com'])await context.route('https://'+host+'/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Provider fixture</h1><video controls muted src="https://media.openboard.invalid/clip.mp4"></video>'}));
 }
 await page.goto(base);await skipOnboarding(page);await saved();
 if(!live){
  let card=await add('https://youtu.be/M7lc1UVf-VE?t=12');await card.locator('img').evaluate(i=>i.decode());assert.equal(await card.locator('iframe').count(),0);await card.getByRole('button',{name:'Play on board'}).click();assert.match(await card.locator('iframe').getAttribute('src'),/youtube-nocookie.*start=12/);assert.equal(await card.locator('iframe').getAttribute('referrerpolicy'),'strict-origin-when-cross-origin');
  const frame=card.frameLocator('iframe');await frame.locator('video').evaluate(v=>v.play());await page.waitForTimeout(450);assert.ok(await frame.locator('video').evaluate(v=>v.currentTime>.1));await page.getByRole('button',{name:'Zoom in',exact:true}).click();assert.ok(await frame.locator('video').evaluate(v=>v.currentTime>.1&&!v.paused));await card.getByRole('button',{name:'Close player'}).click();assert.equal(await card.locator('iframe').count(),0);check('YouTube thumbnail opens the allowlisted player inside its card; zoom preserves playback and Close player restores the preview');
  for(const [provider,url,host] of [['Instagram','https://www.instagram.com/reel/ABC_def123/','www.instagram.com'],['X','https://x.com/example/status/1234567890123','platform.twitter.com'],['Pinterest','https://www.pinterest.com/pin/1234567890123/','assets.pinterest.com']]){
   card=await add(url);assert.equal(new URL(await card.locator('iframe').getAttribute('src')).hostname,host);await card.frameLocator('iframe').locator('h1').waitFor();await card.getByRole('button',{name:'Close player'}).click();assert.equal(await card.locator('iframe').count(),0);await card.getByRole('button',{name:'Show '+provider+' post'}).click();await card.frameLocator('iframe').locator('h1').waitFor();check(provider+' renders a source-owned embedded post and keeps Open link available');
  }
  card=await add('https://media.openboard.invalid/photo.png');await card.locator('img').evaluate(i=>i.decode());assert.equal(await card.locator('img').evaluate(i=>i.naturalWidth),1);
  card=await add('https://media.openboard.invalid/clip.mp4');await card.locator('video').evaluate(async v=>{v.muted=true;await v.play();});await page.waitForTimeout(500);assert.ok(await card.locator('video').evaluate(v=>v.currentTime>.2));check('Direct image and video URLs display and play on the board');
  const board=(await api('/api/boards'))[0],snapshot=await api('/api/boards/'+board.id);for(const [index,item] of snapshot.items.entries()){item.x=(index%3)*560;item.y=Math.floor(index/3)*640;}await api('/api/boards/'+board.id,'PUT',snapshot);await page.reload();await saved();assert.equal(await page.locator('.board-item').count(),6);assert.equal((await api('/api/boards/'+board.id)).items.length,6);check('Web media cards and preview metadata survive reopening');
  const share=await api('/api/shares','POST',{boardId:board.id,password:'embeds-test-password'}),viewer=await context.newPage();await viewer.goto(share.url);await viewer.locator('#viewer-password').fill('embeds-test-password');await viewer.getByRole('button',{name:'Open board',exact:true}).click();await viewer.getByRole('button',{name:'Play on board'}).click();await viewer.frameLocator('iframe[title^="YouTube"]').locator('video').evaluate(v=>v.play());await viewer.waitForTimeout(400);assert.ok(await viewer.frameLocator('iframe[title^="YouTube"]').locator('video').evaluate(v=>v.currentTime>.1));assert.equal(await viewer.locator('[contenteditable=true]').count(),0);assert.equal(await page.locator('iframe[title^="YouTube"]').count(),0);check('A view-only browser starts its own embedded playback without changing the owner');
  await api('/api/shares/'+share.id,'DELETE');await page.getByRole('button',{name:'Fit all content',exact:true}).click();await page.screenshot({path:path.join(run,'web-media-fixtures.png')});assert.deepEqual(report.errors,[]);report.status='passed';
 }else{
  const yt=await add('https://www.youtube.com/watch?v=M7lc1UVf-VE');
  try{await yt.locator('img').evaluate(i=>i.decode());report.outcomes.push({feature:'YouTube thumbnail',passed:true});}catch(e){report.outcomes.push({feature:'YouTube thumbnail',passed:false,error:e.message});}
  await yt.getByRole('button',{name:'Play on board'}).click();
  try{const frame=yt.frameLocator('iframe');await frame.locator('video').waitFor({timeout:25000});await page.waitForTimeout(5000);await frame.locator('video').evaluate(v=>{v.muted=true;return v.play().catch(()=>{});});await page.waitForTimeout(5000);const playback=await frame.locator('video').evaluate(v=>({time:v.currentTime,paused:v.paused,error:v.error?.message||null}));report.outcomes.push({feature:'YouTube live playback',passed:playback.time>.5&&!playback.error,...playback});}catch(e){const f=page.frames().find(f=>f.url().includes('youtube-nocookie.com'));report.outcomes.push({feature:'YouTube live playback',passed:false,error:e.message.slice(0,300),playerText:await f?.locator('body').innerText({timeout:2000}).catch(()=>'' )});}
  await page.screenshot({path:path.join(run,'youtube-live.png')});await yt.getByRole('button',{name:'Close player'}).click();
  const direct=await add('https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4');try{await direct.locator('video').evaluate(async v=>{v.muted=true;await v.play();});await page.waitForTimeout(1200);const time=await direct.locator('video').evaluate(v=>v.currentTime);report.outcomes.push({feature:'Direct live video',passed:time>.3,time});}catch(e){report.outcomes.push({feature:'Direct live video',passed:false,error:e.message.slice(0,300)});}
  // Public examples from the platforms' documentation; unavailable posts remain normal links.
  for(const [provider,url] of [['X','https://twitter.com/TwitterDev/status/1354143047324299264'],['Pinterest','https://www.pinterest.com/pin/99360735500167749/'],['Instagram','https://www.instagram.com/p/CUbuuI9AWRM/']]){
   const card=await add(url);if(await card.getByRole('button',{name:'Show '+provider+' post'}).count())await card.getByRole('button',{name:'Show '+provider+' post'}).click();await page.waitForTimeout(12000);const iframe=card.locator('iframe'),handle=await iframe.elementHandle(),f=await handle?.contentFrame();report.outcomes.push({feature:provider+' live embed',url,frameURL:f?.url(),text:(await f?.locator('body').innerText({timeout:3000}).catch(()=>''))?.slice(0,1200),images:await f?.locator('img').evaluateAll(imgs=>imgs.filter(i=>i.naturalWidth>40).length).catch(()=>0),videos:await f?.locator('video').count().catch(()=>0)});await page.screenshot({path:path.join(run,provider.toLowerCase()+'-live.png')});
  }
  report.status='observed';console.log(JSON.stringify(report.outcomes,null,2));
 }
}catch(e){report.status='failed';report.error=e.stack;console.error(e);process.exitCode=1;await page?.screenshot({path:path.join(run,'failure.png')}).catch(()=>{});}
finally{await browser?.close();if(server&&server.exitCode===null){const done=once(server,'exit');await fetch(base+'/api/shutdown',{method:'POST',headers:{'X-Openboard-Key':key}}).catch(()=>{});await done;}await fs.writeFile(path.join(run,'report.json'),JSON.stringify(report,null,2));await fs.writeFile(path.join(run,'server.log'),log);console.log('Report:',path.join(run,'report.json'));}
