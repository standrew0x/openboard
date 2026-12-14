const {dialog}=require('electron');
globalThis.startupMessages=[];
globalThis.startupErrors=[];
dialog.showMessageBox=async options=>{globalThis.startupMessages.push(options);return {response:0};};
dialog.showErrorBox=(title,message)=>{globalThis.startupErrors.push({title,message});console.error(title,message);};
require('../desktop/main.cjs');
