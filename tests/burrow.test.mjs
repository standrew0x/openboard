import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {embedSpec} from '../public/embeds.js';
import {extendItem} from '../board-model.mjs';
const root=process.cwd(), run=path.join(root,'.cache','test-burrow-'+Date.now()), port=50331;
const base='http://127.0.0.1:'+port, view='http://127.0.0.1:'+(port+1), apiBase='/integrations/burrow/v1';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
let server,key,token,log='';
const native=(route,body={},capability=token,headers={})=>fetch(base+apiBase+route,{method:'POST',
  headers:{'Content-Type':'application/json','X-Openboard-Client':'burrow',...(capability?{'X-Openboard-Capability':capability}:{}),...headers},body:JSON.stringify(body)});
const owner=async(route,method='GET',body)=>{const r=await fetch(base+route,{method,
  headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:body===undefined?undefined:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();};
test('Vimeo embed URLs keep unlisted identity and restrict providers',()=>{
  assert.equal(embedSpec('https://vimeo.com/769881316?fl=pl').provider,'Vimeo');
  assert.match(embedSpec('https://vimeo.com/123/abcdef1234').frame,/h=abcdef1234/);
  assert.match(embedSpec('https://player.vimeo.com/video/123?h=abcdef1234').frame,/h=abcdef1234/);
  for(const url of ['https://vimeo.com.evil.test/123','https://vimeo.com/channels/staffpicks','https://player.vimeo.com/video/123?h=bad!','https://vimeo.com:444/123'])assert.equal(embedSpec(url),null);
  const cleaned=extendItem({type:'link',origin:{app:'burrow',key:'source-12'},playbackRange:{start:1000,end:2000}},{type:'link'},()=>0);
  assert.deepEqual(cleaned.playbackRange,{start:1000,end:2000});
});
test('paired Burrow integration preserves media, appends atomically and limits access',async t=>{
  await fs.mkdir(run,{recursive:true});
  server=spawn(process.execPath,['server.mjs'],{cwd:root,windowsHide:true,
    env:{...process.env,NGROK_AUTHTOKEN:'',OPENBOARD_PORT:String(port),OPENBOARD_VIEW_PORT:String(port+1),
      OPENBOARD_DATA:path.join(run,'data'),OPENBOARD_CREDENTIAL_DIR:path.join(run,'credentials')},stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
  try{
    for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/bootstrap');if(r.ok){key=(await r.json()).key;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
    assert.ok(key,log);
    await t.test('requires owner-generated pairing and rejects websites and missing tokens',async()=>{
      assert.equal((await native('/boards',{},null)).status,401);
      assert.equal((await native('/pair',{code:'bad'},null)).status,403);
      const {code}=await owner('/api/burrow/pairing','POST',{});
      assert.equal((await native('/pair',{code},null,{Origin:'https://evil.test'})).status,403);
      const response=await native('/pair',{code},null);assert.equal(response.status,200);
      token=(await response.json()).token;
      assert.equal((await native('/pair',{code},null)).status,403);
      const db=new DatabaseSync(path.join(run,'data','boards.sqlite'),{readOnly:true});
      const rows=db.prepare('SELECT * FROM burrow_connections').all();assert.equal(rows.length,1);
      assert.equal(JSON.stringify(rows).includes(token),false);db.close();
    });
    const board=await owner('/api/boards','POST',{title:'Burrow incoming',items:[{id:'original',type:'text',html:'<p>Keep my work</p>',x:0,y:0,w:300,h:200}]});
    const file=path.join(run,'source.png');await fs.writeFile(file,png);
    const payload={boardId:board.id,mode:'reference',items:[{key:'lib-1',title:'Frame',path:file,note:'A frame note'}]};
    await t.test('lists board names only, without exposing owner APIs',async()=>{
      const boards=await(await native('/boards')).json();assert.equal(boards[0].title,board.title);assert.equal(boards[0].items,undefined);
      assert.equal((await native('/api/bootstrap')).status,404);
      assert.equal((await fetch(view+apiBase+'/boards',{method:'POST'})).status,404);
    });
    await t.test('links originals, prevents duplicate retries and keeps board content and geometry',async()=>{
      let r=await native('/send',payload);assert.equal(r.status,201);assert.equal((await r.json()).added,1);
      r=await native('/send',payload);assert.equal((await r.json()).duplicates,1);
      const saved=await owner('/api/boards/'+board.id);assert.equal(saved.items.length,2);
      assert.equal(saved.items[0].html,'<p>Keep my work</p>');assert.equal(saved.items[0].x,0);
      const media=saved.items[1];assert.equal(media.type,'image');assert.equal(media.caption,'Frame\nA frame note');
      const info=await owner('/api/media/'+media.asset+'/info');assert.equal(info.storage,'linked');
      assert.deepEqual(Buffer.from(await(await fetch(base+'/media/'+media.asset)).arrayBuffer()),png);
    });
    await t.test('copy mode creates an independent byte-identical asset',async()=>{
      const r=await native('/send',{...payload,mode:'copy',items:[{key:'lib-2',title:'Independent',path:file}]});assert.equal(r.status,201);
      const saved=await owner('/api/boards/'+board.id),asset=saved.items.at(-1).asset;
      assert.equal((await owner('/api/media/'+asset+'/info')).storage,'copy');
      assert.equal(createHash('sha256').update(await(await fetch(base+'/media/'+asset)).arrayBuffer().then(b=>Buffer.from(b))).digest('hex'),createHash('sha256').update(png).digest('hex'));
    });
    await t.test('keeps source links and virtual ranges, and rejects malformed batches without altering cards',async()=>{
      const r=await native('/send',{...payload,items:[{key:'lib-3',title:'Virtual range',url:'https://example.invalid/film',range:{start:1234,end:4567}}]});assert.equal(r.status,201);
      const before=await owner('/api/boards/'+board.id);assert.deepEqual(before.items.at(-1).playbackRange,{start:1234,end:4567});
      assert.equal(before.items.at(-1).url,'https://example.invalid/film');
      assert.equal((await native('/send',{...payload,items:[{key:'new-good',path:file},{key:'new-bad',url:'javascript:alert(1)'}]})).status,400);
      assert.deepEqual(await owner('/api/boards/'+board.id),before);
    });
    await t.test('appending makes stale editor saves conflict instead of losing either side',async()=>{
      const before=await owner('/api/boards/'+board.id);
      assert.equal((await native('/send',{...payload,items:[{key:'lib-4',path:file}]})).status,201);
      const r=await fetch(base+'/api/boards/'+board.id,{method:'PUT',headers:{'Content-Type':'application/json','X-Openboard-Key':key},body:JSON.stringify(before)});
      assert.equal(r.status,409);
      const saved=await owner('/api/boards/'+board.id);assert.equal(saved.items.length,before.items.length+1);assert.equal(saved.items[0].html,before.items[0].html);
    });
    await t.test('revoking access blocks further sends and leaves existing cards intact',async()=>{
      const list=await owner('/api/burrow/connections');await owner('/api/burrow/connections/'+list[0].id,'DELETE');
      assert.equal((await native('/send',payload)).status,401);assert.equal((await native('/status')).status,401);
      const saved=await owner('/api/boards/'+board.id);assert.equal(saved.items[0].html,'<p>Keep my work</p>');
    });
  }finally{
    if(server&&server.exitCode===null){const done=once(server,'exit');await owner('/api/shutdown','POST',{}).catch(()=>{});await Promise.race([done,new Promise(r=>setTimeout(r,5000))]);if(server.exitCode===null)server.kill();}
  }
});
