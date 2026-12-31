import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {findSpeechSetup,createSpeech} from '../speech.mjs';

function fixture(){
 const run=path.resolve('.cache','test-speech-'+Date.now()+'-'+Math.random().toString(16).slice(2)),put=file=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'x');return file;};
 return {run,put,home:path.join(run,'home'),local:path.join(run,'local'),dataPath:path.join(run,'work/apps/openboard/data')};
}
test('Speech setup is found beside the library, and the newest Python is tried first',()=>{
 const f=fixture();
 f.put(path.join(f.home,'.cache/huggingface/hub/models--Systran--faster-whisper-small.en/snapshots/abc/model.bin'));
 f.put(path.join(f.run,'work/.tools/transcription-python/faster_whisper/__init__.py'));
 for(const v of ['Python311','Python312'])f.put(path.join(f.local,'Programs/Python',v,'python.exe'));
 const found=findSpeechSetup({...f,env:{}});
 assert.ok(found.small.endsWith(path.join('snapshots','abc')));assert.equal(found.large,'');assert.equal(found.cuda,'');assert.equal(found.packages,path.join(f.run,'work','.tools','transcription-python'));
 assert.deepEqual(found.pythons.map(p=>path.basename(path.dirname(p))),['Python312','Python311']);
});
test('A larger model and graphics-card libraries are used when they are installed',()=>{
 const f=fixture();for(const name of ['small.en','medium.en'])f.put(path.join(f.home,`.cache/huggingface/hub/models--Systran--faster-whisper-${name}/snapshots/${name}/model.bin`));
 f.put(path.join(f.local,'Programs/Python/Python312/python.exe'));for(const dll of ['cublas64_12.dll','cudnn64_9.dll'])f.put(path.join(f.local,'Programs/Python/Python311/Lib/site-packages/torch/lib',dll));
 const found=findSpeechSetup({...f,env:{}});assert.equal(path.basename(found.small),'small.en');assert.equal(path.basename(found.large),'medium.en');assert.ok(found.cuda.endsWith(path.join('torch','lib')));
});
test('A computer without a speech model reports speech as unavailable',()=>{
 const f=fixture();fs.mkdirSync(f.run,{recursive:true});assert.equal(findSpeechSetup({...f,env:{}}),null);
});
test('An unavailable speech engine explains the Windows alternative',async()=>{
 const saved={...process.env};const f=fixture();process.env.LOCALAPPDATA=f.local;process.env.HF_HOME=path.join(f.run,'none');delete process.env.OPENBOARD_SPEECH_MODEL;
 try{const speech=createSpeech({root:process.cwd(),dataPath:f.dataPath});assert.equal(speech.available(),false);await assert.rejects(speech.start(),error=>error.status===501&&/Windows \+ H/.test(error.message));}
 finally{process.env.LOCALAPPDATA=saved.LOCALAPPDATA;if(saved.HF_HOME===undefined)delete process.env.HF_HOME;else process.env.HF_HOME=saved.HF_HOME;}
});
