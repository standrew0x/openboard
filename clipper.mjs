import {randomBytes, createHash, timingSafeEqual} from 'node:crypto';
import {normalizeLinkURL} from './public/links.js';
import yazl from 'yazl';
import {fileURLToPath} from 'node:url';
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (status,message) => Object.assign(Error(message),{status});
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Separate, append-only capabilities. Neither the owner key nor board content is returned.
export function installClipper(owner,{db,createBoard,getBoard,saveBoard,randomUUID}) {
  db.exec('CREATE TABLE IF NOT EXISTS clippers(id TEXT PRIMARY KEY, hash TEXT NOT NULL, extension TEXT NOT NULL, created TEXT NOT NULL)');
  let pairing = null;
  owner.get('/api/clipper/download',(req,res)=>{
    res.type('application/zip').set('Content-Disposition','attachment; filename="Openboard-Clipper-1.5.0.zip"');
    const archive=new yazl.ZipFile();archive.on('error',e=>res.destroy(e));archive.outputStream.pipe(res);
    for(const name of ['manifest.json','popup.html','popup.js','popup.css','worker.js','README.txt'])archive.addFile(fileURLToPath(new URL('./clipper/'+name,import.meta.url)),name);
    archive.end();
  });
  owner.post('/api/clipper/pairing',(req,res)=>{
    pairing={code:randomBytes(12).toString('hex'),expires:Date.now()+5*60000,attempts:0};
    res.json({code:pairing.code,expires:pairing.expires});
  });
  owner.get('/api/clipper',(req,res)=>res.json(db.prepare('SELECT id,extension,created FROM clippers').all()));
  owner.delete('/api/clipper/:id',(req,res)=>{db.prepare('DELETE FROM clippers WHERE id=?').run(req.params.id);res.json({revoked:true});});
  owner.use('/clip',(req,res,next)=>{
    const ext=req.headers['x-openboard-extension'];
    if(!/^[a-p]{32}$/.test(ext||'') || req.headers.origin!==`chrome-extension://${ext}`) return next(fail(403,'Use the Openboard clipper extension.'));
    // Every route is POST, so browsers send Origin. No wildcard CORS or owner API exception.
    if(req.path==='/pair') return next();
    const token=String(req.headers['x-openboard-clipper']||'');
    if(!/^[a-f\d]{64}$/.test(token)||!db.prepare('SELECT id FROM clippers WHERE hash=? AND extension=?').get(hash(token),ext))return next(fail(401,'Pair this browser with Openboard again.'));
    next();
  });
  owner.post('/clip/pair',(req,res)=>{
    const code=String(req.body.code||'');
    if(!pairing||pairing.expires<Date.now()||++pairing.attempts>12||!/^[a-f\d]{24}$/.test(code)||!timingSafeEqual(Buffer.from(code),Buffer.from(pairing.code)))throw fail(403,'The pairing code is invalid or expired. Generate a new code in Openboard.');
    const token=randomBytes(32).toString('hex'),id=randomUUID();
    db.prepare('INSERT INTO clippers VALUES(?,?,?,?)').run(id,hash(token),req.headers['x-openboard-extension'],new Date().toISOString());pairing=null;
    res.json({token});
  });
  owner.post('/clip/boards',(req,res)=>res.json(db.prepare('SELECT id,title FROM boards ORDER BY updated DESC').all()));
  owner.post('/clip/disconnect',(req,res)=>{db.prepare('DELETE FROM clippers WHERE hash=?').run(hash(req.headers['x-openboard-clipper']));res.json({revoked:true});});
  owner.post('/clip/save',(req,res)=>{
    const board=getBoard(String(req.body.boardId)),url=normalizeLinkURL(req.body.url),title=String(req.body.title||new URL(url).hostname).slice(0,160),text=String(req.body.text||'').slice(0,15000);
    if(board.items.length>=1999)throw fail(400,'This board is full. Choose another board.');
    const bottom=Math.max(0,...board.items.map(i=>i.y+i.h))+40;
    const base={id:randomUUID(),x:80,y:bottom,w:420,h:300,color:'#ffffff',fontSize:20,caption:'',html:''};
    if(text) board.items.push({...base,type:'text',html:`<p>${escape(text).replace(/\n/g,'<br>')}</p>`,caption:url});
    const link={...base,id:randomUUID(),x:text?540:80,type:'link',url,title,caption:text?'Source of clipped text':''};
    if(['image','video'].includes(req.body.kind)){link.preview={canonical:url,kind:req.body.kind,media:url,title};link.h=400;link.w=480;}
    board.items.push(link);
    const saved=saveBoard(board.id,board);res.status(201).json({boardId:saved.id,title:saved.title,itemId:link.id});
  });
}
