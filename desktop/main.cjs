const { app, BrowserWindow, ipcMain, shell, session, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {spawn}=require('node:child_process');
const net=require('node:net');
app.setName('Openboard');
const origin = `http://127.0.0.1:${Number(process.env.OPENBOARD_PORT || 47831)}`;
const profile=process.env.OPENBOARD_DESKTOP_PROFILE||path.join(process.env.LOCALAPPDATA,'Openboard','Desktop');
app.setPath('userData',profile);
const libraryConfig=path.join(path.dirname(profile),'library-location.json');
async function ensureServer(){
  const health=async()=>{try{return await(await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)})).json();}catch{return null;}};
  const version=require('../package.json').version;
  const viewerListening=()=>new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port:Number(process.env.OPENBOARD_VIEW_PORT||47832)});let done=false;const finish=value=>{if(done)return;done=true;socket.destroy();resolve(value);};socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.setTimeout(800,()=>finish(true));});
  const resolved=await require('./startup.cjs')({origin,version,viewerListening,
    validateDataPath:folder=>{if(!path.isAbsolute(folder)||!fs.existsSync(folder)||!fs.statSync(folder).isDirectory())throw Error('Your existing Openboard library folder is unavailable. Restore it before restarting.');},
    confirmRestart:async({activeShares})=>{const result=await dialog.showMessageBox({type:'question',title:'Finish updating Openboard',message:'An earlier Openboard background service is still running.',detail:'Closing the window leaves the local service running. Restart it to open this installed version. Your saved boards, media and connections will be kept.\n\n'+(activeShares===null?'Any sharing links will stop.':activeShares?`${activeShares} active sharing link${activeShares===1?'':'s'} will stop.`:'There are no active sharing links.')+'\n\nIf you are editing in a browser window, save your changes there first.',buttons:['Restart Openboard','Cancel'],defaultId:0,cancelId:1,noLink:true});return result.response===0;}
  });
  let running=resolved.running;
  if(!running){
    let stored;try{stored=JSON.parse(fs.readFileSync(libraryConfig,'utf8')).dataPath;}catch{}
    if(!resolved.dataPath&&!process.env.OPENBOARD_DATA&&stored&&(!path.isAbsolute(stored)||!fs.existsSync(stored)))throw Error('Your Openboard library folder is unavailable. Restore it to its recorded location before opening Openboard.');
    const folder=resolved.dataPath||process.env.OPENBOARD_DATA||stored||(app.isPackaged?path.join(path.dirname(profile),'Library'):path.resolve(__dirname,'../data'));
    const node=app.isPackaged?path.join(process.resourcesPath,'runtime','node.exe'):path.join(process.env.ProgramFiles||'C:\\Program Files','nodejs','node.exe');
    if(!fs.existsSync(node))throw Error('The local service runtime is missing. Run the Openboard installer again.');
    const child=spawn(node,[path.resolve(__dirname,'../server.mjs')],{cwd:path.resolve(__dirname,'..'),env:{...process.env,OPENBOARD_DATA:folder,OPENBOARD_PORT:String(new URL(origin).port),OPENBOARD_VIEW_PORT:process.env.OPENBOARD_VIEW_PORT||'47832'},windowsHide:true,detached:true,stdio:'ignore'});
    let failed=false;child.on('error',()=>{failed=true;});child.on('exit',()=>{failed=true;});child.unref();
    for(let i=0;i<80&&!failed;i++){await new Promise(r=>setTimeout(r,150));running=await health();if(running?.app==='openboard-local')break;}
    if(running?.app!=='openboard-local'||running.version!==version)throw Error('The updated local board service could not start. Check that ports 47831 and 47832 are available.');
  }
  const info=await(await fetch(origin+'/api/bootstrap')).json();
  fs.mkdirSync(path.dirname(libraryConfig),{recursive:true});
  fs.writeFileSync(libraryConfig,JSON.stringify({dataPath:info.dataPath},null,2));
}
app.commandLine.appendSwitch('disk-cache-size','1048576');
if(!app.requestSingleInstanceLock()){app.quit();}else{
  let window;
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.show();window.focus();}});
  function trusted(event){return event.sender===window?.webContents&&event.senderFrame===event.sender.mainFrame&&event.senderFrame.url===origin+'/';}
  ipcMain.handle('openboard:export',async(event,id,format,scope)=>{if(!trusted(event))throw Error('Use the Openboard window.');return require('./export.cjs')(window,origin,id,format,scope);});
  ipcMain.handle('openboard:close-window',event=>{if(!trusted(event))throw Error('Use the Openboard window.');setTimeout(()=>app.quit(),100);});
  ipcMain.handle('openboard:link-files',async(event,paths)=>{
    if(!trusted(event)||!Array.isArray(paths)||paths.some(p=>typeof p!=='string'||!p))throw Error('Use a file selected or dropped in the Openboard desktop window.');
    const bootstrap=await(await fetch(origin+'/api/bootstrap')).json();
    const response=await fetch(origin+'/api/media/link',{method:'POST',headers:{'Content-Type':'application/json','X-Openboard-Key':bootstrap.key},body:JSON.stringify({paths})});
    const result=await response.json();if(!response.ok)throw Error(result.error||'The originals could not be linked.');return result;
  });
  ipcMain.handle('openboard:reveal-original',async(event,id)=>{
    if(!trusted(event)||typeof id!=='string'||!/^[a-f0-9]{64}\.(?:png|jpg|gif|webp|avif|mp4|m4v|mov|webm|mp3|wav|m4a|aac|ogg|opus|flac)$/.test(id))throw Error('Use the Openboard window to reveal an original media file.');
    const bootstrap=await(await fetch(origin+'/api/bootstrap')).json();
    const response=await fetch(origin+'/api/media/'+id+'/info',{headers:{'X-Openboard-Key':bootstrap.key}});
    const info=await response.json();
    if(!response.ok||info.storage!=='linked'||!info.available||typeof info.sourcePath!=='string'||!path.isAbsolute(info.sourcePath))throw Error('The linked original is unavailable. Relink it, then try again.');
    shell.showItemInFolder(info.sourcePath);
  });
  // Started from this window rather than the background service, so Windows lets Burrow come to the front.
  ipcMain.handle('openboard:open-burrow',async(event,key)=>{
    if(!trusted(event)||key!==undefined&&(typeof key!=='string'||!/^[a-f0-9]{64}-[1-9][0-9]{0,15}$/.test(key)))throw Error('Use the Openboard window to open Burrow.');
    const bootstrap=await(await fetch(origin+'/api/bootstrap')).json();
    const response=await fetch(origin+'/api/burrow/open',{method:'POST',headers:{'Content-Type':'application/json','X-Openboard-Key':bootstrap.key},body:JSON.stringify({key})});
    const target=await response.json();if(!response.ok)return {error:target.error||'Burrow could not be opened.'};
    if(target.exe){
      if(!path.isAbsolute(target.exe)||path.basename(target.exe).toLowerCase()!=='burrow.exe')return {error:'Burrow could not be opened.'};
      return new Promise(resolve=>{const child=spawn(target.exe,target.args,{cwd:path.dirname(target.exe),detached:true,stdio:'ignore'});child.once('error',()=>resolve({error:'Burrow could not be opened. Open it yourself, then try again.'}));child.once('spawn',()=>{child.unref();resolve({opened:true});});});
    }
    const programs='Microsoft/Windows/Start Menu/Programs/Burrow.lnk';
    const shortcut=[process.env.APPDATA,process.env.ProgramData].filter(Boolean).map(folder=>path.join(folder,programs)).find(file=>fs.existsSync(file));
    if(!shortcut||await shell.openPath(shortcut))return {error:'Openboard couldn’t find Burrow on this computer. Open Burrow yourself.'};
    return {opened:true};
  });
  app.whenReady().then(async()=>{
    await ensureServer();
    // Only the microphone, only for Openboard's own page. Embedded sites and every other permission stay blocked.
    session.defaultSession.setPermissionRequestHandler((contents,permission,callback,details)=>callback(permission==='media'&&contents===window?.webContents&&details.isMainFrame&&details.requestingUrl===origin+'/'&&details.mediaTypes?.length===1&&details.mediaTypes[0]==='audio'));
    session.defaultSession.setPermissionCheckHandler((contents,permission,requesting,details)=>permission==='media'&&details.mediaType==='audio'&&details.isMainFrame&&requesting.replace(/\/$/,'')===origin);
    window=new BrowserWindow({width:1440,height:960,minWidth:760,minHeight:560,title:'Openboard',autoHideMenuBar:true,show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,allowRunningInsecureContent:false}});
    window.webContents.on('will-navigate',(event,url)=>{if(url!==origin+'/')event.preventDefault();});
    window.webContents.on('will-attach-webview',event=>event.preventDefault());
    window.webContents.setWindowOpenHandler(({url})=>{
      try{const target=new URL(url);if(['http:','https:'].includes(target.protocol)&&!target.username&&!target.password)shell.openExternal(target.href);}catch{}
      return {action:'deny'};
    });
    window.once('ready-to-show',()=>window.show());window.loadURL(origin+'/');
  }).catch(error=>{if(error.code!=='OPENBOARD_START_CANCELED')dialog.showErrorBox('Openboard could not start',error.message);app.quit();});
  app.on('window-all-closed',()=>app.quit());
}
