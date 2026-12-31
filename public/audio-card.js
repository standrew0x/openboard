// A sound on the board: play, scrub and see the time without opening another app.
const clock=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'–:––';
const PLAY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke-linejoin="round"/></svg>';
const PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" stroke-width="3.2"/></svg>';
export const audioMarkup=()=>`<div class="audio-player"><button type="button" class="audio-toggle" aria-label="Play">${PLAY}</button><div class="audio-main"><div class="audio-title"></div><div class="audio-row"><input class="audio-seek" type="range" min="0" max="1000" value="0" aria-label="Position"><span class="audio-time">–:––</span></div></div><audio preload="metadata"></audio></div>`;
export function stopAudio(except){for(const other of document.querySelectorAll('.audio-player audio'))if(other!==except&&!other.paused)other.pause();}
function bind(node){
 const audio=node.querySelector('audio'),button=node.querySelector('.audio-toggle'),seek=node.querySelector('.audio-seek'),time=node.querySelector('.audio-time');
 let dragging=false;
 const paint=()=>{const d=audio.duration;if(!dragging&&Number.isFinite(d)&&d>0)seek.value=String(audio.currentTime/d*1000);seek.style.setProperty('--played',Number(seek.value)/10+'%');
  time.textContent=audio.currentTime>0||!audio.paused?clock(audio.currentTime)+' / '+clock(d):clock(d);};
 const state=()=>{const playing=!audio.paused&&!audio.ended;button.innerHTML=playing?PAUSE:PLAY;button.setAttribute('aria-label',playing?'Pause':'Play');node.classList.toggle('audio-playing',playing);paint();};
 button.onclick=()=>{if(audio.paused){stopAudio(audio);audio.play().catch(()=>node.classList.add('audio-failed'));}else audio.pause();};
 seek.oninput=()=>{dragging=true;const d=audio.duration;if(Number.isFinite(d))audio.currentTime=Number(seek.value)/1000*d;paint();};seek.onchange=()=>{dragging=false;};
 for(const event of ['play','pause','ended'])audio.addEventListener(event,state);
 for(const event of ['timeupdate','loadedmetadata','durationchange'])audio.addEventListener(event,paint);
 audio.addEventListener('error',()=>{if(audio.getAttribute('src')){node.classList.add('audio-failed');time.textContent='File unavailable';}});
}
export function renderAudio(node,item,url){
 const audio=node.querySelector('audio');if(!audio.dataset.bound){audio.dataset.bound='true';bind(node);}
 const title=node.querySelector('.audio-title');title.textContent=item.caption||'Audio';title.title=item.caption||'';
 if(audio.getAttribute('src')!==url){node.classList.remove('audio-failed');audio.src=url;}
}
