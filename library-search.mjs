import { itemText, plainText } from './board-model.mjs';

/** Saved-library search. The index contains only current owner-board text, never source paths or deleted cards. */
const normalize=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const displayText=value=>String(value??'').replace(/\s+/g,' ').trim();
const friendlyType={text:'Note',image:'Image',video:'Video',link:'Link',column:'Column',board:'Nested board',tasks:'Checklist'};
const firstLine=value=>String(value??'').split(/\n/).map(displayText).find(Boolean)||'';
const titleOf=i=>displayText(i.title||firstLine(i.caption)||firstLine(plainText(i.html))||friendlyType[i.type]||'Card').slice(0,120);

export function createLibrarySearch(db) {
 const cache=new Map();let textBudget=0;
 const summaries=db.prepare("SELECT id,title,revision,updated,json_extract(content,'$.parentId') AS parentId FROM boards ORDER BY updated DESC");
 const content=db.prepare('SELECT content FROM boards WHERE id=?');
 function put(id,index) {
  const old=cache.get(id);if(old){cache.delete(id);textBudget-=old.weight;}
  if(index.weight>16000000)return;
  cache.set(id,index);textBudget+=index.weight;
  while(textBudget>16000000||cache.size>80){const k=cache.keys().next().value,old=cache.get(k);cache.delete(k);textBudget-=old.weight;}
 }
 function indexed(row) {
  let found=cache.get(row.id);if(found?.revision===row.revision){cache.delete(row.id);cache.set(row.id,found);return found;}
  const stored=content.get(row.id);if(!stored)return null;const board=JSON.parse(stored.content),sections=board.sections||[],items=new Map(board.items.map(i=>[i.id,i])),docs=[];
  const doc=(kind,title,body,extra={})=>{
   const text=displayText(body),name=displayText(title);
   docs.push({kind,title:name,text,nt:normalize(name),nb:normalize(text),...extra});
  };
  doc('board',board.title,board.title);
  for(const s of sections)doc('section',s.title,s.title,{sectionId:s.id});
  for(const i of board.items){
   const root=items.get(i.columnId)||i,x=root.x+root.w/2,y=root.y+root.h/2;
   const section=sections.filter(s=>x>=s.x&&x<=s.x+s.w&&y>=s.y&&y<=s.y+s.h).sort((a,b)=>a.w*a.h-b.w*b.h)[0];
   doc('card',titleOf(i),itemText(i),{itemId:i.id,cardType:i.type,sectionTitle:section?.title});
  }
  found={revision:row.revision,parentId:board.parentId,docs,weight:docs.reduce((a,d)=>a+d.nt.length+d.nb.length+d.title.length+d.text.length,0)};
  put(row.id,found);return found;
 }
 function score(d,query,terms) {
  const hay=d.nt+' '+d.nb;
  if(!terms.every(t=>hay.includes(t)))return 0;
  let s=1;
  if(d.nt===query)s+=100;if(d.nt.startsWith(query))s+=45;if(d.nt.includes(query))s+=30;
  if(d.nb.includes(query))s+=12;
  if(terms.every(t=>d.nt.includes(t)))s+=15;
  if(d.kind==='board')s+=5;else if(d.kind==='section')s+=3;
  return s;
 }
 function snippet(d,query,terms) {
  if(d.kind==='board')return 'Board';
  if(d.kind==='section')return 'Section';
  if(!d.text)return friendlyType[d.cardType]||'Card';
  const folded=normalize(d.text),positions=[folded.indexOf(query),...terms.map(t=>folded.indexOf(t))].filter(n=>n>=0),start=Math.max(0,(positions.length?Math.min(...positions):0)-42);
  // Keep snippets short and plain; the client highlights matches as text, not HTML.
  return (start?'…':'')+d.text.slice(start,start+180)+(d.text.length>start+180?'…':'');
 }
 return function search(raw,{boardId,kind='all',limit=300}={}) {
  const query=normalize(String(raw||'').slice(0,200));if(!query)return [];
  const terms=[...new Set(query.split(' ').filter(Boolean))].slice(0,20),rows=summaries.all(),live=new Set(rows.map(r=>r.id));
  for(const [id,index] of cache)if(!live.has(id)){cache.delete(id);textBudget-=index.weight;}
  const titles=new Map(rows.map(row=>[row.id,row.title])),parents=new Map(rows.map(row=>[row.id,row.parentId]));
  function pathFor(id){const path=[],seen=new Set();let cur=id;while(cur&&titles.has(cur)&&!seen.has(cur)&&path.length<60){seen.add(cur);path.unshift(titles.get(cur));cur=parents.get(cur);}return path;}
  const order=(a,b)=>b.rank-a.rank||String(b.row.updated).localeCompare(String(a.row.updated))||a.d.title.localeCompare(b.d.title);
  const n=Math.max(1,Math.min(300,Number.isFinite(+limit)?Math.floor(+limit):300)),hits=[];
  // Bound both cache memory and in-flight matches even for unusually large libraries.
  for(const row of rows){
    if(boardId&&row.id!==boardId)continue;
    const index=indexed(row);if(!index)continue;
    for(const d of index.docs){
      if(kind!=='all'&&kind!==d.kind)continue;
      const rank=score(d,query,terms);if(rank)hits.push({d,row,rank});
      if(hits.length>=Math.max(600,n*4)){hits.sort(order);hits.length=n;}
    }
  }
  hits.sort(order);
  return hits.slice(0,n).map(({d,row})=>({boardId:row.id,boardTitle:row.title,title:d.title,snippet:snippet(d,query,terms),kind:d.kind,boardPath:pathFor(row.id),...(d.itemId?{itemId:d.itemId,cardType:d.cardType,sectionTitle:d.sectionTitle}:{}),...(d.sectionId?{sectionId:d.sectionId}:{}),updated:row.updated}));
 };
}

