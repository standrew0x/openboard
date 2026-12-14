import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const resolveService=createRequire(import.meta.url)('../desktop/startup.cjs');
const json=(value,status=200)=>({ok:status<400,status,json:async()=>value});
const run=path.resolve('.cache','test-startup-'+Date.now());await fs.mkdir(run,{recursive:true});
test('Current services are reused without prompting or shutting down',async()=>{
 let prompts=0;const r=await resolveService({origin:'http://127.0.0.1:50531',version:'1.10.0',fetchImpl:async()=>json({app:'openboard-local',version:'1.10.0'}),confirmRestart:async()=>{prompts++;},validateDataPath:()=>{}});assert.equal(r.running.version,'1.10.0');assert.equal(prompts,0);
});
test('A port owned by another app is never stopped',async()=>{
 let writes=0;await assert.rejects(resolveService({origin:'http://127.0.0.1:50531',version:'1.10.0',fetchImpl:async(_u,o)=>{if(o?.method)writes++;return json({app:'unrelated-app'});}}),/Another application/);assert.equal(writes,0);
});
test('Cancel leaves an older service, active sharing and library untouched',async()=>{
 let stops=0,sharesSeen;await assert.rejects(resolveService({origin:'http://127.0.0.1:50531',version:'1.10.0',fetchImpl:async(u,o)=>{if(u.endsWith('/health'))return json({app:'openboard-local',version:'1.6.0'});if(u.endsWith('/bootstrap'))return json({key:'synthetic-key',dataPath:run});if(u.endsWith('/shares'))return json([{},{}]);if(o?.method)stops++;},validateDataPath:p=>assert.equal(p,run),confirmRestart:async({activeShares})=>{sharesSeen=activeShares;return false;}}),{code:'OPENBOARD_START_CANCELED'});assert.equal(stops,0);assert.equal(sharesSeen,2);
});
test('Unavailable library aborts before prompting or stopping the service',async()=>{
 let prompts=0;await assert.rejects(resolveService({origin:'http://127.0.0.1:50531',version:'1.10.0',fetchImpl:async u=>json(u.endsWith('/health')?{app:'openboard-local',version:'1.6.0'}:{key:'synthetic-key',dataPath:run}),validateDataPath:()=>{throw Error('Library unavailable');},confirmRestart:async()=>{prompts++;return true;}}),/Library unavailable/);assert.equal(prompts,0);
});
test('Failure to stop the old service never force-kills it',async()=>{
 await assert.rejects(resolveService({origin:'http://127.0.0.1:50531',version:'1.10.0',fetchImpl:async u=>u.endsWith('/health')?json({app:'openboard-local',version:'1.6.0'}):u.endsWith('/bootstrap')?json({key:'synthetic-key',dataPath:run}):u.endsWith('/shares')?json([]):json({},500),validateDataPath:()=>{},confirmRestart:async()=>true}),/could not stop/);
});
test('Graceful restart preserves saved boards and media and revokes the old snapshot',async()=>{
 const base='http://127.0.0.1:50531',data=path.join(run,'library');let server,key;
 const api=async(route,method='GET',body)=>{const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();};
 async function start(){server=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:'50531',OPENBOARD_VIEW_PORT:'50532',OPENBOARD_DATA:data,OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},windowsHide:true,stdio:'ignore'});for(let i=0;i<100;i++){try{key=(await api('/api/bootstrap')).key;return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Test service did not start.');}
 try{
  await start();const b=await api('/api/boards','POST',{title:'Startup recovery',items:[]}),id=b.id;const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');const form=new FormData();form.append('file',new Blob([image]),'original.png');const upload=await fetch(base+'/api/media',{method:'POST',headers:{'X-Openboard-Key':key},body:form});assert.ok(upload.ok);const asset=await upload.json();b.items=[{id:'keep',type:'text',x:123,y:234,w:300,h:220,html:'<b>Keep every saved detail</b>'},{id:'image',type:'image',asset:asset.id,x:500,y:234,w:300,h:220}];const saved=await api('/api/boards/'+id,'PUT',b);
  const share=await api('/api/shares','POST',{boardId:id,password:'Startup-test-password'});const closed=once(server,'exit');let warnedShares;
  const result=await resolveService({origin:base,version:'next-version',validateDataPath:p=>assert.equal(p,data),confirmRestart:async({activeShares})=>{warnedShares=activeShares;return true;}});await closed;assert.equal(warnedShares,1);assert.equal(result.dataPath,data);assert.equal(result.running,null);
  await start();assert.deepEqual(await api('/api/boards/'+id),saved);assert.deepEqual(await fs.readFile(path.join(data,'media',asset.id)),image);assert.deepEqual(await api('/api/shares'),[]);assert.equal((await fetch(share.url+'/board')).status,410);
  await fs.writeFile(path.join(run,'report.json'),JSON.stringify({status:'passed',boardSavedAndReopened:true,oldShareRevoked:true,libraryPathPreserved:true},null,2));console.log('Startup integration evidence:',run);
 }finally{if(server?.exitCode===null){const stopped=once(server,'exit');await api('/api/shutdown','POST').catch(()=>server.kill());await stopped;}}
});

test('Restart waits for the older viewer listener after the owner listener has closed',async()=>{
 let stopped=false,probes=0;
 const result=await resolveService({origin:'http://127.0.0.1:50531',version:'1.11.0',fetchImpl:async u=>{
  if(u.endsWith('/health'))return stopped?json({},503):json({app:'openboard-local',version:'1.10.0'});
  if(u.endsWith('/bootstrap'))return json({key:'synthetic-key',dataPath:run});
  if(u.endsWith('/shares'))return json([]);
  stopped=true;return json({});
 },viewerListening:async()=>++probes<4,confirmRestart:async()=>true,validateDataPath:()=>{},wait:async()=>{}});
 assert.equal(probes,4);assert.equal(result.dataPath,run);assert.equal(result.running,null);
});
