import test from 'node:test';import assert from 'node:assert/strict';import {boundsOf,snapMove,snapResize,resizeBounds,copyCards} from '../public/geometry.js';
const card=(id,x,y,w=200,h=150)=>({id,x,y,w,h,type:'text'});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('Snap threshold remains six screen pixels at 20%, 100%, and 200%',()=>{
 const a=card('a',0,0),b=card('b',400,0);
 for(const z of [.2,1,2]){const r=snapMove([a],[b],200+5/z,0,z);near(r.dx,200);assert.ok(r.guides.some(g=>g.axis==='x'));const missed=snapMove([a],[b],200+8/z,0,z);near(missed.dx,200+8/z);}
});
test('Equal-gap guides center a moving card between neighbors',()=>{
 const a=card('a',300,0),left=card('l',0,0),right=card('r',800,0);const r=snapMove([a],[left,right],98,0,1);near(r.dx,100);assert.equal(r.guides.find(g=>g.axis==='x').gap,200);
});
test('Resize guides snap the moving edge at all zoom levels and keep the opposite side fixed',()=>{
 for(const z of [.2,1,2]){const a=card('a',10,20),target=card('target',410,0),box=boundsOf([a]);const result=snapResize(box,'e',200-4/z,0,[a],[target],z,false);near(result.changed[0].w,400);near(result.changed[0].x,10);assert.ok(result.guides.some(g=>g.axis==='x'));}
});
test('Proportional resizing preserves relative geometry and aspect ratio',()=>{
 const a=card('a',20,30),b=card('b',320,90,240,180),box=boundsOf([a,b]);const r=resizeBounds(box,'se',box.w,box.h,[a,b],true);near(r[0].w/a.w,2);near(r[1].w/b.w,2);near(r[1].h/b.h,2);near(r[1].x-r[0].x,600);near(r[1].y-r[0].y,120);
});
test('Copying cards remaps group, column and connector IDs while retaining media identity and annotation',()=>{
 let n=0;const image={...card('image',10,20),type:'image',asset:'same-asset',annotation:{rotation:90},groupId:'g'},note={...card('note',300,30),groupId:'g'},column={...card('column',600,0),type:'column'},member={...card('member',616,66),columnId:'column'};const copy=copyCards([image,note,column,member],[{id:'line',from:'image',to:'note'}],()=>`new${++n}`,100,50);
 assert.equal(copy.items[0].asset,image.asset);assert.deepEqual(copy.items[0].annotation,image.annotation);assert.equal(copy.items[0].groupId,copy.items[1].groupId);assert.notEqual(copy.items[0].groupId,'g');assert.equal(copy.items[3].columnId,copy.items[2].id);assert.equal(copy.connections[0].from,copy.items[0].id);assert.equal(copy.connections[0].to,copy.items[1].id);near(copy.items[0].x,110);
});
