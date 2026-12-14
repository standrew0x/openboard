import {uiIcon} from './studio.js';

export function initShareStatus({state,$,api,toast,openDialog,viewing}){
 if(viewing)return {refresh(){},updateFrom(){},paint(){}};
 const wrap=document.createElement('div');wrap.id='share-active';wrap.hidden=true;
 wrap.innerHTML='<button id="share-chip" class="share-chip" title="Manage active sharing"></button><button id="share-copy-quick" class="share-quick" aria-label="Copy active share link" title="Copy active share link">'+uiIcon('link')+'</button><button id="share-stop-quick" class="share-quick danger" aria-label="Stop active sharing" title="Stop active sharing">×</button>';
 $('share').before(wrap);let active=[],reachable=true,current=[],lastSignature='';
 const applies=(s,id)=>s.boardId===id||s.snapshots?.some(b=>b.id===id);
 function paint(){
  if(!state.board){wrap.hidden=true;return;}
  current=active.filter(s=>s.expires>Date.now()&&applies(s,state.board.id));
  if(!current.length){wrap.hidden=true;lastSignature='';return;}
  const stale=current.some(s=>{const captured=s.snapshots?.find(b=>b.id===state.board.id);return captured&&(captured.revision!==state.board.revision||state.savedEpoch<state.epoch);});
  const internet=current.some(s=>s.remote),signature=JSON.stringify([reachable,current.map(s=>s.id),stale,internet]);
  if(lastSignature===signature&&!wrap.hidden)return;lastSignature=signature;wrap.hidden=false;
  $('share-chip').textContent=!reachable?'Share status unknown':stale?'Edits private · '+current.length:(internet?'Sharing · ':'Preview · ')+current.length;
  $('share-chip').title=!reachable?'Could not refresh sharing status':stale?'The current snapshot is still shared; later edits remain private.':'View active sharing links and captured snapshots';
  $('share-chip').classList.toggle('stale',stale||!reachable);
  for(const id of ['share-copy-quick','share-stop-quick'])$(id).hidden=current.length!==1||!reachable;
 }
 function updateFrom(list){active=Array.isArray(list)?list:[];reachable=true;lastSignature='';paint();}
 async function refresh(){try{updateFrom(await api('/api/shares'));}catch{reachable=false;paint();}}
 $('share-chip').onclick=openDialog;
 $('share-copy-quick').onclick=async()=>{if(current.length!==1||!reachable)return;try{await navigator.clipboard.writeText(current[0].url);toast('Active share link copied. Send its password separately.');}catch{openDialog();}};
 $('share-stop-quick').onclick=async()=>{if(current.length!==1||!reachable)return;const id=current[0].id;$('share-stop-quick').disabled=true;try{await api('/api/shares/'+id,{method:'DELETE'});active=active.filter(s=>s.id!==id);paint();toast('Sharing stopped. That link no longer grants access.');await refresh();}catch(e){toast(e.message);}finally{$('share-stop-quick').disabled=false;}};
 setInterval(refresh,12000);setInterval(paint,900);refresh();
 return {updateFrom,refresh,paint};
}