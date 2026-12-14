import test from 'node:test';
import assert from 'node:assert/strict';
import {planLayout,tidyOptions,visualRows,gridColumns} from '../public/smart-layout.js';
const card=(id,x,y,w=200,h=150)=>({id,x,y,w,h}),p=(x,y)=>({x,y});
const options={gapX:20,gapY:40,linked:false,columns:2,align:'start'};
const cards=[card('a',40,80,180,120),card('b',370,100,260,200),card('c',50,390,220,160),card('d',430,410,120,100)];
test('Grid uses row and column maximum dimensions without resizing mixed cards',()=>{const copy=structuredClone(cards),result=planLayout('grid',cards,options);
 assert.deepEqual([...result],[['a',p(40,80)],['b',p(280,80)],['c',p(40,320)],['d',p(280,320)]]);assert.deepEqual(cards,copy);
});
test('Auto columns based on original aspect and card sizes can be overridden',()=>{
 assert.equal(gridColumns(cards,tidyOptions({...options,columns:3}),{w:600,h:400}),3);
 assert.ok(gridColumns(cards,tidyOptions({...options,columns:0}),{w:600,h:400})>=2);
});
test('Row and column use visual axis, cross alignment and independent spacing',()=>{const result=planLayout('row',cards,{...options,align:'center'});
 let x=40;for(const id of ['a','c','b','d']){const c=cards.find(i=>i.id===id);assert.deepEqual(result.get(id),p(x,80+(200-c.h)/2));x+=c.w+20;}
 const vertical=planLayout('column',cards,{...options,align:'end'});let y=80;for(const id of ['a','b','c','d']){const c=cards.find(i=>i.id===id);assert.deepEqual(vertical.get(id),p(40+260-c.w,y));y+=c.h+40;}
});
test('Tidy preserves approximate handwritten rows and packs actual widths rather than global tracks',()=>{assert.deepEqual(visualRows(cards).map(row=>row.map(c=>c.id)),[['a','b'],['c','d']]);const result=planLayout('tidy',cards,options);assert.deepEqual([...result],[['a',p(40,80)],['b',p(240,80)],['c',p(40,320)],['d',p(280,320)]]);});
test('Layout is deterministic for tied positions and clamped local preferences',()=>{const list=[card('b',0,0),card('a',0,0)];assert.deepEqual([...planLayout('grid',list,options)],[...planLayout('grid',[...list].reverse(),options)]);assert.deepEqual(tidyOptions({gapX:2000,gapY:-5,linked:false,columns:500,align:'bad'}),{gapX:1000,gapY:0,linked:false,columns:100,align:'start'});assert.equal(tidyOptions({gapX:45,gapY:2}).gapY,45);});
test('Atomic group bounds and collapsed height are respected by the layout planner',()=>{const group={id:'group',type:'group',x:50,y:90,w:440,h:280,members:[card('g1',50,90),card('g2',260,170)]};const result=planLayout('row',[group,card('solo',600,400,200,150)],options);assert.deepEqual(result.get('group'),p(50,90));assert.deepEqual(result.get('solo'),p(510,90));});

