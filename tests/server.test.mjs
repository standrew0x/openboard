import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=path.join(root,'.cache',`test-server-${Date.now()}`), port=49131, viewPort=49132, base=`http://127.0.0.1:${port}`, view=`http://127.0.0.1:${viewPort}`;
let proc,key,log='',board,asset,share,cookie,backup;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
const item={id:'test-note',type:'text',x:-450,y:500,w:340,h:220,html:'<b>A bold idea</b><script>alert(1)</script><img src=x onerror=alert(1)>',color:'#e4efdf',fontSize:24};
const link={id:'test-link',type:'link',url:'https://example.com/reference?view=board#ideas',title:'A useful reference',caption:'Keep this with the project',x:60,y:75,w:360,h:220};
async function start(){proc=spawn(process.execPath,['--experimental-loader','./tests/fake-ngrok-loader.mjs','server.mjs'],{cwd:root,env:{...process.env,OPENBOARD_CREDENTIAL_DIR:path.join(data+'-credentials'),NGROK_AUTHTOKEN:'',OPENBOARD_DATA:data,OPENBOARD_PORT:String(port),OPENBOARD_VIEW_PORT:String(viewPort)},windowsHide:true,stdio:['ignore','pipe','pipe']});proc.stdout.on('data',b=>log+=b);proc.stderr.on('data',b=>log+=b);for(let i=0;i<80;i++){try{const r=await fetch(base+'/api/bootstrap');if(r.ok){key=(await r.json()).key;return;}}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error(log);}
async function stop(){if(!proc||proc.exitCode!==null)return;const done=once(proc,'exit');await fetch(base+'/api/shutdown',{method:'POST',headers:{'X-Openboard-Key':key}}).catch(()=>{});await Promise.race([done,new Promise((_,rej)=>setTimeout(()=>rej(new Error('Server did not stop')),10000).unref())]);}
async function req(url,method='GET',body,headers={}){return fetch(base+url,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key,...headers},body:body===undefined?undefined:JSON.stringify(body)});}
async function rawStatus(url,headers){return new Promise((resolve,reject)=>{const request=http.get(url,{headers},res=>{res.resume();resolve(res.statusCode);});request.on('error',reject);});}
async function upload(bytes,name,url='/api/media'){const form=new FormData();form.append('file',new Blob([bytes]),name);return fetch(base+url,{method:'POST',headers:{'X-Openboard-Key':key},body:form});}
async function zip(entries){const z=new yazl.ZipFile(),out=[];z.outputStream.on('data',x=>out.push(x));const done=once(z.outputStream,'end');for(const[name,bytes]of entries)z.addBuffer(Buffer.from(bytes),name);z.end();await done;return Buffer.concat(out);}
test('Openboard persistence, media, backup and permission boundaries',async t=>{
 await fs.mkdir(data,{recursive:true});await start();
 try{
  await t.test('rejects cross-site writes, host spoofing and missing owner key',async()=>{
   assert.equal((await fetch(base+'/api/boards',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
   assert.equal((await req('/api/boards','POST',{}, {Origin:'https://evil.example'})).status,403);
   assert.equal(await rawStatus(base+'/api/bootstrap',{Host:'evil.example'}),403);
  });
  await t.test('creates multiple boards and strips executable rich text',async()=>{
   const r=await req('/api/boards','POST',{title:'Test board',items:[item,link],camera:{x:123,y:456,z:.8}});assert.equal(r.status,201);board=await r.json();assert.equal(board.items[0].html,'<b>A bold idea</b>');
   assert.equal((await req('/api/boards','POST',{title:'Another board',items:[]})).status,201);assert.equal((await(await req('/api/boards')).json()).length,2);
  });
  await t.test('stores link cards and rejects executable, credential-bearing and malformed URLs',async()=>{
   assert.equal(board.items[1].url,link.url);assert.equal(board.items[1].title,link.title);assert.equal(board.items[1].caption,link.caption);assert.equal(board.items[1].asset,undefined);
   for(const url of ['javascript:alert(1)','data:text/html,hello','file:///C:/Windows','ftp://example.com','https://user:password@example.com','https://example.com\\@evil.example','https://exam\nple.com','not a URL','https://example.com/'+ 'x'.repeat(4096)]){
    assert.equal((await req('/api/boards/'+board.id,'PUT',{...board,items:[{...link,url}]})).status,400);
   }
   assert.deepEqual(await(await req('/api/boards/'+board.id)).json(),board);
   const unsafe=await zip([['board.json',JSON.stringify({format:'openboard',version:1,board:{title:'Unsafe link',items:[{...link,url:'javascript:alert(1)'}]},media:[]})]]);
   assert.equal((await upload(unsafe,'unsafe-link.zip','/api/restore')).status,400);
  });
  await t.test('imports a copy, preserves bytes and deduplicates media',async()=>{
   const source=path.join(data,'source.png');await fs.writeFile(source,png);const before=createHash('sha256').update(await fs.readFile(source)).digest('hex');
   let r=await upload(png,'source.png');assert.equal(r.status,201);asset=await r.json();assert.ok(asset.id.startsWith(before));assert.equal((await(await upload(png,'renamed.png')).json()).id,asset.id);assert.deepEqual(await fs.readFile(source),png);
   assert.deepEqual(Buffer.from(await(await fetch(base+'/media/'+asset.id)).arrayBuffer()),png);
   assert.equal((await upload(Buffer.from('<svg onload="alert(1)"></svg>'),'fake.png')).status,400);
  });
  await t.test('supports HTTP range reads used by video seeking',async()=>{const r=await fetch(base+'/media/'+asset.id,{headers:{Range:'bytes=0-15'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,16);assert.equal(r.headers.get('accept-ranges'),'bytes');});
  await t.test('saves positions and formatting and rejects stale revisions',async()=>{
   board.items.push({id:'image-card',type:'image',asset:asset.id,x:25,y:-120,w:400,h:280,caption:'Reference'});board.items[0].html='<p><b>Saved</b> <i>idea</i></p><ul><li>One</li></ul>';board.items[0].w=510;
   const previous=structuredClone(board);const r=await req('/api/boards/'+board.id,'PUT',board);assert.equal(r.status,200);board=await r.json();assert.equal(board.revision,2);assert.equal((await req('/api/boards/'+board.id,'PUT',previous)).status,409);
   assert.equal((await(await req('/api/boards/'+board.id+'/history')).json()).length,1);
  });
  await t.test('requires a password and protects viewer data, media and unrelated APIs',async()=>{
   assert.equal((await req('/api/shares','POST',{boardId:board.id,password:'short'})).status,400);
   const r=await req('/api/shares','POST',{boardId:board.id,password:'correct-password',remote:false});assert.equal(r.status,201);share=await r.json();
   assert.equal((await fetch(share.url+'/board')).status,401);assert.equal((await fetch(share.url+'/media/'+asset.id)).status,401);
   const wrong=await fetch(share.url+'/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'wrong'})});assert.equal(wrong.status,401);
   const unlock=await fetch(share.url+'/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'correct-password'})});assert.equal(unlock.status,200);cookie=unlock.headers.get('set-cookie').split(';')[0];assert.match(unlock.headers.get('set-cookie'),/HttpOnly/);
   assert.equal((await fetch(view+'/api/bootstrap',{headers:{Cookie:cookie}})).status,404);
   assert.equal((await fetch(view+'/api/boards',{method:'POST',headers:{Cookie:cookie}})).status,404);
   assert.equal((await fetch(share.url+'/board',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{}'})).status,404);
   assert.equal((await fetch(share.url+'/media/'+asset.id,{headers:{Cookie:cookie}})).status,200);
   assert.equal((await fetch(view+'/media/'+asset.id,{headers:{Cookie:cookie}})).status,404);
   assert.equal(await rawStatus(share.url+'/board',{Cookie:cookie,Host:'remote.ngrok-free.app'}),404);
  });
  await t.test('shares frozen snapshots and limits media to that board',async()=>{
   const shared=await(await fetch(share.url+'/board',{headers:{Cookie:cookie}})).json();assert.equal(shared.items[0].w,510);assert.equal(shared.items.find(i=>i.type==='link').url,link.url);
   board.items[0].w=600;board=await(await req('/api/boards/'+board.id,'PUT',board)).json();const still=await(await fetch(share.url+'/board',{headers:{Cookie:cookie}})).json();assert.equal(still.items[0].w,510);
   const other=await(await upload(Buffer.concat([png,Buffer.from('different')]),'other.png')).json();assert.equal((await fetch(share.url+'/media/'+other.id,{headers:{Cookie:cookie}})).status,404);
  });
  await t.test('exports all referenced media and restores without replacing originals',async()=>{
   const r=await req('/api/boards/'+board.id+'/backup');assert.equal(r.status,200);backup=Buffer.from(await r.arrayBuffer());assert.ok(backup.length>png.length);const restored=await upload(backup,'backup.openboard.zip','/api/restore');assert.equal(restored.status,201);const copy=await restored.json();assert.notEqual(copy.id,board.id);assert.deepEqual(copy.items,board.items);assert.equal(copy.title,'Test board (restored)');assert.equal((await(await req('/api/boards/'+board.id)).json()).title,'Test board');await fs.writeFile(path.join(data,'verified.openboard.zip'),backup);
  });
  await t.test('rejects unsafe archives and damaged media without adding a board',async()=>{
   const before=(await(await req('/api/boards')).json()).length;
   const bad=await zip([['unexpected.txt','bad'],['board.json','{}']]);assert.equal((await upload(bad,'bad.zip','/api/restore')).status,400);
   const damaged=await zip([['board.json',JSON.stringify({format:'openboard',version:1,board,media:[asset]})],['media/'+asset.id,'damaged']]);assert.equal((await upload(damaged,'bad-media.zip','/api/restore')).status,400);
   assert.equal((await(await req('/api/boards')).json()).length,before);
  });
  await t.test('stopping sharing revokes existing cookies and media access',async()=>{assert.equal((await req('/api/shares/'+share.id,'DELETE')).status,200);assert.equal((await fetch(share.url+'/board',{headers:{Cookie:cookie}})).status,410);assert.equal((await fetch(share.url+'/media/'+asset.id,{headers:{Cookie:cookie}})).status,410);});
  await t.test('remote setup fails clearly without a token',async()=>{if(!process.env.NGROK_AUTHTOKEN){const r=await req('/api/shares','POST',{boardId:board.id,password:'correct-password',remote:true,acceptService:true});assert.equal(r.status,400);assert.match((await r.json()).error,/token/);}});
  await t.test('restarts with identical board and media and no active shares',async()=>{
   await stop();const check=new DatabaseSync(path.join(data,'boards.sqlite'));assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');check.close();await start();const reopened=await(await req('/api/boards/'+board.id)).json();assert.deepEqual(reopened,board);assert.deepEqual(Buffer.from(await(await fetch(base+'/media/'+asset.id)).arrayBuffer()),png);assert.deepEqual(await(await req('/api/shares')).json(),[]);
  });
  await t.test('remembers credentials across restart without exposing them to viewers, backups or logs',async()=>{
   const dummy='synthetic_server_token_'+createHash('sha256').update(String(Date.now())).digest('hex');
   assert.equal((await(await req('/api/ngrok-token')).json()).saved,false);
   assert.equal((await fetch(base+'/api/ngrok-token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:dummy})})).status,403);
   assert.equal((await req('/api/ngrok-token','POST',{token:dummy},{Origin:'https://evil.example'})).status,403);
   const saved=await req('/api/ngrok-token','POST',{token:dummy});assert.equal(saved.status,200);assert.deepEqual(await saved.json(),{supported:true,saved:true,environmentAvailable:false});
   for(const method of ['GET','POST','DELETE'])assert.equal((await fetch(view+'/api/ngrok-token',{method})).status,404);
   assert.equal((await req('/api/ngrok-token','POST',{token:'invalid'})).status,400);assert.equal((await(await req('/api/ngrok-token')).json()).saved,true);
   const blob=await fs.readFile(path.join(data+'-credentials','ngrok-token.dpapi'));assert.equal(blob.includes(Buffer.from(dummy)),false);
   const zipBytes=Buffer.from(await(await req('/api/boards/'+board.id+'/backup')).arrayBuffer());
   const entries=[];await new Promise((resolve,reject)=>yauzl.fromBuffer(zipBytes,{lazyEntries:true},(error,zip)=>{
    if(error)return reject(error);zip.on('error',reject);zip.on('end',resolve);zip.on('entry',entry=>{
     entries.push(entry.fileName);zip.openReadStream(entry,(error,stream)=>{if(error)return reject(error);const chunks=[];stream.on('data',chunk=>chunks.push(chunk));stream.on('error',reject);stream.on('end',()=>{try{assert.equal(Buffer.concat(chunks).includes(Buffer.from(dummy)),false);zip.readEntry();}catch(error){reject(error);}});});
    });zip.readEntry();
   }));assert.deepEqual(entries.sort(),['board.json','media/'+asset.id].sort());
   await stop();assert.equal((await fs.readFile(path.join(data,'boards.sqlite'))).includes(Buffer.from(dummy)),false);assert.equal(log.includes(dummy),false);await start();
   const bootstrap=await(await req('/api/bootstrap')).json();assert.equal(bootstrap.ngrokToken.saved,true);assert.equal(JSON.stringify(bootstrap).includes(dummy),false);
   const preview=await(await req('/api/shares','POST',{boardId:board.id,password:'synthetic-board-password',remote:false})).json();
   const remote=await req('/api/shares','POST',{boardId:board.id,password:'synthetic-board-password',remote:true,acceptService:true});assert.equal(remote.status,201);const remoteShare=await remote.json();
   const eventPath=path.join(data,'test-tunnel-events.jsonl');let events=(await fs.readFile(eventPath,'utf8')).trim().split('\n').map(JSON.parse);assert.equal(events[0].tokenHash,createHash('sha256').update(dummy).digest('hex'));assert.equal(events[0].addr,'127.0.0.1:'+viewPort);
   assert.equal((await req('/api/ngrok-token','DELETE')).status,200);events=(await fs.readFile(eventPath,'utf8')).trim().split('\n').map(JSON.parse);assert.equal(events.at(-1).event,'close');assert.equal((await fetch(view+'/s/'+remoteShare.id+'/board')).status,410);assert.equal((await(await req('/api/ngrok-token')).json()).saved,false);assert.equal((await(await req('/api/shares')).json()).length,1);
   await assert.rejects(fs.access(path.join(data+'-credentials','ngrok-token.dpapi')),{code:'ENOENT'});await req('/api/shares/'+preview.id,'DELETE');
   await stop();await start();assert.equal((await(await req('/api/ngrok-token')).json()).saved,false);assert.equal(log.includes(dummy),false);
  });
 }finally{await stop();await fs.writeFile(path.join(data,'server.log'),log);}
});
