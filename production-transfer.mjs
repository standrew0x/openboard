import { randomUUID } from 'node:crypto';
import { transferPlan, transferSelection } from './public/production-model.js';
const fail=(status,message)=>Object.assign(Error(message),{status});
export function installProductionTransfer(owner,{db,getBoard,validateBoard}) {
 const receipts=new Map();
 const commit=plans=>{
 const updated=new Date().toISOString(),normalized=plans.map(({old,next})=>({old,next:validateBoard(next)}));
 db.exec('BEGIN IMMEDIATE');
 try{
 for(const {old,next} of normalized){
  if(getBoard(old.id).revision!==old.revision)throw fail(409,'A board changed. Open its latest saved revision and try again.');
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(old.id,old.revision,JSON.stringify(old),updated);
  db.prepare('UPDATE boards SET title=?,content=?,revision=revision+1,updated=? WHERE id=?').run(next.title,JSON.stringify(next),updated,old.id);
  db.prepare('DELETE FROM history WHERE board_id=? AND revision < ?').run(old.id,old.revision-49);
 }
 db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
 };
 owner.post('/api/card-transfers',(req,res)=>{
 const {sourceId,targetId,revision,ids,mode}=req.body||{};
 if(typeof sourceId!=='string'||typeof targetId!=='string'||sourceId===targetId||!Array.isArray(ids)||!ids.length||ids.length>2000||!['move','copy'].includes(mode))throw fail(400,'Choose a different destination board and cards.');
 const source=getBoard(sourceId),target=getBoard(targetId);
 if(revision!==source.revision)throw fail(409,'The source has changed. Save and reopen it before transferring cards.');
 if(ids.some(id=>!source.items.some(i=>i.id===id)))throw fail(409,'Some selected cards are no longer on this board.');
 const moving=transferSelection(source,ids);
 // A nested-board card is a reference, never a second media/library copy. Reject cycles.
 const reaches=(id,goal,seen=new Set())=>{
 if(id===goal)return true;if(seen.has(id))return false;seen.add(id);
 const b=getBoard(id);return b.items.some(i=>i.type==='board'&&reaches(i.boardId,goal,seen));
 };
 for(const i of moving)if(i.type==='board'&&reaches(i.boardId,targetId))throw fail(400,'A nested board cannot reference itself or an ancestor.');
 const nextSource=structuredClone(source),nextTarget=structuredClone(target);
 let count;
 try{({count}=transferPlan(nextSource,nextTarget,ids,mode,randomUUID));}catch(e){throw fail(400,e.message);}
 const plans=[{old:target,next:nextTarget}];
 if(mode==='move'){
 plans.push({old:source,next:nextSource});
 for(const childId of new Set(moving.filter(i=>i.type==='board').map(i=>i.boardId))){
 const child=getBoard(childId);
 if(child.parentId!==sourceId||nextSource.items.some(i=>i.type==='board'&&i.boardId===childId))continue;
 // Keep the canonical library hierarchy acyclic as well as the nested links.
 let current=target,seen=new Set();
 while(current&&!seen.has(current.id)){if(current.id===childId)throw fail(400,'Choose a destination outside the nested board.');seen.add(current.id);current=current.parentId?getBoard(current.parentId):null;}
 if(childId===sourceId||childId===targetId)throw fail(400,'Cannot reparent this board.');
 plans.push({old:child,next:{...child,parentId:targetId}});
 }
 }
 commit(plans);
 const receipt=randomUUID();receipts.set(receipt,plans.map(({old})=>({before:old,afterRevision:old.revision+1})));
 while(receipts.size>30)receipts.delete(receipts.keys().next().value);
 res.status(201).json({receipt,count,mode,sourceId,targetId,targetTitle:target.title});
 });
 owner.post('/api/card-transfers/:id/undo',(req,res)=>{
 const receipt=receipts.get(req.params.id);if(!receipt)throw fail(404,'This transfer is no longer in the undo list. The boards retain their saved version history.');
 const plans=receipt.map(({before,afterRevision})=>{const old=getBoard(before.id);if(old.revision!==afterRevision)throw fail(409,'One of the boards has changed since the transfer. To avoid undoing newer work, use the board version history instead.');return {old,next:before};});
 commit(plans);receipts.delete(req.params.id);
 res.json({undone:true});
 });
}

