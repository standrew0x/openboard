// Speak instead of typing. Words appear while the person talks: the local Openboard service hears the newest sound
// again and again, and finishes each sentence at a pause. Sound stays in memory on this computer and is discarded.
const LIMIT=10*60;
const MIC='M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6';
const RATE=16000;
export function initSpeech(c){
 const {$,state,viewing,api,toast,modal,head,escape,remember,render,change,pasteText,centerPoint,features}=c,trigger=$('dictate');
 trigger.querySelector('.command-icon').innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${MIC}"/></svg>`;
 if(viewing)return{busy:()=>false};
 const pill=document.createElement('div');pill.id='speech-pill';pill.hidden=true;pill.setAttribute('role','group');pill.setAttribute('aria-label','Voice typing');
 pill.innerHTML='<span class="speech-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="speech-text" role="status"></span><button type="button" class="speech-cancel">Cancel</button><button type="button" class="speech-done">Done</button>';
 const live=document.createElement('div');live.id='speech-live';live.hidden=true;live.setAttribute('aria-label','Your words so far');live.innerHTML='<p><span class="settled"></span> <span class="open"></span></p>';
 $('workspace').append(live,pill);const settled=live.querySelector('.settled'),open=live.querySelector('.open');
 const showWords=(a,b)=>{if(settled.textContent===a&&open.textContent===b)return;settled.textContent=a;open.textContent=b;live.hidden=!a&&!b;live.scrollTop=live.scrollHeight;};
 const text=pill.querySelector('.speech-text'),done=pill.querySelector('.speech-done'),cancel=pill.querySelector('.speech-cancel'),bars=[...pill.querySelectorAll('.speech-bars i')];
 // Pressing these must not take the cursor out of the note being written.
 for(const control of [trigger,done,cancel])control.addEventListener('pointerdown',e=>e.preventDefault());
 let session=null;
 const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
 const caret=()=>{const s=getSelection(),body=state.editing&&$('world').querySelector(`[data-id="${state.editing}"] .item-body`);return body&&s.rangeCount&&body.contains(s.anchorNode)?s.getRangeAt(0).cloneRange():null;};
 function close(current){
  clearInterval(current.tick);cancelAnimationFrame(current.frame);for(const track of current.stream?.getTracks()||[])track.stop();current.audio?.close().catch(()=>{});current.closed=true;
  if(session===current){session=null;pill.hidden=true;showWords('','');pill.classList.remove('working');trigger.setAttribute('aria-pressed','false');trigger.classList.remove('active');}
 }
 async function begin(){
  if(session){finish();return;}
  if(!state.board||state.presentationActive)return;
  const current=session={board:state.board.id,note:state.editing||null,range:caret(),sound:[],received:0,length:0,used:0,settled:'',open:'',silence:0,cancelled:false};
  trigger.setAttribute('aria-pressed','true');trigger.classList.add('active');pill.hidden=false;done.disabled=true;text.textContent='Starting the microphone…';
  try{
   const {available}=await api('/api/speech');
   if(!available)throw Error('Speech to text is not set up on this computer. In any note you can press Windows + H to dictate instead.');
   const ready=warm();
   try{current.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}
   catch(error){throw Error(error.name==='NotFoundError'?'No microphone was found. Connect one, then try again.':'Openboard could not use the microphone. In Windows Settings, open Privacy & security, then Microphone, and turn on access for desktop apps.');}
   if(current.cancelled){close(current);return;}
   const audio=current.audio=new AudioContext({sampleRate:RATE}),meter=audio.createAnalyser(),sound=audio.createMediaStreamSource(current.stream);meter.fftSize=64;sound.connect(meter);const levels=new Uint8Array(meter.frequencyBinCount);
   await audio.audioWorklet.addModule('/static/live-speech-capture.js');if(current.cancelled){close(current);return;}
   const capture=current.capture=new AudioWorkletNode(audio,'openboard-capture');sound.connect(capture).connect(audio.destination);
   capture.port.onmessage=({data})=>{current.sound.push(data.samples);current.length+=data.samples.length;current.received+=data.samples.length;if(data.last)current.flushed?.();};
   current.stream.getAudioTracks()[0].addEventListener('ended',()=>{if(session===current)finish();});
   const started=performance.now(),paint=()=>{const seconds=(performance.now()-started)/1000;text.textContent='Listening '+clock(seconds);if(seconds>=LIMIT)finish();};paint();current.tick=setInterval(paint,250);done.disabled=false;
   const draw=()=>{meter.getByteFrequencyData(levels);bars.forEach((bar,i)=>{bar.style.transform=`scaleY(${Math.max(.18,levels[1+i*3]/255)})`;});current.frame=requestAnimationFrame(draw);};draw();
   const note=setTimeout(()=>{if(session===current&&!current.finishing&&!current.settled&&!current.open)showWords('','Getting ready. You can keep talking, nothing is lost.');},700);
   ready.then(()=>{clearTimeout(note);if(session===current&&!current.settled&&!current.open)showWords('','');});
   current.listening=listen(current);
  }catch(error){close(current);if(!current.cancelled)toast(error.message,9000);}
 }
 // Loading takes a few seconds, so it begins as soon as the button is approached. Sound recorded meanwhile is kept.
 function warm(){return api('/api/speech/start',{method:'POST',body:'{}'}).then(()=>true,()=>false);}
 // The sound not yet finished, as 16-bit samples.
 function pending(current){
  const out=new Int16Array(current.length-current.used);let at=-current.used;
  for(const piece of current.sound){if(at+piece.length>0)for(let i=Math.max(0,-at);i<piece.length;i++)out[at+i]=Math.max(-1,Math.min(1,piece[i]))*32767;at+=piece.length;}
  return out;
 }
 async function hear(current,last=false){
  const sent=pending(current),result=await api('/api/speech'+(last?'?done=1':''),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:sent});
  if(result.settled){current.settled+=(current.settled?(current.silence>RATE*1.5?'\n':' '):'')+result.settled;current.silence=0;}else current.silence+=result.used;
  current.used+=result.used;current.open=result.open;
  // Finished sound is dropped.
  while(current.sound.length&&current.sound[0].length<=current.used){const gone=current.sound.shift().length;current.used-=gone;current.length-=gone;}
  if(session===current)showWords(current.settled,current.open);
 }
 async function listen(current){
  let heard=0;const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  while(!current.finishing&&!current.closed){
   if(current.length-current.used<RATE*.6||current.received-heard<RATE*.3){await wait(80);continue;}
   heard=current.received;try{await hear(current);}catch{await wait(1000);}
  }
 }
 async function finish(){
  const current=session;if(!current?.listening||current.finishing)return;current.finishing=true;
  clearInterval(current.tick);cancelAnimationFrame(current.frame);pill.classList.add('working');done.disabled=true;text.textContent='Finishing…';
  try{
   await new Promise(resolve=>{current.flushed=resolve;setTimeout(resolve,1000);current.capture.port.postMessage('flush');});
   for(const track of current.stream.getTracks())track.stop();
   await current.listening;
   // Words already on screen are kept even if the last part cannot be finished.
   try{if(!current.cancelled)await hear(current,true);}catch(error){if(!current.settled&&!current.open)throw error;current.settled=[current.settled,current.open].filter(Boolean).join(' ');toast('The last few words may be missing or wrong. '+error.message,9000);}
   if(current.cancelled)return;
   const words=current.settled.trim();if(!words)toast('No speech was heard. Check that the right microphone is on, then try again.',7000);else place(current,words);
  }catch(error){if(!current.cancelled)toast(error.message,9000);}finally{close(current);}
 }
 // A new spoken note lands in open space instead of on top of another card.
 function freeSpot(){const p=centerPoint(),hit=y=>state.board.items.find(i=>i.x<p.x+175&&i.x+i.w>p.x-175&&i.y<y+130&&i.y+i.h>y-130);for(let tries=0,card;tries<200&&(card=hit(p.y));tries++)p.y=card.y+card.h+134;return p;}
 function place(current,words){
  // Words are never dropped: if the board has changed, they are shown for copying.
  if(state.board?.id!==current.board||state.presentationActive||$('dialog').open&&!current.note){keep(words);return;}
  const item=current.note&&state.board.items.find(i=>i.id===current.note&&i.type==='text');
  if(!item||features.locked(item)){if($('dialog').open){keep(words);return;}pasteText(words,freeSpot());return;}
  const body=$('world').querySelector(`[data-id="${item.id}"] .item-body`);
  if(state.editing===item.id&&body){
   const live=caret()||current.range;body.focus();
   if(live&&body.contains(live.startContainer)){const s=getSelection();s.removeAllRanges();s.addRange(live);
    const before=live.cloneRange();before.selectNodeContents(body);before.setEnd(live.startContainer,live.startOffset);if(/\S$/.test(before.toString()))words=' '+words;}
   document.execCommand('insertText',false,words);return;
  }
  remember();item.html+=words.split('\n').map(line=>'<div>'+escape(line)+'</div>').join('');render();change();
 }
 function keep(words){const show=()=>{modal(`${head('Your spoken words')}<p>The board changed while you were speaking. Copy the text and paste it where you want it.</p><textarea id="spoken-words" rows="7"></textarea><div class="actions"><button data-close>Close</button></div>`);$('spoken-words').value=words;$('spoken-words').select();};if($('dialog').open)$('dialog').addEventListener('close',()=>setTimeout(show,0),{once:true});else show();}
 trigger.onclick=begin;done.onclick=finish;cancel.onclick=()=>{const current=session;if(!current)return;current.cancelled=true;close(current);};
 let near=null;trigger.addEventListener('pointerenter',()=>{near=setTimeout(()=>{if(!session)warm();},200);});trigger.addEventListener('pointerleave',()=>clearTimeout(near));
 return {busy:()=>!!session};
}
