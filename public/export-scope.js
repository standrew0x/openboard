import {layoutColumns,sectionContains,isHidden} from './board-view.js';
import {embedSpec} from './embeds.js';

const ID=/^[a-zA-Z0-9-]{1,80}$/;
export function normalizeExportScope(input={}){
 const kind=input?.kind||'board';if(!['board','selection','section'].includes(kind))throw Error('Choose a board, selection or section.');
 const result={kind,contactSheet:input?.contactSheet===true};
 if(kind==='selection'){if(!Array.isArray(input.ids)||!input.ids.length||input.ids.length>2000||input.ids.some(id=>typeof id!=='string'||!ID.test(id)))throw Error('Choose at least one valid card.');result.ids=[...new Set(input.ids)];}
 if(kind==='section'){if(typeof input.sectionId!=='string'||!ID.test(input.sectionId))throw Error('Choose a valid section.');result.sectionId=input.sectionId;}
 return result;
}

// Work on a copy: export must never alter original geometry, groups, or saved revisions.
export function scopedExportBoard(source,input={}){
 const scope=normalizeExportScope(input),board=structuredClone(source);layoutColumns(board);
 if(scope.kind==='selection'){
  const ids=new Set(scope.ids),groups=new Set(board.items.filter(i=>ids.has(i.id)&&i.groupId).map(i=>i.groupId));
  for(const i of board.items)if(i.groupId&&groups.has(i.groupId))ids.add(i.id);
  for(const i of board.items)if(i.columnId&&ids.has(i.columnId))ids.add(i.id);
  board.items=board.items.filter(i=>ids.has(i.id)&&!isHidden(board,i));board.sections=[];board.title+=' — selection';
 }else if(scope.kind==='section'){
  const section=(board.sections||[]).find(s=>s.id===scope.sectionId);if(!section)throw Error('That section is no longer available.');
  board.items=board.items.filter(i=>sectionContains(board,section,i)&&!(i.columnId&&board.items.find(c=>c.id===i.columnId)?.collapsed));
  board.sections=[{...section,collapsed:false}];board.title+=' — '+section.title;
 }else if(scope.contactSheet){board.items=board.items.filter(i=>!isHidden(board,i));}
 const ids=new Set(board.items.map(i=>i.id));board.connections=(board.connections||[]).filter(c=>ids.has(c.from)&&ids.has(c.to));
 // A selected column member without its parent must keep its already-computed position.
 for(const i of board.items)if(i.columnId&&!ids.has(i.columnId))delete i.columnId;
 if(scope.contactSheet){
  const media=board.items.filter(i=>['image','video'].includes(i.type)||i.type==='link'&&(i.preview?.image||i.preview?.media||embedSpec(i.url)?.image||['image','video','embed'].includes(embedSpec(i.url)?.kind)));
  if(!media.length)throw Error('There are no media references in this export scope.');
  const columns=Math.min(4,Math.max(1,Math.ceil(Math.sqrt(media.length))));
  board.items=media.sort((a,b)=>a.y-b.y||a.x-b.x).map((i,n)=>{const copy={...i,x:(n%columns)*286,y:Math.floor(n/columns)*228,w:266,h:208};delete copy.columnId;delete copy.groupId;delete copy.mediaFit;return copy;});
  board.sections=[];board.connections=[];board.title+=' — contact sheet';
 }
 if(scope.kind!=='board'&&!board.items.length&&!board.sections?.length)throw Error('There is no visible content in this export scope.');
 return {board,scope};
}