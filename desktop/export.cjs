const {BrowserWindow,dialog}=require('electron');
const fs=require('node:fs/promises');
let busy=false;
module.exports=async function exportBoard(parent,origin,id,format,options={}){
 if(busy)throw Error('Wait for the current export to finish.');
 if(!/^[a-zA-Z0-9-]{1,80}$/.test(id)||!['png','pdf'].includes(format))throw Error('Invalid export request.');
 const scope=(await import('../public/export-scope.js')).normalizeExportScope(options);busy=true;let output;
 try{
  output=new BrowserWindow({width:1000,height:800,show:false,useContentSize:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,webSecurity:true,partition:'openboard-export'}});
  output.webContents.setWindowOpenHandler(()=>({action:'deny'}));output.webContents.on('will-navigate',e=>e.preventDefault());
  await output.loadURL(origin+'/export/'+id+'#'+encodeURIComponent(JSON.stringify(scope)));
  const meta=await output.webContents.executeJavaScript('window.exportReady');
  if(!meta||meta.width>6000||meta.height>6000)throw Error('The board export is too large.');
  output.setContentSize(meta.width,meta.height);
  await output.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const result=await dialog.showSaveDialog(parent,{title:'Export board',defaultPath:meta.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)+'.'+format,filters:[{name:format.toUpperCase(),extensions:[format]}]});
  if(result.canceled)return {canceled:true};
  const bytes=format==='png'?(await output.webContents.capturePage({x:0,y:0,width:meta.width,height:meta.height},{stayHidden:true})).resize({width:meta.width,height:meta.height}).toPNG():await output.webContents.printToPDF({printBackground:true,pageSize:{width:meta.width/96,height:meta.height/96},margins:{top:0,bottom:0,left:0,right:0},preferCSSPageSize:false});
  if(bytes.length<100)throw Error('The export was empty. Please try again.');
  await fs.writeFile(result.filePath,bytes);return {canceled:false,warnings:meta.warnings};
 }finally{output?.destroy();busy=false;}
};
