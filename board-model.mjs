// Additive board fields: old libraries remain readable without a migration.
export function extendItem(item, out, number) {
  if (item.origin?.app === 'burrow' && /^[a-zA-Z0-9-]{1,100}$/.test(item.origin.key || '')) out.origin = { app: 'burrow', key: item.origin.key };
  if (['link','video'].includes(item.type) && item.playbackRange) {
    const { start, end } = item.playbackRange;
    if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start && end <= 86400000) out.playbackRange = { start, end };
  }
  if (['image','video'].includes(item.type)&&item.mediaFit==='cover')out.mediaFit='cover';
  out.locked = item.locked === true;
  out.labels = (Array.isArray(item.labels) ? item.labels : []).slice(0, 20).map(label => ({
    name: String(label.name || '').trim().slice(0, 40), color: /^#[a-f\d]{6}$/i.test(label.color) ? label.color : '#537c60',
  })).filter(label => label.name);
  if (/^[a-zA-Z0-9-]{1,80}$/.test(item.columnId || '')) out.columnId = item.columnId;
  if (!out.columnId && item.type !== 'column' && /^[a-zA-Z0-9-]{1,80}$/.test(item.groupId || '')) out.groupId = item.groupId;
  out.order = number(item.order, 0, 1e7, 0);
  if (['column', 'board', 'tasks'].includes(item.type)) out.title = String(item.title || (item.type === 'tasks' ? 'To do' : 'Untitled')).slice(0, 160);
  if (item.type === 'column') { out.collapsed = item.collapsed === true; delete out.columnId; }
  if (item.type === 'board') {
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(item.boardId || '')) throw Object.assign(Error('Choose a valid nested board.'), {status:400});
    out.boardId = item.boardId;
  }
  if (item.type === 'tasks') {
    const seen = new Set();
    out.tasks = (Array.isArray(item.tasks) ? item.tasks : []).slice(0, 300).map(task => {
      let id = String(task.id || '');
      if (!/^[a-zA-Z0-9-]{1,80}$/.test(id) || seen.has(id)) throw Object.assign(Error('Invalid task identifier.'), {status:400});
      seen.add(id);
      return {id, text:String(task.text || '').slice(0, 1000), done:task.done === true, depth:number(task.depth,0,5,0), due:/^\d{4}-\d{2}-\d{2}$/.test(task.due || '') ? task.due : ''};
    });
  }
  if (item.type === 'image' && item.annotation) {
    const a = item.annotation, c = a.crop || {};
    const x = number(c.x,0,.95,0), y = number(c.y,0,.95,0);
    out.annotation = {rotation:[0,90,180,270].includes(a.rotation) ? a.rotation : 0,
      crop:{x,y,w:number(c.w,.05,1-x,1-x),h:number(c.h,.05,1-y,1-y)},
      strokes:(Array.isArray(a.strokes) ? a.strokes : []).slice(0,300).map(s => ({color:/^#[a-f\d]{6}$/i.test(s.color) ? s.color : '#d73939',width:number(s.width,1,30,5),points:(Array.isArray(s.points) ? s.points : []).slice(0,2000).filter(p=>Array.isArray(p)&&p.length===2).map(p=>p.map(n=>number(n,0,1000,0)))})),
    };
  }
  if (out.annotation && item.annotation.adjustments && typeof item.annotation.adjustments==='object') {
    const adjustments={};
    for(const key of ['brightness','contrast','saturation']){
      const value=item.annotation.adjustments[key];
      adjustments[key]=typeof value==='number'&&Number.isFinite(value)?Math.round(Math.max(-100,Math.min(100,value))):0;
    }
    if(Object.values(adjustments).some(value=>value!==0))out.annotation.adjustments=adjustments;
  }
  if(item.type==='image'&&item.frameCapture&&Number.isSafeInteger(item.frameCapture.timeMs)&&item.frameCapture.timeMs>=0&&item.frameCapture.timeMs<=86400000){
    const f=item.frameCapture;out.frameCapture={timeMs:f.timeMs,sourceName:String(f.sourceName||'Video').slice(0,160)};
  }
  if (item.removedAt) out.removedAt = String(item.removedAt).slice(0,40);
  return out;
}
export function extendBoard(input, board, validateItems) {
  board.trash = validateItems(Array.isArray(input.trash) ? input.trash : []);
  const live = new Map(board.items.map(i=>[i.id,i]));
  const all = new Set([...live.keys(), ...board.trash.map(i=>i.id)]);
  if (all.size !== board.items.length + board.trash.length) throw Object.assign(Error('Duplicate item in trash.'),{status:400});
  for (const item of board.items) if (item.columnId && live.get(item.columnId)?.type !== 'column') delete item.columnId;
  const seen = new Set();
  board.connections = (Array.isArray(input.connections) ? input.connections : []).slice(0,3000).filter(c=>all.has(c.from)&&all.has(c.to)&&c.from!==c.to).map(c=>{
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(c.id||'')||seen.has(c.id)) throw Object.assign(Error('Invalid connection identifier.'),{status:400});
    seen.add(c.id);
    return {id:c.id,from:c.from,to:c.to,label:String(c.label||'').slice(0,120),color:/^#[a-f\d]{6}$/i.test(c.color)?c.color:'#64786b',arrow:c.arrow!==false,curved:c.curved===true};
  });
  if (/^[a-zA-Z0-9-]{1,80}$/.test(input.parentId || '')) board.parentId = input.parentId;
  // Sections are independent spatial annotations, not cards or media containers.
  const sectionIds=new Set();
  const sections=Array.isArray(input.sections)?input.sections:[];
  if(sections.length>200)throw Object.assign(Error('A board can hold up to 200 sections.'),{status:400});
  if(sections.length)board.sections=sections.map(s=>{
    if(!s||!/^[a-zA-Z0-9-]{1,80}$/.test(s.id||'')||sectionIds.has(s.id))throw Object.assign(Error('Invalid or duplicate section.'),{status:400});
    sectionIds.add(s.id);const n=(v,min,max,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
    return {id:s.id,title:String(s.title||'Untitled section').trim().slice(0,120)||'Untitled section',x:n(s.x,-1e7,1e7,0),y:n(s.y,-1e7,1e7,0),w:n(s.w,220,2e5,620),h:n(s.h,120,2e5,440),tone:['neutral','blue','sage','amber','rose','none'].includes(s.tone)?s.tone:'neutral',collapsed:s.collapsed===true};
  });
  const namedViews=new Set();
  if(Array.isArray(input.views)&&input.views.length)board.views=input.views.slice(0,100).filter(v=>v&&/^[a-zA-Z0-9-]{1,80}$/.test(v.id||'')&&!namedViews.has(v.id)&&namedViews.add(v.id)).map(v=>({id:v.id,title:String(v.title||'Saved view').trim().slice(0,120)||'Saved view',cx:Number.isFinite(v.cx)?Math.max(-1e7,Math.min(1e7,v.cx)):0,cy:Number.isFinite(v.cy)?Math.max(-1e7,Math.min(1e7,v.cy)):0,z:Number.isFinite(v.z)?Math.max(.08,Math.min(4,v.z)):1}));
  if(Array.isArray(input.presentation)){const sequence=[...new Set(input.presentation.filter(id=>sectionIds.has(id)))].slice(0,200);if(sequence.length)board.presentation=sequence;}
  if(sectionIds.has(input.burrowDestination))board.burrowDestination=input.burrowDestination;
  return board;
}
export const allItems = board => [...board.items, ...(board.trash || [])];
export function publicBoard(board) {
  const {trash, ...copy} = structuredClone(board);
  const ids = new Set(copy.items.map(i=>i.id));
  // Which Burrow reference a card came from is for the owner only.
  for (const item of copy.items) delete item.origin;
  copy.connections = (copy.connections || []).filter(c=>ids.has(c.from)&&ids.has(c.to));
  return copy;
}
export const plainText = html => String(html || '').replace(/<\/(?:p|div|h[1-6]|li)>|<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
export function itemText(item) {return [item.title,plainText(item.html),item.caption,item.url,...(item.labels||[]).map(l=>l.name),...(item.tasks||[]).map(t=>t.text+' '+t.due)].filter(Boolean).join('\n');}
