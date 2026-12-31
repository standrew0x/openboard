const { contextBridge, ipcRenderer, webUtils } = require('electron');
const expected=`http://127.0.0.1:${Number(process.env.OPENBOARD_PORT||47831)}`;
if(process.isMainFrame&&location.origin===expected&&location.pathname==='/'){
  contextBridge.exposeInMainWorld('openboardDesktop',{
    exportBoard(id,format,scope){return ipcRenderer.invoke('openboard:export',id,format,scope);},
    closeWindow(){return ipcRenderer.invoke('openboard:close-window');},
    revealOriginal(id){return ipcRenderer.invoke('openboard:reveal-original',id);},
    openBurrow(key){return ipcRenderer.invoke('openboard:open-burrow',key);},
    hasOriginalFile(file){try{return !!webUtils.getPathForFile(file);}catch{return false;}},
    linkFiles(files){
      const paths=Array.from(files,file=>webUtils.getPathForFile(file));
      if(paths.some(file=>!file))return Promise.reject(new Error('This clipboard image has no original file on disk. Choose Copy into Openboard if you want to keep it.'));
      return ipcRenderer.invoke('openboard:link-files',paths);
    }
  });
}
