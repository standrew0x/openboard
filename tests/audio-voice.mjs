// Audio cards and live voice typing in a real browser. The microphone is a line spoken by this computer's own Windows voice. Set OPENBOARD_REAL_SPEECH=1 to use the real engine.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {skipOnboarding} from './skip-onboarding.mjs';
const run=path.resolve('.cache','test-audio-voice-'+Date.now()),base='http://127.0.0.1:51501',spoken=path.join(run,'spoken-line.wav'),real=!!process.env.OPENBOARD_REAL_SPEECH;
await fs.mkdir(run,{recursive:true});
execFileSync('powershell',['-NoProfile','-Command',"Add-Type -AssemblyName System.Speech;$f=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;$s.SetOutputToWaveFile($env:SPOKEN,$f);$s.Speak('Start with a wide shot of the empty warehouse.');$p=New-Object System.Speech.Synthesis.PromptBuilder;$p.AppendBreak([TimeSpan]::FromSeconds(2));$s.Speak($p);$s.Dispose()"],{env:{...process.env,SPOKEN:spoken},windowsHide:true});
let server,browser;const errors=[],check=s=>console.log('PASS',s);
const rate=8000,samples=rate*3,wav=Buffer.alloc(44+samples*2);wav.write('RIFF',0);wav.writeUInt32LE(36+samples*2,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i/rate*440*2*Math.PI)*6000),44+i*2);
const tone=path.join(run,'interview take 2.wav');await fs.writeFile(tone,wav);
try{
 server=spawn(process.execPath,['server.mjs'],{env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:'51501',OPENBOARD_VIEW_PORT:'51502',OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},windowsHide:true,stdio:'ignore'});
 let key;for(let i=0;i<100&&!key;i++){try{key=(await(await fetch(base+'/api/bootstrap')).json()).key;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(key);
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+spoken]});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>errors.push(e.message));
 // Without the real engine, answers follow the service's shape: nothing is finished until the last request.
 const line='Start with a wide shot of the empty warehouse.',sizes=[];let broken=false;
 if(!real){await page.route('**/api/speech**',r=>{const q=r.request();if(q.method()==='GET')return r.fulfill({json:{available:true}});if(q.url().endsWith('/start'))return r.fulfill({json:{ready:true}});const size=q.postDataBuffer().length,last=q.url().includes('done=1');sizes.push(size);if(broken&&last)return r.fulfill({status:502,json:{error:'The speech engine stopped. Try again.'}});return r.fulfill({json:last?{settled:line,used:size/2,open:''}:{settled:'',used:0,open:line}});});}
 const heardLive=()=>page.waitForFunction(()=>/shot of the empty/i.test(document.querySelector('#speech-live').textContent),null,{timeout:30000});
 await page.goto(base);await skipOnboarding(page);const saved=()=>page.getByText('Saved on this computer',{exact:true}).waitFor({timeout:15000});await saved();
 const board=async()=>{const {id}=(await(await fetch(base+'/api/boards')).json())[0];return(await fetch(base+'/api/boards/'+id)).json();};

 await page.locator('#library-more').click();await page.locator('#media-storage').selectOption('copy');await page.keyboard.press('Escape');assert.equal(await page.locator('#library-more-panel').isVisible(),false);
 await page.locator('#media-input').setInputFiles(tone);const card=page.locator('.board-item[data-type=audio]');await card.waitFor();
 await page.waitForFunction(()=>document.querySelector('.audio-time')?.textContent==='0:03');assert.equal(await card.locator('.audio-title').textContent(),'interview take 2.wav');
 await card.getByRole('button',{name:'Play',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.audio-player audio').currentTime>.4);
 await card.getByRole('button',{name:'Pause',exact:true}).click();assert.equal(await card.locator('audio').evaluate(a=>a.paused),true);check('An audio file becomes a card that plays, pauses and shows its length');
 await card.locator('.audio-seek').evaluate(e=>{e.value='500';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForFunction(()=>Math.abs(document.querySelector('.audio-player audio').currentTime-1.5)<.2);check('Audio can be scrubbed');
 await page.locator('#caption').fill('Room tone');await page.locator('#caption').press('Tab');await page.waitForFunction(()=>document.querySelector('.audio-title').textContent==='Room tone');await saved();
 await page.waitForTimeout(700);assert.equal((await board()).items[0].type,'audio');
 await page.screenshot({path:path.join(run,'audio.png')});

 await page.keyboard.press('Escape');await page.locator('#dictate').click();await page.locator('#speech-pill').waitFor();const spokeAt=Date.now();await heardLive();assert.match(await page.locator('.speech-text').textContent(),/^Listening/);console.log('First words matched after',Date.now()-spokeAt,'ms');check('Words appear while the person is still talking');
 await page.waitForTimeout(2500);await page.screenshot({path:path.join(run,'listening.png')});
 const before=Date.now();await page.locator('.speech-done').click();await page.locator('#speech-pill').waitFor({state:'hidden',timeout:90000});
 const note=page.locator('.board-item[data-type=text]').first();const said=await note.locator('.item-body').innerText();console.log('Heard after',Date.now()-before,'ms:',said);
 assert.match(said,/shot of the empty/i);check('Speaking with nothing open makes a new note');
 await page.screenshot({path:path.join(run,'spoken-note.png')});

 await page.locator('#add-note').click();await page.keyboard.type('Plan:');const editing=page.locator('.board-item.editing');assert.equal(await editing.locator('.item-body').evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 await page.locator('#dictate').click();await heardLive();
 await page.locator('.speech-done').click();await page.locator('#speech-pill').waitFor({state:'hidden',timeout:90000});
 assert.match(await editing.locator('.item-body').innerText(),/^Plan: \S.*shot of the empty/i);check('Speaking while typing adds the words at the cursor, with one outline on the note');
 const count=await page.locator('.board-item').count();await page.locator('#dictate').click();await heardLive();await page.locator('.speech-cancel').click();await page.waitForTimeout(400);
 assert.equal(await page.locator('#speech-pill').isVisible(),false);assert.equal(await page.locator('.board-item').count(),count);assert.equal(await page.locator('#speech-live').isVisible(),false);check('Cancel adds nothing');
 if(!real){assert.ok(sizes.some(n=>n>16000));check('The sound sent grows while the person talks');}
 await page.keyboard.press('Escape');await saved();if(!real){broken=true;const had=await page.locator('.board-item').count();await page.locator('#dictate').click();await heardLive();await page.locator('.speech-done').click();await page.locator('#speech-pill').waitFor({state:'hidden'});assert.equal(await page.locator('.board-item').count(),had+1);check('Words already on screen are kept if the engine stops');}
 await saved();assert.deepEqual(await fs.readdir(path.join(run,'data','incoming')),[]);check('Recordings are not kept');
 assert.equal((await fetch(base+'/api/speech/start',{method:'POST'})).status,403);
 assert.deepEqual(errors,[]);console.log('Screenshots in',run);
}finally{await browser?.close();server?.kill();}
