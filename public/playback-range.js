export function applyVideoRange(video, range) {
  const key=range?`${range.start}:${range.end}`:'';if(video.dataset.openboardRange===key)return;
  video.dataset.openboardRange=key;video._openboardRange=range?{start:range.start/1000,end:range.end/1000}:null;
  if(!video._openboardRangeListeners){video._openboardRangeListeners=true;
   video.addEventListener('loadedmetadata',()=>{const r=video._openboardRange;if(r)video.currentTime=r.start;});
   video.addEventListener('play',()=>{const r=video._openboardRange;if(r&&(video.currentTime<r.start||video.currentTime>=r.end-.02))video.currentTime=r.start;});
   video.addEventListener('timeupdate',()=>{const r=video._openboardRange;if(!r)return;if(video.currentTime>=r.end){video.pause();video.currentTime=Math.max(r.start,r.end-.03);}else if(video.currentTime<r.start-.1)video.currentTime=r.start;});
  }
  if(video.readyState>=1&&video._openboardRange){const r=video._openboardRange;if(video.currentTime<r.start||video.currentTime>=r.end)video.currentTime=r.start;}
}
export function applyVimeoRange(frame, range) {
  if (!range) return () => {};
  const origin = 'https://player.vimeo.com';
  const send = (method, value) => frame.contentWindow?.postMessage({ method, ...(value === undefined ? {} : { value }) }, origin);
  let started = false;
  const message = (event) => {
    if (!frame.isConnected) { dispose(); return; }
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    let data; try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
    if (data?.event === 'ready' || data?.method === 'ping') {
      send('addEventListener','timeupdate'); send('addEventListener','play');
      if (!started) { started = true; send('setCurrentTime', range.start / 1000); }
    }
    if (data?.event === 'play' && data.data?.seconds >= range.end / 1000 - .02) send('setCurrentTime',range.start / 1000);
    if (data?.event === 'timeupdate') {
      if (data.data?.seconds >= range.end / 1000) send('pause');
      else if (data.data?.seconds < range.start / 1000 - .1) send('setCurrentTime',range.start / 1000);
    }
  };
  const dispose = () => window.removeEventListener('message', message);
  window.addEventListener('message', message);
  frame.addEventListener('load', () => send('ping'), { once:true });
  return dispose;
}
