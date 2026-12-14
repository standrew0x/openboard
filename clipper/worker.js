chrome.runtime.onInstalled.addListener(()=>{chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'openboard-save',title:'Save to Openboard',contexts:['page','selection','link','image','video']}));});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
 if(info.menuItemId!=='openboard-save')return;
 await chrome.storage.session.set({pendingClip:{url:info.srcUrl||info.linkUrl||info.pageUrl,title:tab.title||'',text:info.selectionText||'',kind:info.mediaType||'page'}});
 try{await chrome.action.openPopup();}catch{chrome.action.setBadgeText({text:'+'});}
});
