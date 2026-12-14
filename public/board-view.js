export const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const visibleHeight = i => i.type==='column'&&i.collapsed ? 62 : i.h;
export function layoutColumns(board) {
  for(const column of board.items.filter(i=>i.type==='column')) {
    let y=column.y+66;
    const members=board.items.filter(i=>i.columnId===column.id).sort((a,b)=>(a.order||0)-(b.order||0));
    for(const [n,item] of members.entries()){item.order=n;item.x=column.x+16;item.y=y;item.w=Math.max(140,column.w-32);y+=item.h+22;}
    column.h=Math.max(column.h,160,y-column.y+12);
  }
}
export function sectionContains(board,section,item){
 const root=item.columnId?board.items.find(i=>i.id===item.columnId)||item:item;
 const inside=i=>i.x+i.w/2>=section.x&&i.x+i.w/2<=section.x+section.w&&i.y+visibleHeight(i)/2>=section.y&&i.y+visibleHeight(i)/2<=section.y+section.h;
 // Freeform groups and columns remain intact even if they straddle a section edge.
 return root.groupId?board.items.some(i=>i.groupId===root.groupId&&inside(i)):inside(root);
}
export function isHidden(board,item) {return !!(item.columnId&&board.items.find(c=>c.id===item.columnId)?.collapsed)||(board.sections||[]).some(s=>s.collapsed&&sectionContains(board,s,item));}
export function connectionSVG(board,hidden=()=>false,interactive=false) {
  const items=new Map(board.items.map(i=>[i.id,i]));
  return (board.connections||[]).map(c=>{
    const a=items.get(c.from),b=items.get(c.to);if(!a||!b||isHidden(board,a)||isHidden(board,b)||hidden(a)||hidden(b))return '';
    const ac={x:a.x+a.w/2,y:a.y+visibleHeight(a)/2},bc={x:b.x+b.w/2,y:b.y+visibleHeight(b)/2};
    const dx=bc.x-ac.x,dy=bc.y-ac.y;if(!dx&&!dy)return '';
    const edge=(i,p,x,y)=>{const scale=1/Math.max(Math.abs(x)/(i.w/2),Math.abs(y)/(visibleHeight(i)/2));return{x:p.x+x*scale,y:p.y+y*scale};};
    const s=edge(a,ac,dx,dy),t=edge(b,bc,-dx,-dy),mx=(s.x+t.x)/2,my=(s.y+t.y)/2;
    const d=c.curved?`M ${s.x} ${s.y} C ${mx} ${s.y},${mx} ${t.y},${t.x} ${t.y}`:`M ${s.x} ${s.y} L ${t.x} ${t.y}`;
    const color=/^#[a-f\d]{6}$/i.test(c.color)?c.color:'#64786b';
    return `<defs><marker id="arrow-${escape(c.id)}" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L9,3 L0,6 Z" fill="${color}"/></marker></defs><path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" ${c.arrow?`marker-end="url(#arrow-${escape(c.id)})"`:''}/>${interactive?`<path data-connection="${escape(c.id)}" d="${d}" fill="none" stroke="transparent" />`: ''}${c.label?`<text x="${mx}" y="${my-10}" text-anchor="middle" stroke="#f3f2ed" stroke-width="6" paint-order="stroke" fill="${color}" font-family="Segoe UI,sans-serif" font-size="15">${escape(c.label)}</text>`:''}`;
  }).join('');
}
export function drawAnnotation(canvas,img,a={},maxSide=4096) {
  const c=a.crop||{x:0,y:0,w:1,h:1},rotation=a.rotation||0,iw=img.naturalWidth,ih=img.naturalHeight;if(!iw||!ih)return;
  const scale=Math.min(1,maxSide/Math.max(iw,ih));
  const original=document.createElement('canvas');original.width=Math.max(1,Math.round(iw*scale));original.height=Math.max(1,Math.round(ih*scale));
  const ctx=original.getContext('2d');
  // Apply color adjustments to source pixels before any markup, preserving ink colors.
  const adj=a.adjustments||{},factor=k=>1+Math.max(-100,Math.min(100,Number.isFinite(adj[k])?adj[k]:0))/100;
  ctx.save();if(adj.brightness||adj.contrast||adj.saturation)ctx.filter='brightness('+factor('brightness')+') contrast('+factor('contrast')+') saturate('+factor('saturation')+')';
  ctx.drawImage(img,0,0,original.width,original.height);ctx.restore();
  ctx.save();ctx.scale(original.width/1000,original.height/1000);ctx.lineCap='round';ctx.lineJoin='round';
  for(const stroke of a.strokes||[]){ctx.strokeStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.beginPath();for(const [n,p]of stroke.points.entries())n?ctx.lineTo(...p):ctx.moveTo(...p);ctx.stroke();}ctx.restore();
  const w=Math.max(1,original.width*c.w),h=Math.max(1,original.height*c.h),swap=rotation===90||rotation===270;
  canvas.width=Math.round(swap?h:w);canvas.height=Math.round(swap?w:h);const out=canvas.getContext('2d');out.translate(canvas.width/2,canvas.height/2);out.rotate(rotation*Math.PI/180);out.drawImage(original,original.width*c.x,original.height*c.y,w,h,-w/2,-h/2,w,h);
}
