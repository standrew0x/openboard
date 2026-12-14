// A still is a deliberate, independently stored derivative of a local video.
export function frameSize(videoWidth,videoHeight,maxSide=4096){
 if(!Number.isFinite(videoWidth)||!Number.isFinite(videoHeight)||videoWidth<=0||videoHeight<=0)throw Error('The video frame is not ready.');
 const scale=Math.min(1,maxSide/Math.max(videoWidth,videoHeight));
 return{width:Math.max(1,Math.round(videoWidth*scale)),height:Math.max(1,Math.round(videoHeight*scale))};
}
export function frameTimeLabel(ms){
 const m=Math.max(0,Math.round(ms)),hours=Math.floor(m/3600000),minutes=Math.floor(m/60000)%60,seconds=Math.floor(m/1000)%60,millis=m%1000;
 return(hours?hours+':':'')+String(minutes).padStart(2,'0')+':'+String(seconds).padStart(2,'0')+'.'+String(millis).padStart(3,'0');
}
export async function captureVideoFrame(video){
 if(!video||video.readyState<2||video.seeking)throw Error('Wait for the video to finish loading or seeking before saving a still.');
 video.pause();const {width,height}=frameSize(video.videoWidth,video.videoHeight),timeMs=Math.max(0,Math.round(video.currentTime*1000));
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{alpha:false});ctx.drawImage(video,0,0,width,height);
 const blob=await new Promise((resolve,reject)=>{try{canvas.toBlob(b=>b?resolve(b):reject(Error('Could not encode this video frame.')),'image/png');}catch(error){reject(error);}});
 return{blob,width,height,timeMs};
}
export function frameFileName(source,timeMs){
 const name=String(source||'Video').replace(/\.[a-z0-9]{1,5}$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,140)||'Video';
 return name+' - Still '+frameTimeLabel(timeMs).replace(/[:.]/g,'-')+'.png';
}