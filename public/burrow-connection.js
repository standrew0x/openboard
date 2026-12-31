import { uiIcon } from './studio.js';
export function initBurrowConnection({ $, api, request, modal, head, toast }) {
  const trigger = document.createElement('button');
  trigger.id='sidebar-burrow';trigger.className='library-command';
  trigger.innerHTML=uiIcon('board')+'<span>Connect Burrow</span>';
  $('sidebar-clipper').after(trigger);
  trigger.onclick=async()=>{
    modal(`${head('Connect Burrow')}<p>Send videos and images from Burrow to a board on this computer. Burrow can list boards and add references; it cannot change existing cards. You can also browse your Burrow library here; Openboard only reads it and never changes it.</p>
      <button id="burrow-generate" class="primary">Generate connection code</button>
      <div id="burrow-code-panel" hidden><label>Connection code<input id="burrow-code" readonly autocomplete="off"></label>
      <p class="small">In Burrow, choose Openboard in the sidebar, then paste this code. It works once and expires in five minutes.</p><button id="burrow-copy">Copy code</button></div>
      <div id="burrow-error" class="dialog-error" role="alert"></div><div id="burrow-connections"></div>`);
    const refresh=async()=>{
      const connections=await api('/api/burrow/connections');
      if(!$('burrow-connections'))return;
      const list=$('burrow-connections');list.replaceChildren();
      for(const connection of connections){
        const row=document.createElement('div');row.className='share-entry';
        const label=document.createElement('span');label.textContent='Burrow connected '+new Date(connection.created).toLocaleDateString();
        const revoke=document.createElement('button');revoke.className='danger';revoke.textContent='Disconnect';
        revoke.onclick=async()=>{try{await api('/api/burrow/connections/'+connection.id,{method:'DELETE'});await refresh();toast('Burrow disconnected. Existing references are kept.');}catch(e){$('burrow-error').textContent=e.message;}};
        row.append(label,revoke);list.append(row);
      }
    };
    $('burrow-generate').onclick=async()=>{
      try{const {code}=await request('/api/burrow/pairing','POST',{});if(!$('burrow-code'))return;$('burrow-code').value=code;$('burrow-code-panel').hidden=false;$('burrow-code').focus();$('burrow-code').select();}
      catch(e){if($('burrow-error'))$('burrow-error').textContent=e.message;}
    };
    $('burrow-copy').onclick=()=>navigator.clipboard.writeText($('burrow-code').value).then(()=>toast('Connection code copied.')).catch(()=>{$('burrow-code').select();toast('Press Ctrl+C to copy the selected code.');});
    try{await refresh();}catch(e){if($('burrow-error'))$('burrow-error').textContent=e.message;}
  };
}
