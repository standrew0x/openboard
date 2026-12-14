import {visibleHeight} from './board-view.js';

// Columns are layout units; their members follow without being aligned twice.
export function arrangeSelection(board, selected, locked, action) {
 const units=board.items.filter(i=>selected.has(i.id)&&!locked(i)&&!i.columnId);
 const distribute=action.startsWith('distribute-');
 if(units.length<(distribute?3:2))return false;
 const x0=Math.min(...units.map(i=>i.x)),x1=Math.max(...units.map(i=>i.x+i.w));
 const y0=Math.min(...units.map(i=>i.y)),y1=Math.max(...units.map(i=>i.y+visibleHeight(i)));
 const positions=new Map();
 if(distribute){
  const horizontal=action==='distribute-x',axis=horizontal?'x':'y',size=i=>horizontal?i.w:visibleHeight(i);
  const sorted=[...units].sort((a,b)=>a[axis]-b[axis]||a.id.localeCompare(b.id));
  const first=sorted[0],last=sorted.at(-1),gap=Math.max(0,(last[axis]+size(last)-first[axis]-sorted.reduce((sum,i)=>sum+size(i),0))/(sorted.length-1));
  let cursor=first[axis];for(const i of sorted){positions.set(i.id,{[axis]:cursor});cursor+=size(i)+gap;}
 }else for(const i of units){
  const next={};
  if(action==='left')next.x=x0;else if(action==='center')next.x=(x0+x1-i.w)/2;else if(action==='right')next.x=x1-i.w;
  else if(action==='top')next.y=y0;else if(action==='middle')next.y=(y0+y1-visibleHeight(i))/2;else if(action==='bottom')next.y=y1-visibleHeight(i);
  else return false;
  positions.set(i.id,next);
 }
 for(const i of units){const next=positions.get(i.id),dx=(next.x??i.x)-i.x,dy=(next.y??i.y)-i.y;i.x+=dx;i.y+=dy;
  if(i.type==='column')for(const member of board.items.filter(m=>m.columnId===i.id)){member.x+=dx;member.y+=dy;}
 }
 return true;
}
