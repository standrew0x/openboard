import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readDatabase} from '../burrow-library.mjs';
import {burrowLibrary,identity,hashOf} from './burrow-fixture.mjs';
const run=path.join(process.cwd(),'.cache','test-burrow-library-'+Date.now()),port=50341,base='http://127.0.0.1:'+port,view='http://127.0.0.1:'+(port+1);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const webp=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBPVP8 ')]);
let server,key,token,log='';
const native=(route,body={},headers={})=>fetch(base+'/integrations/burrow/v1'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Openboard-Client':'burrow',...(token?{'X-Openboard-Capability':token}:{}),...headers},body:JSON.stringify(body)});
const call=(route,method='GET',body,headers={})=>fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Openboard-Key':key,...headers},body:body===undefined?undefined:JSON.stringify(body)});
const owner=async(...args)=>{const r=await call(...args);assert.ok(r.ok,args[0]+' '+await r.clone().text());return r.json();};
const lib='/api/burrow/library',find=(params={})=>owner(lib+'/references?'+new URLSearchParams(params));
const fingerprint=async dir=>{const out={};for(const e of await fs.readdir(dir,{recursive:true,withFileTypes:true}))if(e.isFile()){const f=path.join(e.parentPath,e.name);out[path.relative(dir,f)]=createHash('sha256').update(await fs.readFile(f)).digest('hex')+(await fs.stat(f)).mtimeMs;}return out;};
const pair=async()=>{const {code}=await owner('/api/burrow/pairing','POST',{});token='';const r=await native('/pair',{code});token=(await r.json()).token;};
test('Openboard browses a paired Burrow library without changing it',async t=>{
 const root=path.join(run,'Burrow lib # 100% é'),exe=path.join(run,'app','burrow.exe'),original=path.join(run,'original.png');
 await fs.mkdir(path.dirname(exe),{recursive:true});await fs.writeFile(exe,'not run');await fs.writeFile(original,png);
 const refs=[
  {id:1,name:'Blue poster',note:'Loud 50% type',path:original},
  {id:2,name:'Copied frame',blob:png},
  {id:3,name:'Launch film',kind:'video',state:'linked',source:'https://vimeo.com/769881316',duration:9000},
  {id:4,name:'Launch film clip',kind:'video',state:'linked',source:'https://vimeo.com/769881316',clip:[1234,4567]},
  {id:5,name:'Moved away',path:path.join(run,'gone.png')},
  {id:6,name:null,state:'linked',remote:'https://cdn.example.com/a/direct.mp4',kind:'video'},
  ...Array.from({length:80},(_,i)=>({id:100+i,name:'Bulk '+i,blob:null,at:-i-1}))];
 let writer=await burrowLibrary(root,{refs,boards:[{id:7,name:'Title Cards',items:[1,3]},{id:8,name:'Empty',items:[]}],thumb:webp});
 await fs.writeFile(path.join(root,'x_session.json'),'{"auth_token":"SECRET-SESSION"}');
 server=spawn(process.execPath,['server.mjs'],{windowsHide:true,env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:String(port),OPENBOARD_VIEW_PORT:String(port+1),OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 try{
  for(let i=0;i<100&&!key;i++){try{key=(await(await fetch(base+'/api/bootstrap')).json()).key;}catch{await new Promise(r=>setTimeout(r,100));}}assert.ok(key,log);
  await t.test('says what is missing before pairing, and for a Burrow that has not shared its library',async()=>{
   assert.equal((await owner(lib)).state,'unpaired');assert.equal((await call(lib+'/references')).status,409);
   await pair();const state=await owner(lib);assert.equal(state.state,'waiting');assert.match(state.detail,/Open Burrow 0\.16/);
   assert.deepEqual(await owner('/api/burrow/open','POST',{}),{exe:null,args:[]});
  });
  await t.test('only a paired Burrow can say where its library is, and only a real local one',async()=>{
   const good={root,identity,exe};
   assert.equal((await native('/library',good,{'X-Openboard-Capability':'0'.repeat(64)})).status,401);
   assert.equal((await native('/library',good,{Origin:'https://evil.test'})).status,403);
   for(const bad of [{...good,root:'\\\\server\\share'},{...good,root:'//server/share'},{...good,root:'relative'},{...good,root:run},{...good,root:5},{...good,identity:'x'},{...good,exe:'C:\\Windows\\System32\\cmd.exe'},{...good,exe:'\\\\server\\burrow.exe'},{}])assert.equal((await native('/library',bad)).status,400,JSON.stringify(bad));
   assert.equal((await owner(lib)).state,'waiting');
   assert.equal((await native('/library',good)).status,200);
   const state=await owner(lib);assert.equal(state.state,'ready');assert.equal(state.count,86);assert.deepEqual(state.boards,[{id:7,name:'Title Cards',count:2},{id:8,name:'Empty',count:0}]);
  });
  await t.test('needs the owner key, and is unavailable to websites, shared viewers and Burrow itself',async()=>{
   const thumb=lib+'/thumbs/'+hashOf('ref1');
   for(const route of [lib,lib+'/references',thumb]){
    assert.equal((await fetch(base+route)).status,403,route);assert.equal((await call(route,'GET',undefined,{'X-Openboard-Key':'0'.repeat(64)})).status,403,route);
    assert.equal((await call(route,'GET',undefined,{Origin:'https://evil.test'})).status,403,route);
    assert.equal((await fetch(view+route,{headers:{'X-Openboard-Key':key}})).status,404,route);
   }
   for(const route of [lib+'/resolve','/api/burrow/open']){assert.equal((await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"ids":[1]}'})).status,403);assert.equal((await fetch(view+route,{method:'POST',headers:{'X-Openboard-Key':key}})).status,404);}
   for(const route of ['/references','/resolve','/thumbs/'+hashOf('ref1')])assert.equal((await native(route)).status,404);
  });
  await t.test('searches names, notes, sources and boards, and loads in pages',async()=>{
   const names=async p=>(await find(p)).items.map(i=>i.id);
   const first=await find();assert.equal(first.total,86);assert.equal(first.items.length,60);assert.equal(first.next,60);
   const rest=await find({offset:60});assert.equal(rest.items.length,26);assert.equal(rest.next,null);assert.equal(new Set([...first.items,...rest.items].map(i=>i.id)).size,86);
   assert.deepEqual(await names({q:'BLUE'}),[1]);assert.deepEqual(await names({q:'50%'}),[1]);assert.deepEqual(await names({q:'5_'}),[]);
   assert.deepEqual(await names({q:'vimeo.com clip'}),[4]);assert.deepEqual(await names({q:'title cards'}),[3,1]);
   assert.deepEqual(await names({board:7}),[3,1]);assert.deepEqual(await names({board:7,q:'film'}),[3]);assert.deepEqual(await names({board:8}),[]);
   assert.deepEqual(await names({q:"' OR 1=1 --"}),[]);assert.equal((await find({board:'7 OR 1=1'})).total,86);
   const [clip]=(await find({q:'film clip'})).items;assert.equal(clip.duration,3333);assert.equal(clip.clip,true);assert.equal(clip.source,'vimeo.com');assert.equal(clip.key,identity+'-4');
  });
  await t.test('never returns file paths, the X session or anything outside the thumbnail folder',async()=>{
   const text=JSON.stringify([await owner(lib),await find(),await find({q:'poster'})]);
   for(const secret of ['original.png','SECRET','x_session',JSON.stringify(root).slice(1,-1)])assert.equal(text.includes(secret),false,secret);
   const good=await call(lib+'/thumbs/'+hashOf('ref1'));assert.equal(good.status,200);assert.equal(good.headers.get('content-type'),'image/webp');assert.equal(good.headers.get('cross-origin-resource-policy'),'same-origin');
   for(const bad of ['x_session.json','..%2F..%2Fx_session.json','..%5C..%5Cburrow.db',hashOf('nothing'),hashOf('ref1').toUpperCase()])assert.equal((await call(lib+'/thumbs/'+bad)).status,404,bad);
   const hash=hashOf('ref100'),file=path.join(root,'thumbs',hash.slice(0,2),hash.slice(2,4),hash+'.webp');await fs.writeFile(file,'{"not":"a picture"}');assert.equal((await call(lib+'/thumbs/'+hash)).status,404);
  });
  let cards;
  await t.test('turns references into the same cards that Burrow sends',async()=>{
   const board=await owner('/api/boards','POST',{title:'Sent',items:[]});
   const sent=await(await native('/send',{boardId:board.id,mode:'reference',items:[{key:identity+'-1',title:'Blue poster',note:'Loud 50% type',path:original},{key:identity+'-6',title:null,note:null,url:'https://cdn.example.com/a/direct.mp4'}]})).json();assert.equal(sent.added,2);
   cards=(await owner(lib+'/resolve','POST',{ids:[1,6]})).cards;const saved=await owner('/api/boards/'+board.id);
   const same=['type','asset','caption','url','title','origin','playbackRange'];
   for(const [i,{card}] of cards.entries())for(const field of same)assert.deepEqual(card[field],saved.items[i][field],field);
   assert.equal(cards[1].card.preview.kind,saved.items[1].preview.kind);assert.equal(cards[0].width,320);
   assert.equal((await owner('/api/media/'+cards[0].card.asset+'/info')).storage,'linked');
   const copy=(await owner(lib+'/resolve','POST',{ids:[2],mode:'copy'})).cards[0].card;assert.equal((await owner('/api/media/'+copy.asset+'/info')).storage,'copy');
   const clip=(await owner(lib+'/resolve','POST',{ids:[4]})).cards[0].card;assert.deepEqual(clip.playbackRange,{start:1234,end:4567});assert.equal(clip.url,'https://vimeo.com/769881316');assert.match(clip.caption,/Clip 1\.234/);
  });
  await t.test('explains missing files and references, and refuses malformed requests',async()=>{
   const no=async(ids,status)=>{const r=await call(lib+'/resolve','POST',{ids});assert.equal(r.status,status,JSON.stringify(ids));return(await r.json()).error;};
   assert.match(await no([5],404),/original file could not be found/);assert.match(await no([999],404),/no longer in Burrow/);
   for(const ids of [[],['1'],[0],[-1],[1.5],'1',null,Array(101).fill(1)])await no(ids,400);
  });
  await t.test('Show in Burrow accepts only this library’s existing references',async()=>{
   assert.deepEqual(await owner('/api/burrow/open','POST',{key:identity+'-1'}),{exe,args:['--show-reference='+identity+'-1']});
   const no=async(value,status,message)=>{const r=await call('/api/burrow/open','POST',{key:value});assert.equal(r.status,status,String(value));assert.match((await r.json()).error,message);};
   await no(identity+'-999',404,/deleted from Burrow/);await no('c2'.repeat(32)+'-1',409,/different Burrow library/);
   for(const bad of ['',null,5,'1',identity,identity+'-1 --flag',identity+'-01',identity+'-1\n','--help'])await no(bad,400,/no Burrow reference/);
   await fs.rename(exe,exe+'.away');await no(identity+'-1',404,/couldn’t find Burrow/);assert.equal((await owner('/api/burrow/open','POST',{})).exe,null);await fs.rename(exe+'.away',exe);
  });
  await t.test('shared snapshots do not say which cards came from Burrow',async()=>{
   const board=await owner('/api/boards','POST',{title:'Shared',items:[{...cards[0].card,id:'one',x:0,y:0,w:300,h:200}]});assert.equal(board.items[0].origin.key,identity+'-1');
   const password='a-long-password',share=await owner('/api/shares','POST',{boardId:board.id,password});
   const unlock=await fetch(share.url+'/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})}),cookie=unlock.headers.get('set-cookie').split(';')[0];
   const text=await(await fetch(share.url+'/board',{headers:{Cookie:cookie}})).text();assert.equal(JSON.parse(text).items.length,1);assert.equal(text.includes(identity),false);
   assert.equal((await owner('/api/boards/'+board.id)).items[0].origin.key,identity+'-1');
  });
  await t.test('sees changes while Burrow is open and works after it closes, leaving the folder untouched',async()=>{
   writer.exec("UPDATE assets SET original_name='Renamed poster' WHERE id=1");assert.equal((await find({q:'renamed'})).total,1);
   writer.close();const before=await fingerprint(root);assert.ok(!('burrow.db-wal' in before));
   assert.equal((await find({q:'renamed'})).total,1);await owner(lib);await owner(lib+'/resolve','POST',{ids:[1,2]});await call(lib+'/thumbs/'+hashOf('ref1'));await owner('/api/burrow/open','POST',{key:identity+'-1'});
   assert.deepEqual(await fingerprint(root),before);
   assert.throws(()=>readDatabase(root,db=>db.exec('DELETE FROM assets')));assert.deepEqual(await fingerprint(root),before);
  });
  await t.test('explains an unreachable library and one from an unknown version',async()=>{
   await fs.rename(root,root+' away');assert.equal((await owner(lib)).state,'missing');assert.equal((await call(lib+'/references')).status,503);await fs.rename(root+' away',root);
   const {DatabaseSync}=await import('node:sqlite');writer=new DatabaseSync(path.join(root,'burrow.db'));writer.exec('ALTER TABLE assets RENAME TO things');writer.close();
   const state=await owner(lib);assert.equal(state.state,'outdated');assert.match(state.detail,/Update both apps/);
   writer=new DatabaseSync(path.join(root,'burrow.db'));writer.exec('ALTER TABLE things RENAME TO assets');writer.close();assert.equal((await owner(lib)).state,'ready');
  });
  await t.test('disconnecting ends access at once',async()=>{
   const [connection]=await owner('/api/burrow/connections');await owner('/api/burrow/connections/'+connection.id,'DELETE');
   assert.equal((await owner(lib)).state,'unpaired');assert.equal((await call(lib+'/thumbs/'+hashOf('ref1'))).status,409);assert.equal((await native('/library',{root,identity,exe})).status,401);
   await pair();assert.equal((await owner(lib)).state,'waiting');
  });
 }finally{if(server.exitCode===null){const done=once(server,'exit');await call('/api/shutdown','POST',{}).catch(()=>{});await Promise.race([done,new Promise(r=>setTimeout(r,5000))]);if(server.exitCode===null)server.kill();}}
});
