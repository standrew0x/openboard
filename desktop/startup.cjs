// The window may be closed while a previous version's local service stays alive.
module.exports=async function resolveService({origin,version,confirmRestart,validateDataPath,fetchImpl=fetch,viewerListening=async()=>false,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
 const health=async()=>{try{const r=await fetchImpl(origin+'/api/health',{signal:AbortSignal.timeout(1000)});return r.ok?await r.json():null;}catch{return null;}};
 const running=await health();
 if(running&&running.app!=='openboard-local')throw Error('Another application is using Openboard’s local port. Close it and try again.');
 if(!running||running.version===version)return {running};
 const response=await fetchImpl(origin+'/api/bootstrap',{signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('The earlier Openboard service could not be reached. Restart Windows, then open Openboard again.');
 const info=await response.json();
 if(typeof info.key!=='string'||typeof info.dataPath!=='string')throw Error('The earlier Openboard service did not provide its library location.');
 validateDataPath(info.dataPath);
 let activeShares=null;try{const r=await fetchImpl(origin+'/api/shares',{signal:AbortSignal.timeout(2000)});if(r.ok){const list=await r.json();if(Array.isArray(list))activeShares=list.length;}}catch{}
 if(!await confirmRestart({activeShares}))throw Object.assign(Error('Startup canceled.'),{code:'OPENBOARD_START_CANCELED'});
 const stopped=await fetchImpl(origin+'/api/shutdown',{method:'POST',headers:{'X-Openboard-Key':info.key},signal:AbortSignal.timeout(5000)});
 if(!stopped.ok)throw Error('The earlier Openboard service could not stop. Restart Windows, then open Openboard again.');
 for(let n=0;n<150;n++){
  await wait(100);const current=await health();
  if(!current){if(!await viewerListening())return {running:null,dataPath:info.dataPath};continue;}
  if(current.app!=='openboard-local')throw Error('Another application took Openboard’s local port. Close it and try again.');
 }
 throw Error('The earlier Openboard service is taking too long to stop. Wait a moment and open Openboard again.');
};
