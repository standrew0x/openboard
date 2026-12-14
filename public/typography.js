/* Fixed, bundled-free type choices: all values are semantic IDs, never CSS supplied by a board. */
export const noteFonts={
  system:{label:'System sans',css:'"Segoe UI",Arial,sans-serif'},
  humanist:{label:'Humanist sans',css:'"Trebuchet MS","Segoe UI",Arial,sans-serif'},
  serif:{label:'Editorial serif',css:'Georgia,"Times New Roman",serif'},
  mono:{label:'Monospace',css:'Consolas,"Courier New",monospace'}
};
const alignments={left:'Left',center:'Center',right:'Right',justify:'Justified'};
const spacings={compact:1.22,normal:1.42,relaxed:1.7};
export function normalizeTypography(item){
  const result={};
  if(Object.hasOwn(noteFonts,item.fontFamily)&&item.fontFamily!=='system')result.fontFamily=item.fontFamily;
  if(Object.hasOwn(alignments,item.textAlign)&&item.textAlign!=='left')result.textAlign=item.textAlign;
  if(Object.hasOwn(spacings,item.lineSpacing)&&item.lineSpacing!=='normal')result.lineSpacing=item.lineSpacing;
  return result;
}
export function applyTypography(body,item){
  body.style.fontFamily=noteFonts[item.fontFamily]?.css||'';
  body.style.textAlign=Object.hasOwn(alignments,item.textAlign)?item.textAlign:'';
  body.style.lineHeight=Object.hasOwn(spacings,item.lineSpacing)?String(spacings[item.lineSpacing]):'';
}
export function initTypography({state,$,viewing,modify,format,locked}){
  if(viewing)return {sync(){},queue(){},hide(){}};
  const field=(id,label,options)=>{
    const l=document.createElement('label');l.className='field';l.textContent=label;
    const s=document.createElement('select');s.id=id;s.setAttribute('aria-label',label);
    for(const [value,text] of options){const o=document.createElement('option');o.value=value;o.textContent=text;s.append(o);}l.append(s);return l;
  };
  const panel=document.createElement('div');panel.className='note-typography';
  panel.append(field('note-font','Typeface',Object.entries(noteFonts).map(([k,v])=>[k,v.label])),field('note-align','Text alignment',Object.entries(alignments)),field('note-spacing','Line spacing',[['compact','Compact'],['normal','Normal'],['relaxed','Relaxed']]));
  $('font-size').closest('label').after(panel);
  for(const [id,prop] of [['note-font','fontFamily'],['note-align','textAlign'],['note-spacing','lineSpacing']])$(id).onchange=e=>modify({[prop]:e.target.value});
  const toolbar=document.createElement('div');toolbar.id='inline-format-toolbar';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Format selected text');toolbar.hidden=true;
  // Common, structural actions are direct; the inspector provides whole-note typography.
  const buttons=[
    ['bold','Bold','<b>B</b>'],['italic','Italic','<i>I</i>'],['underline','Underline','<u>U</u>'],['strikeThrough','Strikethrough','<s>S</s>'],
    ['formatBlock','Heading','H2','h2'],['formatBlock','Paragraph','¶','p'],['insertUnorderedList','Bullet list','•'],['insertOrderedList','Numbered list','1.'],['formatBlock','Quote','❝','blockquote'],['removeFormat','Clear formatting','Tx']
  ];
  for(const [command,label,html,value] of buttons){
    if(['Heading','Bullet list'].includes(label)){const separator=document.createElement('span');separator.className='inline-divider';toolbar.append(separator);}
    const b=document.createElement('button');b.type='button';b.dataset.noteCommand=command;if(value)b.dataset.noteValue=value;b.title=label;b.setAttribute('aria-label',label);b.innerHTML=html;toolbar.append(b);
  }
  document.body.append(toolbar);
  toolbar.addEventListener('pointerdown',e=>{if(e.target.closest('button')&&e.pointerType!=='touch')e.preventDefault();});
  toolbar.addEventListener('click',e=>{const b=e.target.closest('[data-note-command]');if(!b)return;format(b.dataset.noteCommand,b.dataset.noteValue||null);queue();});
  toolbar.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const bs=[...toolbar.querySelectorAll('button')],at=bs.indexOf(document.activeElement);e.preventDefault();e.stopPropagation();bs[e.key==='Home'?0:e.key==='End'?bs.length-1:(at+(e.key==='ArrowRight'?1:-1)+bs.length)%bs.length]?.focus();
  });
  let frame=0;
  function hide(){toolbar.hidden=true;document.body.classList.remove("inline-format-active");}
  function update(){
    frame=0;
    if(state.presentationActive||!state.editing||$('dialog').open){hide();return;}
    const item=state.board?.items.find(i=>i.id===state.editing),body=$('world').querySelector('[data-id="'+state.editing+'"] .item-body'),s=getSelection();
    if(!item||locked(item)||!body||!s?.rangeCount||s.isCollapsed||!body.contains(s.anchorNode)||!body.contains(s.focusNode)){if(!toolbar.contains(document.activeElement))hide();return;}
    const range=s.getRangeAt(0),r=range.getBoundingClientRect(),c=$('canvas').getBoundingClientRect();
    if(!r.width||r.bottom<c.top||r.top>c.bottom||r.right<c.left||r.left>c.right){hide();return;}
    toolbar.hidden=false;document.body.classList.add("inline-format-active");
    toolbar.style.maxWidth=Math.max(160,Math.min(400,c.width-16))+"px";const w=toolbar.offsetWidth,h=toolbar.offsetHeight,margin=8;
    const x=Math.min(Math.max(c.left+margin,r.left+r.width/2-w/2),Math.max(c.left+margin,c.right-w-margin));
    let y=r.top-h-9;if(y<c.top+margin)y=Math.max(c.top+margin,Math.min(c.bottom-h-margin,r.bottom+10));
    toolbar.style.left=Math.round(x)+'px';toolbar.style.top=Math.round(y)+'px';
    for(const b of toolbar.querySelectorAll('button')){
      const cmd=b.dataset.noteCommand;if(['bold','italic','underline','strikeThrough','insertUnorderedList','insertOrderedList'].includes(cmd)){let on=false;try{on=document.queryCommandState(cmd);}catch{}b.setAttribute('aria-pressed',String(on));}
    }
  }
  function queue(){if(!frame)frame=requestAnimationFrame(update);}
  function sync(item,multi){if(!item||item.type!=='text'||multi){hide();return;}
    $('note-font').value=Object.hasOwn(noteFonts,item.fontFamily)?item.fontFamily:'system';$('note-align').value=Object.hasOwn(alignments,item.textAlign)?item.textAlign:'left';$('note-spacing').value=Object.hasOwn(spacings,item.lineSpacing)?item.lineSpacing:'normal';
    for(const input of panel.querySelectorAll('select'))input.disabled=locked(item);$('font-size').disabled=locked(item);queue();
  }
  document.addEventListener('selectionchange',queue);
  window.addEventListener('resize',queue);document.addEventListener('scroll',queue,true);
  return {sync,queue,hide};
}
