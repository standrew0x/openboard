import { boundsOf, copyCards } from './geometry.js';
export const templates = [
 ['blank','Blank board','Start with a clean canvas.'],
 ['mood','Moodboard','Visual direction, palette and references.'],
 ['story','Storyboard / shot plan','Plan six shots, action and timing.'],
 ['script','Script + references','Keep script beats beside supporting references.'],
 ['brief','Creative brief','Clarify the objective, deliverables and schedule.']
];
const palettes={neutral:'#ffffff',blue:'#e1eaf4',sage:'#e4efdf',amber:'#fff3c8',rose:'#f5e4de'};
const layouts={
 mood:[['Visual direction','blue',[['Concept','What feeling or visual idea should the project communicate?'],['Palette & texture','Collect colors, patterns and materials here.']]],['Reference wall','sage',[['Image references','Drop images or video beside this note.'],['Motion reference','Paste links to pacing, transitions or camera movement.']]]],
 story:[['Act 1 — Set up','blue',[['01 / Opening','Action, framing, movement, duration'],['02 / Establish','Action, framing, movement, duration']]],['Act 2 — Develop','sage',[['03 / Detail','Action, framing, movement, duration'],['04 / Turning point','Action, framing, movement, duration']]],['Act 3 — Resolve','amber',[['05 / Payoff','Action, framing, movement, duration'],['06 / Closing','Action, framing, movement, duration']]]],
 script:[['Script beats','blue',[['Opening','Hook, voiceover or interview soundbite'],['Body','Key points and supporting moments'],['Ending','Call to action or closing beat']]],['Reference shelf','sage',[['Visual references','Add frame references and links'],['Audio references','Add music, source links and cue notes']]]],
 brief:[['Project overview','blue',[['Objective','What are we making, and why?'],['Audience','Who is it for? What do they need to feel or do?']]],['Creative direction','sage',[['Message & tone','Core idea, visual language and constraints'],['References','Add examples and inspiration']]],['Production plan','amber',[['Deliverables','Formats, dimensions, versions and owners'],['Milestones','Dates, approvals and next steps']]]]
};
export function templateSeed(kind,uid,includeSections=true,offset={x:0,y:0}) {
 const items=[],sections=[];
 (layouts[kind]||[]).forEach(([title,tone,cards],i)=>{
 const x=offset.x+80+i*710,y=offset.y+80;
 if(includeSections)sections.push({id:uid(),title,x,y,w:670,h:Math.max(500,120+cards.length*240),tone,collapsed:false});
 cards.forEach(([name,body],j)=>items.push({id:uid(),type:'text',x:x+35,y:y+80+j*240,w:600,h:210,color:palettes[tone],fontSize:20,html:'<h2>'+name+'</h2><p>'+body+'</p>',caption:''}));
 });
 return {items,sections,connections:[],views:[]};
}
export const stylePresets=[{title:'Clean note',color:'#ffffff',fontSize:20},{title:'Emphasis',color:'#fff3c8',fontSize:28},{title:'Research',color:'#e1eaf4',fontSize:18},{title:'Direction',color:'#e4efdf',fontSize:24},{title:'Feedback',color:'#f5e4de',fontSize:20}];
export function transferSelection(board,ids) {
 const selected=new Set(ids);let previous=0;
 while(previous!==selected.size){
 previous=selected.size;
 for(const item of board.items){if(selected.has(item.id)){if(item.columnId)selected.add(item.columnId);if(item.groupId)for(const i of board.items)if(i.groupId===item.groupId)selected.add(i.id);}
 if(item.columnId&&selected.has(item.columnId))selected.add(item.id);}
 }
 return board.items.filter(i=>selected.has(i.id));
}
export function destinationOffset(board,moving) {
 const source=boundsOf(moving),target=boundsOf([...board.items,...(board.sections||[])]);
 return {dx:(target?.x??80)-source.x,dy:(target?target.bottom+80:80)-source.y};
}
export function transferPlan(source,target,ids,mode,uid) {
 const moving=transferSelection(source,ids);
 if(!moving.length)throw Error('Select cards to transfer.');
 const actual=new Set(moving.map(i=>i.id));
 if(mode==='move'&&moving.some(i=>i.locked))throw Error('Unlock selected cards or copy them instead.');
 if(target.items.length+moving.length>2000)throw Error('The destination board is full.');
 const offset=destinationOffset(target,moving);
 const copies=copyCards(moving,source.connections||[],uid,offset.dx,offset.dy);
 target.items.push(...copies.items);
 target.connections=[...(target.connections||[]),...copies.connections];
 if(mode==='move'){
 source.items=source.items.filter(i=>!actual.has(i.id));
 source.connections=(source.connections||[]).filter(l=>!actual.has(l.from)&&!actual.has(l.to));
 }
 return {moving,count:moving.length};
}
export function placeBurrow(board,fresh,uid) {
 if(!fresh.length)return;
 const sections=board.sections??=[],bottom=Math.max(0,...board.items.map(i=>i.y+i.h),...sections.map(i=>i.y+i.h));
 let target=sections.find(s=>s.id===board.burrowDestination&&!s.collapsed);
 const existing=sections.find(s=>s.title==='Inbox · Burrow'&&!s.collapsed);
 target??=existing;
 if(!target&&sections.length<200){target={id:uid(),title:'Inbox · Burrow',tone:'sage',x:40,y:bottom+60,w:1550,h:200,collapsed:false};sections.push(target);}
 if(!target){fresh.forEach((card,index)=>board.items.push({id:uid(),x:80+index%3*500,y:bottom+40+Math.floor(index/3)*410,w:470,h:380,color:'#ffffff',fontSize:20,html:'',...card}));return;}
 const cols=Math.max(1,Math.min(3,Math.floor((target.w-36)/500))),w=Math.min(470,target.w-36),h=380;
 const contains=i=>i.x+i.w/2>=target.x&&i.x+i.w/2<=target.x+target.w&&i.y+i.h/2>=target.y&&i.y+i.h/2<=target.y+target.h;
 let y=Math.max(target.y+76,...board.items.filter(contains).map(i=>i.y+i.h+30));
 const occupied=(x,y,w,h)=>board.items.some(i=>x<i.x+i.w+12&&x+w+12>i.x&&y<i.y+i.h+12&&y+h+12>i.y);
 for(let n=0;n<fresh.length;n++){
 let col=n%cols,x=target.x+18+col*(w+30);
 if(col===0&&n)y+=h+30;
 while(occupied(x,y,w,h))y+=h+30;
 board.items.push({id:uid(),x,y,w,h,color:'#ffffff',fontSize:20,html:'',...fresh[n]});
 }
 target.h=Math.max(target.h,y+h+34-target.y);
}

