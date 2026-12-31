// Speech to text on this computer. Uses an existing faster-whisper setup and never downloads or uploads anything.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const IDLE=5*60*1000,START_LIMIT=90*1000,JOB_LIMIT=10*60*1000;
// The larger model needs a graphics card to keep up with someone speaking.
const SMALL=['small.en','small','base.en','base','tiny.en','tiny','medium.en','medium'],LARGE=['medium.en','medium'];
const problem=message=>Object.assign(Error(message),{status:502});
const isFile=file=>{try{return fs.statSync(file).isFile();}catch{return false;}};
const list=folder=>{try{return fs.readdirSync(folder);}catch{return [];}};
const unavailable=()=>Object.assign(Error('Speech to text is not set up on this computer. In any note you can press Windows + H to dictate instead.'),{status:501});

export function findSpeechSetup({dataPath,home=os.homedir(),local=process.env.LOCALAPPDATA||'',env=process.env}={}){
 let saved={};try{saved=JSON.parse(fs.readFileSync(path.join(local,'Openboard','speech.json'),'utf8'))||{};}catch{}
 const hub=path.join(env.HF_HOME||path.join(home,'.cache','huggingface'),'hub'),fixed=env.OPENBOARD_SPEECH_MODEL||saved.model;
 const installed=name=>{const snapshots=path.join(hub,'models--Systran--faster-whisper-'+name,'snapshots');return list(snapshots).map(v=>path.join(snapshots,v)).find(folder=>isFile(path.join(folder,'model.bin')));};
 const pick=names=>names.map(installed).find(Boolean)||'';
 const small=fixed||pick(SMALL),large=fixed?'':pick(LARGE);
 if(!small||!isFile(path.join(small,'model.bin')))return null;
 let packages=env.OPENBOARD_SPEECH_PACKAGES||saved.packages||'';
 // A shared toolbox beside the library, such as <workspace>/.tools/transcription-python.
 for(let folder=path.resolve(dataPath||'.');!packages;){const candidate=path.join(folder,'.tools','transcription-python');if(isFile(path.join(candidate,'faster_whisper','__init__.py')))packages=candidate;const up=path.dirname(folder);if(up===folder)break;folder=up;}
 const chosen=env.OPENBOARD_SPEECH_PYTHON||saved.python;
 const root=path.join(local,'Programs','Python');
 const pythons=chosen?[chosen]:list(root).filter(n=>/^Python3\d+$/.test(n)).sort((a,b)=>Number(b.slice(7))-Number(a.slice(7))).map(n=>path.join(root,n,'python.exe')).filter(isFile);
 // Graphics-card libraries, when another tool on this computer (such as PyTorch) has already installed them.
 const libraries=[env.OPENBOARD_SPEECH_CUDA||saved.cuda,...list(root).map(n=>path.join(root,n,'Lib','site-packages','torch','lib'))].filter(Boolean);
 const cuda=libraries.find(folder=>isFile(path.join(folder,'cublas64_12.dll'))&&isFile(path.join(folder,'cudnn64_9.dll')))||'';
 return pythons.length?{small,large:large===small?'':large,cuda,packages,pythons}:null;
}

export function createSpeech({root,dataPath}){
 let worker=null,starting=null,idle=null,goodPython=null;const jobs=new Map();
 function rest(){clearTimeout(idle);idle=setTimeout(()=>{if(!jobs.size)stop();},IDLE);idle.unref();}
 function stop(){clearTimeout(idle);const old=worker;worker=null;old?.kill();}
 function launch(python,setup){return new Promise((resolve,reject)=>{
  const child=spawn(python,['-u',path.join(root,'speech_worker.py'),JSON.stringify({small:setup.small,large:setup.large,cuda:setup.cuda,packages:setup.packages})],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  let ready=false;const timer=setTimeout(()=>{child.kill();reject(problem('The speech engine took too long to start.'));},START_LIMIT);
  const ended=()=>{clearTimeout(timer);if(worker===child)worker=null;for(const [id,job] of jobs)if(job.child===child){jobs.delete(id);job.reject(problem('The speech engine stopped. Try again.'));}if(!ready)reject(problem('The speech engine could not start.'));};
  child.on('error',ended);child.on('exit',ended);child.stdin.on('error',()=>{});
  createInterface({input:child.stdout}).on('line',line=>{let message;try{message=JSON.parse(line);}catch{return;}
   if(message.ready){ready=true;clearTimeout(timer);resolve(child);return;}
   if(message.ready===false){child.kill();return;}
   const job=jobs.get(message.id);if(!job)return;jobs.delete(message.id);if(message.error)job.reject(problem('That recording could not be turned into text.'));else job.resolve({settled:message.settled,used:message.used,open:message.open});
  });
 });}
 function start(){
  if(worker)return Promise.resolve(worker);
  return starting??=(async()=>{
   const setup=findSpeechSetup({dataPath});if(!setup)throw unavailable();
   for(const python of goodPython?[goodPython]:setup.pythons){try{worker=await launch(python,setup);goodPython=python;rest();return worker;}catch{}}
   goodPython=null;throw unavailable();
  })().finally(()=>{starting=null;});
 }
 async function transcribe(sound,done=false){
  const child=await start(),id=randomUUID();
  try{return await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{jobs.delete(id);child.kill();reject(problem('That recording took too long to turn into text.'));},JOB_LIMIT);
   const settle=fn=>value=>{clearTimeout(timer);fn(value);};
   jobs.set(id,{child,resolve:settle(resolve),reject:settle(reject)});child.stdin.write(JSON.stringify({id,audio:sound.toString('base64'),done})+'\n');
  });}finally{rest();}
 }
 return {start,transcribe,stop,available:()=>!!findSpeechSetup({dataPath})};
}
