import {visibleHeight} from './board-view.js';
const itemBox=i=>({x:i.x,y:i.y,right:i.x+i.w,bottom:i.y+visibleHeight(i)});
export const boundsOf=items=>{
 if(!items.length)return null;
 let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
 for(const i of items){if(i.x<x)x=i.x;if(i.y<y)y=i.y;const r=i.x+i.w,b=i.y+visibleHeight(i);if(r>right)right=r;if(b>bottom)bottom=b;}
 return {x,y,right,bottom,w:right-x,h:bottom-y};
};
export const intersects=(a,b)=>a.x<=b.right&&a.right>=b.x&&a.y<=b.bottom&&a.bottom>=b.y;
export const rectOf=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),right:Math.max(a.x,b.x),bottom:Math.max(a.y,b.y)});
export function snapMove(moving,others,dx,dy,zoom,threshold=6){
 const box=boundsOf(moving);if(!box)return{dx,dy,guides:[]};const limit=threshold/zoom,boxes=others.map(itemBox);
 const choices=(axis,delta)=>{
  const isX=axis==='x',start=isX?box.x:box.y,end=isX?box.right:box.bottom,orthStart=isX?box.y+dy:box.x+dx,orthEnd=isX?box.bottom+dy:box.right+dx;
  const edges=[start+delta,(start+end)/2+delta,end+delta];let best=null,left=null,right=null;
  for(const b of boxes){const a=isX?b.x:b.y,z=isX?b.right:b.bottom,oa=isX?b.y:b.x,oz=isX?b.bottom:b.right;
   if(oz<orthStart-160/zoom||oa>orthEnd+160/zoom)continue;
   if(oa<=orthEnd&&oz>=orthStart){if(z<=edges[0]+limit&&(!left||z>left.z))left={a,z,oa,oz};if(a>=edges[2]-limit&&(!right||a<right.a))right={a,z,oa,oz};}
   for(const anchor of [a,(a+z)/2,z])for(const edge of edges){const dist=anchor-edge;if(Math.abs(dist)<=limit&&(!best||Math.abs(dist)<Math.abs(best.delta)))best={axis,at:anchor,delta:dist,from:Math.min(oa,orthStart),to:Math.max(oz,orthEnd)};}
  }
  // When between two neighboring cards, also offer a centered, equal-edge gap.
  if(left&&right&&right.a-left.z>=end-start){const gap=(right.a-left.z-(end-start))/2,dist=left.z+gap-edges[0];if(Math.abs(dist)<=limit&&(!best||Math.abs(dist)<Math.abs(best.delta)))best={axis,at:left.z+gap,delta:dist,from:Math.min(left.oa,right.oa,orthStart),to:Math.max(left.oz,right.oz,orthEnd),gap};}
  return best;
 };
 const x=choices('x',dx),y=choices('y',dy);return {dx:dx+(x?.delta||0),dy:dy+(y?.delta||0),guides:[x,y].filter(Boolean)};
}
export function resizeBounds(box,handle,dx,dy,items,proportional=false){
 const west=handle.includes('w'),east=handle.includes('e'),north=handle.includes('n'),south=handle.includes('s');
 const minX=Math.max(...items.map(i=>140/i.w)),minY=Math.max(...items.map(i=>100/i.h));
 const maxX=Math.min(...items.map(i=>4000/i.w)),maxY=Math.min(...items.map(i=>4000/i.h));
 let sx=(box.w+(east?dx:west?-dx:0))/box.w,sy=(box.h+(south?dy:north?-dy:0))/box.h;
 if(proportional){let s=west||east?north||south?Math.abs(sx-1)>Math.abs(sy-1)?sx:sy:sx:sy;s=Math.max(Math.max(minX,minY),Math.min(Math.min(maxX,maxY),s));sx=sy=s;}
 else{sx=Math.min(maxX,Math.max(minX,sx));sy=Math.min(maxY,Math.max(minY,sy));}
 const x=west?box.right-box.w*sx:!east&&proportional?box.x+(box.w-box.w*sx)/2:box.x,y=north?box.bottom-box.h*sy:!south&&proportional?box.y+(box.h-box.h*sy)/2:box.y;
 return items.map(i=>({id:i.id,x:x+(i.x-box.x)*sx,y:y+(i.y-box.y)*sy,w:i.w*sx,h:i.h*sy}));
}
export function snapResize(box,handle,dx,dy,items,others,zoom,proportional=false){
 let changed=resizeBounds(box,handle,dx,dy,items,proportional),next=boundsOf(changed.map((v,n)=>({...items[n],...v})));const limit=6/zoom,axes=[],boxes=others.map(itemBox);
 for(const [axis,min,max,side] of [['x','x','right',handle.includes('w')?'w':handle.includes('e')?'e':''],['y','y','bottom',handle.includes('n')?'n':handle.includes('s')?'s':'']]){
  if(!side)continue;const edge=next[side==='w'||side==='n'?min:max],isX=axis==='x',orthoMin=isX?'y':'x',orthoMax=isX?'bottom':'right';let best=null;
  for(const b of boxes){if(b[orthoMax]<next[orthoMin]-160/zoom||b[orthoMin]>next[orthoMax]+160/zoom)continue;for(const at of [b[min],(b[min]+b[max])/2,b[max]]){const delta=at-edge;if(Math.abs(delta)<=limit&&(!best||Math.abs(delta)<Math.abs(best.delta)))best={axis,at,delta,side,from:Math.min(b[orthoMin],next[orthoMin]),to:Math.max(b[orthoMax],next[orthoMax])};}}
  if(best)axes.push(best);
 }
 if(!axes.length)return{changed,guides:[]};
 if(proportional){const a=axes.sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta))[0],dimension=a.axis==='x'?'w':'h',scale=(next[dimension]+(a.side==='w'||a.side==='n'?-a.delta:a.delta))/box[dimension];dx=handle.includes('w')?box.w*(1-scale):handle.includes('e')?box.w*(scale-1):0;dy=handle.includes('n')?box.h*(1-scale):handle.includes('s')?box.h*(scale-1):0;axes.splice(0,axes.length,a);}else for(const a of axes){if(a.axis==='x')dx+=a.delta;else dy+=a.delta;}
 changed=resizeBounds(box,handle,dx,dy,items,proportional);return{changed,guides:axes};
}
export function copyCards(items,connections,uid,dx=0,dy=0){
 const ids=new Map(items.map(i=>[i.id,uid()])),groups=new Map();
 for(const item of items)if(item.groupId&&!groups.has(item.groupId))groups.set(item.groupId,uid());
 const copies=items.map(i=>{const c={...structuredClone(i),id:ids.get(i.id),x:i.x+dx,y:i.y+dy,locked:false};delete c.removedAt;if(c.columnId&&ids.has(c.columnId))c.columnId=ids.get(c.columnId);else delete c.columnId;if(c.groupId)c.groupId=groups.get(c.groupId);return c;});
 return {items:copies,connections:connections.filter(l=>ids.has(l.from)&&ids.has(l.to)).map(l=>({...structuredClone(l),id:uid(),from:ids.get(l.from),to:ids.get(l.to)})),ids};
}
