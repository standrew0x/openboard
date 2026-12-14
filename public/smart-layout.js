// Deterministic selection layout: no card is resized or mutated here.
// The caller supplies freeform groups/columns as atomic bounding boxes.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const number=(v,fallback)=>Number.isFinite(Number(v))?Number(v):fallback;
export const tidyOptions=(value={})=>{
 const x=clamp(number(value.gapX,24),0,1000),linked=value.linked!==false;
 return {gapX:x,gapY:linked?x:clamp(number(value.gapY,24),0,1000),linked,
   columns:clamp(Math.floor(number(value.columns,0)),0,100),align:['start','center','end'].includes(value.align)?value.align:'start'};
};
const stable=(a,b)=>String(a.id).localeCompare(String(b.id));
const horizontal=(a,b)=>a.x-b.x||a.y-b.y||stable(a,b);
const vertical=(a,b)=>a.y-b.y||a.x-b.x||stable(a,b);
const offset=(free,align)=>align==='center'?free/2:align==='end'?free:0;
export const isLayoutAction=action=>['row','column','grid','tidy'].includes(action);
// Read existing rows by top or center alignment, tolerating hand-positioned
// jitter while keeping clearly separated rows distinct. Sorting is stable.
export function visualRows(units){
 const rows=[];
 for(const item of [...units].sort(vertical)){
  const row=rows.at(-1),height=row?.reference.h||0,limit=Math.max(18,Math.min(height,item.h)*.52);
  const topClose=row&&Math.abs(item.y-row.reference.y)<=limit;
  const centerClose=row&&Math.abs(item.y+item.h/2-(row.reference.y+height/2))<=limit;
  if(row&&(topClose||centerClose)){row.items.push(item);if(item.h>row.reference.h)row.reference=item;}
  else rows.push({reference:item,items:[item]});
 }
 return rows.map(row=>row.items.sort(horizontal));
}
export function gridColumns(units, options, box){
 if(options.columns)return Math.min(units.length,options.columns);
 const n=units.length,avgW=units.reduce((sum,i)=>sum+i.w,0)/n,avgH=units.reduce((sum,i)=>sum+i.h,0)/n;
 const target=clamp(box.w/Math.max(1,box.h),.75,1.8),ideal=Math.sqrt(n*target*(avgH+options.gapY)/(avgW+options.gapX));
 return clamp(Math.round(ideal),1,n);
}
export function planLayout(action,units,rawOptions={}){
 const result=new Map();if(!units.length||!isLayoutAction(action))return result;
 const options=tidyOptions(rawOptions),{gapX,gapY,align}=options,x0=Math.min(...units.map(i=>i.x)),y0=Math.min(...units.map(i=>i.y));
 const bounds={x:x0,y:y0,w:Math.max(...units.map(i=>i.x+i.w))-x0,h:Math.max(...units.map(i=>i.y+i.h))-y0};
 const put=(item,x,y)=>result.set(item.id,{x,y});
 if(action==='row'||action==='column'){
  const row=action==='row',sorted=[...units].sort(row?horizontal:vertical),cross=Math.max(...sorted.map(i=>row?i.h:i.w));
  let cursor=row?x0:y0;
  for(const i of sorted){put(i,row?cursor:x0+offset(cross-i.w,align),row?y0+offset(cross-i.h,align):cursor);cursor+=(row?i.w+gapX:i.h+gapY);}
  return result;
 }
 const visual=visualRows(units);
 if(action==='tidy'){
  let y=y0;for(const row of visual){const rowHeight=Math.max(...row.map(i=>i.h));let x=x0;for(const i of row){put(i,x,y+offset(rowHeight-i.h,align));x+=i.w+gapX;}y+=rowHeight+gapY;}
  return result;
 }
 const count=gridColumns(units,options,bounds),ordered=visual.flat(),rows=[];
 for(let n=0;n<ordered.length;n+=count)rows.push(ordered.slice(n,n+count));
 const widths=Array(count).fill(0),heights=rows.map(row=>Math.max(...row.map(i=>i.h)));
 for(const row of rows)for(const [c,i] of row.entries())widths[c]=Math.max(widths[c],i.w);
 let y=y0;for(const [r,row] of rows.entries()){let x=x0;for(const [c,i] of row.entries()){put(i,x+offset(widths[c]-i.w,align),y+offset(heights[r]-i.h,align));x+=widths[c]+gapX;}y+=heights[r]+gapY;}
 return result;
}

