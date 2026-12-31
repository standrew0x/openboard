import express from 'express';
import Busboy from 'busboy';
import yazl from 'yazl';
import yauzl from 'yauzl';
import sanitize from 'sanitize-html';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { TokenStore, resolveToken } from './token-store.mjs';
import { openDatabase } from './database.mjs';
import { normalizeLinkURL } from './public/links.js';
import { cleanPreview } from './public/embeds.js';
import { previewLink } from './preview.mjs';
import {extendItem, extendBoard, allItems, publicBoard, itemText} from './board-model.mjs';
import {normalizeTypography} from './public/typography.js';
import {installClipper} from './clipper.mjs';
import {installBurrowBridge} from './burrow-bridge.mjs';
import {installProductionTransfer} from './production-transfer.mjs';
import {createLibrarySearch} from './library-search.mjs';
import {createSpeech} from './speech.mjs';
import {sendTextExport} from './text-export.mjs';
import {scopedExportBoard} from './public/export-scope.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DATA = path.resolve(process.env.OPENBOARD_DATA || path.join(ROOT, 'data'));
const PORT = Number(process.env.OPENBOARD_PORT || 47831);
const VIEW_PORT = Number(process.env.OPENBOARD_VIEW_PORT || 47832);
const ASSETS = path.join(DATA, 'media'), TEMP = path.join(DATA, 'incoming');
for (const dir of [DATA, ASSETS, TEMP]) fs.mkdirSync(dir, { recursive: true });
const db = openDatabase(path.join(DATA, 'boards.sqlite'), 'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
db.exec(`CREATE TABLE IF NOT EXISTS boards(id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, revision INTEGER NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS history(board_id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL, saved TEXT NOT NULL, PRIMARY KEY(board_id, revision));`);
db.exec('CREATE TABLE IF NOT EXISTS board_trash(id TEXT PRIMARY KEY,title TEXT NOT NULL,deleted TEXT NOT NULL,payload TEXT NOT NULL)');
const assetColumns = new Set(db.prepare('PRAGMA table_info(assets)').all().map(column => column.name));
for (const [column,type] of [['storage',"TEXT NOT NULL DEFAULT 'copy'"],['source_path','TEXT'],['source_mtime','REAL']]) if(!assetColumns.has(column)) db.exec(`ALTER TABLE assets ADD COLUMN ${column} ${type}`);
db.exec('CREATE TABLE IF NOT EXISTS link_previews(url TEXT PRIMARY KEY, content TEXT NOT NULL, updated INTEGER NOT NULL)');
const secret = randomBytes(32).toString('hex');
const tokenStore = new TokenStore();
async function tokenStatus() { return { ...await tokenStore.status(), environmentAvailable: !!process.env.NGROK_AUTHTOKEN }; }
const shares = new Map(), sessions = new Map();
let tunnel = null, tunnelURL = null, ownerServer, viewerServer, stopping = false, shareBusy = false;
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const cleanHTML = html => sanitize(String(html || '').slice(0, 200000), {
  allowedTags: ['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'blockquote'], allowedAttributes: {}, transformTags:{strike:'s'},
});
const number = (x, lo, hi, fallback) => Number.isFinite(Number(x)) ? Math.max(lo, Math.min(hi, Number(x))) : fallback;
const colors = ['#ffffff', '#fff3c8', '#e4efdf', '#f5e4de', '#e1eaf4', '#ede5f5'];
function validateBoard(input, checkAssets = true) {
  if (!input || !Array.isArray(input.items) || input.items.length > 2000) throw fail(400, 'A board can hold up to 2,000 items.');
  const validateItems = source => {
  if(source.length>2000)throw fail(400,'A board can hold up to 2,000 cards in its trash. Restore or empty some first.');
  const used = new Set();
  return source.map(item => {
    if (!['text', 'image', 'video', 'audio', 'link', 'column', 'board', 'tasks'].includes(item.type) || typeof item.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(item.id) || used.has(item.id)) throw fail(400, 'Invalid or duplicate board item.');
    used.add(item.id);
    const result = { id: item.id, type: item.type, x: number(item.x, -1e7, 1e7, 0), y: number(item.y, -1e7, 1e7, 0), w: number(item.w, 140, 4000, 300), h: number(item.h, 100, 4000, 220), color: colors.includes(item.color) ? item.color : colors[0], fontSize: number(item.fontSize, 12, 96, 20), html: item.type === 'text' ? cleanHTML(item.html) : '', caption: String(item.caption || '').slice(0, 500) };
    if(item.type==='text')Object.assign(result,normalizeTypography(item));
    if (item.type === 'link') {
      try { result.url = normalizeLinkURL(item.url); } catch (error) { throw fail(400, error.message); }
      result.title = String(item.title || '').trim().slice(0, 160) || new URL(result.url).hostname;
      const preview=cleanPreview(item.preview);if(preview)result.preview=preview;
    }
    if (['image', 'video', 'audio'].includes(item.type)) {
      if (!/^[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(item.asset || '')) throw fail(400, 'Invalid media reference.');
      if (checkAssets) {
        const asset = db.prepare('SELECT * FROM assets WHERE id=?').get(item.asset);
        if (!asset || !asset.mime.startsWith(item.type + '/')) throw fail(400, 'Referenced media is missing or has the wrong type.');
      }
      result.asset = item.asset;
    }
    return extendItem(item, result, number);
  });
  };
  const items = validateItems(input.items);
  return extendBoard(input, { title: String(input.title || 'Untitled board').trim().slice(0, 120) || 'Untitled board', items, camera: { x: number(input.camera?.x, -1e8, 1e8, 0), y: number(input.camera?.y, -1e8, 1e8, 0), z: number(input.camera?.z, .08, 4, 1) } }, validateItems);
}
function getBoard(id) {
  const row = db.prepare('SELECT * FROM boards WHERE id=?').get(id);
  if (!row) throw fail(404, 'Board not found.');
  return { ...JSON.parse(row.content), id: row.id, revision: row.revision, updated: row.updated };
}
function createBoard(input) {
  const board = validateBoard(input), id = randomUUID(), updated = now();
  db.prepare('INSERT INTO boards VALUES(?,?,?,?,?)').run(id, board.title, JSON.stringify(board), 1, updated);
  return { ...board, id, revision: 1, updated };
}
function saveBoard(id, input) {
  const board = validateBoard(input), old = getBoard(id);
  if (input.revision !== old.revision) throw fail(409, 'This board changed in another window. Your draft is kept in this browser. Reload the saved board or export your draft before continuing.');
  const updated = now();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(id, old.revision, JSON.stringify(old), updated);
    db.prepare('UPDATE boards SET title=?,content=?,revision=revision+1,updated=? WHERE id=?').run(board.title, JSON.stringify(board), updated, id);
    db.prepare('DELETE FROM history WHERE board_id=? AND revision < ?').run(id, old.revision - 49);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ...board, id, revision: old.revision + 1, updated };
}
function security(req, res, next) {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https: http:; media-src 'self' blob: https: http:; frame-src https://player.vimeo.com https://www.youtube-nocookie.com https://www.instagram.com https://platform.twitter.com https://assets.pinterest.com; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
  next();
}
const owner = express(), viewer = express();
for (const app of [owner, viewer]) { app.disable('x-powered-by'); app.use(security); }
// Voice typing needs the microphone in the owner's own window. Shared viewers never get it.
owner.use((req, res, next) => { res.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()'); next(); });
owner.use((req, res, next) => {
  if (![ `127.0.0.1:${PORT}`, `localhost:${PORT}` ].includes(req.headers.host)) return res.status(403).json({ error: 'Local access only.' });
  if (!req.path.startsWith('/clip/') && req.headers.origin && ![`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`].includes(req.headers.origin)) return res.status(403).json({ error: 'Cross-site access is not allowed.' });
  if (req.path.startsWith('/api/') && !['GET', 'HEAD'].includes(req.method) && req.headers['x-openboard-key'] !== secret) return res.status(403).json({ error: 'Open the local app to make changes.' });
  next();
});
owner.use(express.json({ limit: '12mb' }));
viewer.use(express.json({ limit: '8kb' }));
owner.get('/api/health', (req, res) => res.json({ app: 'openboard-local', version: '1.15.1', integrations: ['burrow-v1', 'burrow-library-v1'] }));
owner.get('/api/bootstrap', async (req, res) => res.json({ key: secret, dataPath: DATA, ngrokToken: await tokenStatus(), viewerPort: VIEW_PORT }));
owner.get('/api/ngrok-token', async (req, res) => res.json(await tokenStatus()));
owner.post('/api/ngrok-token', async (req, res) => {
  if (shareBusy) throw fail(409, 'Wait for the sharing operation to finish, then try again.');
  shareBusy = true;
  try { await tokenStore.save(req.body.token); res.json(await tokenStatus()); }
  finally { shareBusy = false; }
});
owner.delete('/api/ngrok-token', async (req, res) => {
  if (shareBusy) throw fail(409, 'Wait for the sharing operation to finish, then try again.');
  shareBusy = true;
  try {
    for (const share of [...shares.values()]) if (share.remote) await stopShare(share.id);
    await tokenStore.forget(); res.json(await tokenStatus());
  } finally { shareBusy = false; }
});
installClipper(owner,{db,createBoard,getBoard,saveBoard,randomUUID});
installBurrowBridge(owner,{db,getBoard,saveBoard,linkAsset,storeAsset,incoming:TEMP,previewLink,ownerKey:secret});
const librarySearch=createLibrarySearch(db);
owner.get('/api/search',(req,res)=>{
 const query=typeof req.query.q==='string'?req.query.q:'',boardId=typeof req.query.board==='string'?req.query.board:undefined;
 const kind=['board','card','section'].includes(req.query.kind)?req.query.kind:'all';
 res.json(librarySearch(query,{boardId,kind,limit:req.query.limit}));
});
owner.get('/api/boards/:id/export',(req,res)=>sendTextExport(req,res,getBoard(req.params.id)));
owner.post('/api/boards/:id/export',(req,res)=>{const source=getBoard(req.params.id);let scoped;try{scoped=scopedExportBoard(source,req.body);if(scoped.scope.contactSheet)throw Error('Choose PNG or PDF for a contact sheet.');}catch(e){throw fail(400,e.message);}sendTextExport(req,res,scoped.board);});
owner.get('/export/:id',(req,res)=>{getBoard(req.params.id);res.sendFile(path.join(ROOT,'public','export.html'));});
owner.get('/api/boards', (req, res) => res.json(db.prepare('SELECT id,title,revision,updated,content FROM boards ORDER BY updated DESC').all().map(({content,...row})=>{const b=JSON.parse(content);return {...row,parentId:b.parentId,itemCount:b.items.length};})));
let previewBusy=0;
owner.post('/api/link-preview',async(req,res)=>{
  let url;try{url=normalizeLinkURL(req.body.url);}catch(error){throw fail(400,error.message);}
  const cached=db.prepare('SELECT * FROM link_previews WHERE url=?').get(url);
  if(cached&&!req.body.refresh&&Date.now()-cached.updated<24*3600000)return res.json(JSON.parse(cached.content));
  if(previewBusy>=6)throw fail(429,'Several previews are loading. Try refreshing this preview shortly.');
  previewBusy++;
  try{const preview=await previewLink(url);db.prepare('INSERT OR REPLACE INTO link_previews VALUES(?,?,?)').run(url,JSON.stringify(preview),Date.now());res.json(preview);}
  finally{previewBusy--;}
});
owner.post('/api/boards', (req, res) => res.status(201).json(createBoard(req.body)));
installProductionTransfer(owner,{db,getBoard,validateBoard});
owner.post('/api/clipboard/validate',(req,res)=>{const b=validateBoard({title:'Clipboard',items:req.body.items,connections:req.body.connections||[],trash:[]});for(const i of b.items)if(i.type==='board')getBoard(i.boardId);res.json({items:b.items,connections:b.connections});});
owner.get('/api/board-trash',(_req,res)=>res.json(db.prepare('SELECT id,title,deleted FROM board_trash ORDER BY deleted DESC').all()));
owner.post('/api/board-trash/:id/restore',(req,res)=>{
 const archived=db.prepare('SELECT * FROM board_trash WHERE id=?').get(req.params.id);if(!archived)throw fail(404,'This board is no longer in trash.');
 const {row,history,affected}=JSON.parse(archived.payload),updated=now();let restoredLinks=0,skippedLinks=0;
 db.exec('BEGIN IMMEDIATE');try{
  db.prepare('INSERT INTO boards VALUES(?,?,?,?,?)').run(row.id,row.title,row.content,row.revision+1,updated);
  for(const h of history)db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(h.board_id,h.revision,h.content,h.saved);
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(row.id,row.revision,JSON.stringify({...JSON.parse(row.content),id:row.id,revision:row.revision,updated:row.updated}),updated);
  for(const previous of affected){const current=db.prepare('SELECT * FROM boards WHERE id=?').get(previous.id);if(!current||current.revision!==previous.revision+1){skippedLinks++;continue;}
   db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(current.id,current.revision,JSON.stringify({...JSON.parse(current.content),id:current.id,revision:current.revision,updated:current.updated}),updated);
   db.prepare('UPDATE boards SET title=?,content=?,revision=revision+1,updated=? WHERE id=?').run(previous.title,previous.content,updated,previous.id);restoredLinks++;
  }
  db.prepare('DELETE FROM board_trash WHERE id=?').run(row.id);db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}res.json({board:getBoard(row.id),restoredLinks,skippedLinks});
});
owner.get('/api/boards/:id', (req, res) => res.json(getBoard(req.params.id)));
owner.put('/api/boards/:id', (req, res) => res.json(saveBoard(req.params.id, req.body)));
owner.delete('/api/boards/:id',async(req,res)=>{
 if(shareBusy)throw fail(409,'Wait for the sharing operation to finish before deleting a board.');
 const old=getBoard(req.params.id);if(req.body.revision!==old.revision)throw fail(409,'This board changed in another window. Reopen it before deleting.');
 shareBusy=true;
 try{
  const affected=[];const previousRows=[];const updated=now();db.exec('BEGIN IMMEDIATE');
  try{
   for(const row of db.prepare('SELECT * FROM boards WHERE id<>?').all(old.id)){
    const board=JSON.parse(row.content),removed=new Set([...board.items,...(board.trash||[])].filter(i=>i.type==='board'&&i.boardId===old.id).map(i=>i.id));
    if(!removed.size&&board.parentId!==old.id)continue;
    previousRows.push(row);
    board.items=board.items.filter(i=>!removed.has(i.id));board.trash=(board.trash||[]).filter(i=>!removed.has(i.id));
    board.connections=(board.connections||[]).filter(l=>!removed.has(l.from)&&!removed.has(l.to));if(board.parentId===old.id)delete board.parentId;
    db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(row.id,row.revision,JSON.stringify({...JSON.parse(row.content),id:row.id,revision:row.revision,updated:row.updated}),updated);
    db.prepare('UPDATE boards SET content=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(board),updated,row.id);
    db.prepare('DELETE FROM history WHERE board_id=? AND revision < ?').run(row.id,row.revision-49);affected.push(row.id);
   }
   const row=db.prepare('SELECT * FROM boards WHERE id=?').get(old.id),history=db.prepare('SELECT * FROM history WHERE board_id=?').all(old.id);
   db.prepare('INSERT INTO board_trash VALUES(?,?,?,?)').run(old.id,old.title,updated,JSON.stringify({row,history,affected:previousRows}));
   db.prepare('DELETE FROM history WHERE board_id=?').run(old.id);db.prepare('DELETE FROM boards WHERE id=?').run(old.id);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  for(const share of [...shares.values()])if(share.boards.has(old.id))await stopShare(share.id).catch(()=>{});
  res.json({deleted:true,affectedBoards:affected});
 }finally{shareBusy=false;}
});
owner.get('/api/boards/:id/history', (req, res) => {
  getBoard(req.params.id);
  res.json(db.prepare("SELECT revision,saved,json_extract(content,'$.title') AS title,json_array_length(content,'$.items') AS itemCount,json_array_length(content,'$.sections') AS sectionCount FROM history WHERE board_id=? ORDER BY revision DESC").all(req.params.id));
});
owner.get('/api/boards/:id/history/:revision', (req, res) => {
  getBoard(req.params.id);
  const row = db.prepare('SELECT content FROM history WHERE board_id=? AND revision=?').get(req.params.id, Number(req.params.revision));
  if (!row) throw fail(404, 'Saved version not found.'); res.json(JSON.parse(row.content));
});
owner.post('/api/boards/:id/history/:revision/restore',(req,res)=>{
  const current=getBoard(req.params.id),revision=Number(req.params.revision),{mode,expectedRevision}=req.body||{};
  if(!Number.isSafeInteger(revision)||revision<1||!['replace','copy'].includes(mode)||!Number.isSafeInteger(expectedRevision))throw fail(400,'Choose a saved version and a restore method.');
  if(current.revision!==expectedRevision)throw fail(409,'This board changed since you opened version history. Reload its versions before restoring.');
  const row=db.prepare('SELECT content FROM history WHERE board_id=? AND revision=?').get(current.id,revision);
  if(!row)throw fail(404,'That saved version is no longer in the recent history.');
  const snapshot=JSON.parse(row.content),seen=new Set();
  const inspect=(id,forbidden)=>{
    if(id===forbidden)throw fail(409,'This version would create a circular nested-board link. Restore it as a separate board instead.');
    if(seen.has(id))return;seen.add(id);
    let linked;try{linked=getBoard(id);}catch(e){if(e.status===404)throw fail(409,'This version links to a board that is no longer in your library. Restore the linked board from Board trash first.');throw e;}
    for(const item of linked.items)if(item.type==='board')inspect(item.boardId,forbidden);
  };
  for(const item of snapshot.items)if(item.type==='board')inspect(item.boardId,mode==='replace'?current.id:null);
  // Restore content, not outdated tree membership; preserve the board's current library location.
  const input={...snapshot,parentId:current.parentId,revision:current.revision};
  if(mode==='copy'){input.title=String(snapshot.title||current.title).slice(0,97)+' (version '+revision+')';return res.status(201).json(createBoard(input));}
  // saveBoard inserts the current content into history before publishing the new revision.
  res.json(saveBoard(current.id,input));
});

const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' };
async function receiveFile(req, maxSize = 4 * 1024 ** 3) {
  return await new Promise((resolve, reject) => {
    let job, received = false, over = false;
    let bb; try { bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: maxSize, fields: 0 } }); } catch { return reject(fail(400, 'Choose a file to upload.')); }
    const temp = path.join(TEMP, randomUUID());
    req.on('aborted', () => { bb.destroy(); reject(fail(400, 'Upload interrupted.')); });
    bb.on('file', (field, stream, info) => {
      received = true; stream.on('limit', () => { over = true; });
      job = pipeline(stream, fs.createWriteStream(temp, { flags: 'wx' })).then(async () => {
        if (over) throw fail(413, 'The file exceeds the 4 GB import limit.');
        return { temp, name: path.basename(info.filename.replaceAll('\\', '/')) };
      });
      job.catch(() => {});
    });
    bb.on('error', reject);
    bb.on('close', async () => { try { if (!received) throw fail(400, 'Choose a file to upload.'); resolve(await job); } catch (e) { await fsp.rm(temp, { force: true }); reject(e); } });
    req.pipe(bb);
  });
}
async function hashFile(file) { const hash = createHash('sha256'); for await (const chunk of fs.createReadStream(file)) hash.update(chunk); return hash.digest('hex'); }
function detectMedia(bytes, ext) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg';
  if (bytes.toString('ascii', 0, 3) === 'GIF') return 'gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.toString('ascii', 4, 8) === 'ftyp' && ['avif', 'mp4', 'm4v', 'mov'].includes(ext)) return ext;
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])) && ext === 'webm') return ext;
  if (bytes.toString('ascii', 4, 8) === 'ftyp' && ext === 'm4a') return ext;
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (bytes.toString('ascii', 0, 4) === 'OggS' && ['ogg', 'opus'].includes(ext)) return ext;
  if (bytes.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  if (ext === 'mp3' && (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0))) return ext;
  if (ext === 'aac' && bytes[0] === 255 && (bytes[1] & 0xf6) === 0xf0) return ext;
  throw fail(400, 'Use PNG, JPEG, GIF, WebP or AVIF images, MP4, MOV or WebM video, or MP3, WAV, M4A, AAC, OGG or FLAC audio.');
}
async function storeAsset(temp, name) {
  const handle = await fsp.open(temp, 'r'); let bytes = Buffer.alloc(32); await handle.read(bytes, 0, 32, 0); await handle.close();
  const ext = detectMedia(bytes, path.extname(name).slice(1).toLowerCase());
  const id = `${await hashFile(temp)}.${ext}`, size = (await fsp.stat(temp)).size;
  const target = path.join(ASSETS, id);
  if (!fs.existsSync(target)) { await fsp.rename(temp, target); const fd = await fsp.open(target, 'r+'); await fd.sync(); await fd.close(); }
  else await fsp.rm(temp, { force: true });
  db.prepare('INSERT OR IGNORE INTO assets(id,name,mime,size) VALUES(?,?,?,?)').run(id, name.slice(0, 300), types[ext], size);
  return { id, name, mime: types[ext], size, storage:'copy' };
}
async function linkAsset(input) {
  if(typeof input!=='string'||!path.isAbsolute(input)||input.includes('\0'))throw fail(400,'Choose an original file on this computer.');
  let source,stat;try{source=await fsp.realpath(input);stat=await fsp.stat(source);}catch{throw fail(404,'The original file could not be found. Choose its current location.');}
  if(!stat.isFile()||stat.size>4*1024**3)throw fail(400,'Choose an image, video or audio file up to 4 GB.');
  const handle=await fsp.open(source,'r'),bytes=Buffer.alloc(32);try{await handle.read(bytes,0,32,0);}finally{await handle.close();}
  const name=path.basename(source),ext=detectMedia(bytes,path.extname(name).slice(1).toLowerCase());
  // A separate identity prevents relinking from changing old managed copies.
  const id=createHash('sha256').update('linked:'+source+':'+stat.size+':'+stat.mtimeMs).digest('hex')+'.'+ext;
  db.prepare('INSERT OR IGNORE INTO assets(id,name,mime,size,storage,source_path,source_mtime) VALUES(?,?,?,?,?,?,?)').run(id,name.slice(0,300),types[ext],stat.size,'linked',source,stat.mtimeMs);
  return {id,name,mime:types[ext],size:stat.size,storage:'linked'};
}
async function assetFile(asset) {
  if(asset.storage!=='linked')return path.join(ASSETS,asset.id);
  let stat,real;try{real=await fsp.realpath(asset.source_path);stat=await fsp.stat(real);}catch{throw fail(404,'Original file missing. Use Relink file to choose its new location.');}
  if(real!==asset.source_path||!stat.isFile()||stat.size!==asset.size||stat.mtimeMs!==asset.source_mtime)throw fail(409,'Original file changed. Use Relink file to update this card.');
  return real;
}
owner.post('/api/media/link',async(req,res)=>{
  if(!Array.isArray(req.body.paths)||!req.body.paths.length||req.body.paths.length>100)throw fail(400,'Choose between 1 and 100 original files.');
  const result=[];for(const file of req.body.paths)result.push(await linkAsset(file));res.status(201).json(result);
});
owner.get('/api/media/:id/info',async(req,res)=>{
  const asset=db.prepare('SELECT * FROM assets WHERE id=?').get(req.params.id);if(!asset)throw fail(404,'Media not found.');
  let problem='';try{await fsp.access(await assetFile(asset));}catch(error){problem=error.status?error.message:'Stored media is missing.';}
  res.json({storage:asset.storage,name:asset.name,available:!problem,problem,sourcePath:asset.storage==='linked'?asset.source_path:undefined});
});
owner.post('/api/media', async (req, res) => {
  const file = await receiveFile(req);
  try { res.status(201).json(await storeAsset(file.temp, file.name)); } finally { await fsp.rm(file.temp, { force: true }); }
});
const speech = createSpeech({ root: ROOT, dataPath: DATA });
owner.get('/api/speech', (req, res) => res.json({ available: speech.available() }));
owner.post('/api/speech/start', async (req, res) => { await speech.start(); res.json({ ready: true }); });
// Raw 16 kHz mono sound in, words out. The sound stays in memory and is never written to disk.
owner.post('/api/speech', express.raw({ type: 'application/octet-stream', limit: '32mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length % 2) throw fail(400, 'That recording could not be read.');
  res.json(await speech.transcribe(req.body, req.query.done === '1'));
});
async function sendAsset(req, res, id, share) {
  const asset = db.prepare('SELECT * FROM assets WHERE id=?').get(id);
  if (!asset) throw fail(404, 'Media not found.');
  const file=await assetFile(asset);
  if(share&&!shares.has(share.id))throw fail(410,'This shared space is closed.');
  res.type(asset.mime); res.set('Content-Disposition', 'inline');
  if (share) { share.streams.add(res); res.on('close', () => share.streams.delete(res)); }
  res.sendFile(path.basename(file), { root:path.dirname(file), cacheControl: false, lastModified: false, dotfiles: 'allow' }, error => { if (error && !res.headersSent) res.status(error.statusCode || 404).end(); });
}
owner.get('/media/:id', (req, res) => sendAsset(req, res, req.params.id));
function collectBoards(id, includeTrash=false) {
  const result=[],seen=new Set(),pending=[id];
  while(pending.length){const next=pending.shift();if(seen.has(next))continue;seen.add(next);if(seen.size>100)throw fail(400,'A share or backup supports up to 100 connected boards. Choose a smaller branch.');
    const board=getBoard(next);result.push(includeTrash?board:publicBoard(board));
    for(const item of includeTrash?allItems(board):board.items)if(item.type==='board')pending.push(item.boardId);
  }return result;
}
owner.get('/api/boards/:id/backup', async (req, res) => {
  const boards=collectBoards(req.params.id,true),board=boards[0],items=boards.flatMap(allItems),ids=[...new Set(items.filter(i=>i.asset).map(i=>i.asset))];
  const media=[],files=[];
  for(const id of ids){
    const asset=db.prepare('SELECT * FROM assets WHERE id=?').get(id),file=await assetFile(asset);
    const exportedId=asset.storage==='linked'?`${await hashFile(file)}${path.extname(id)}`:id;
    for(const item of items)if(item.asset===id)item.asset=exportedId;
    if(!media.some(item=>item.id===exportedId)){media.push({id:exportedId,name:asset.name,mime:asset.mime,size:asset.size});files.push({id:exportedId,file});}
  }
  res.set('Content-Disposition', `attachment; filename="${board.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}.openboard.zip"`); res.type('application/zip');
  const archive = new yazl.ZipFile();
  archive.on('error', error => res.destroy(error)); res.on('close', () => archive.outputStream.destroy()); archive.outputStream.pipe(res);
  archive.addBuffer(Buffer.from(JSON.stringify({ format: 'openboard', version: 2, board, boards, media }, null, 2)), 'board.json');
  for (const asset of files) archive.addFile(asset.file, `media/${asset.id}`, { compress: false });
  archive.end();
});
async function extractBackup(file, target) {
  const zip = await new Promise((resolve, reject) => yauzl.open(file, { lazyEntries: true, validateEntrySizes: true }, (e, z) => e ? reject(e) : resolve(z)));
  let total = 0, count = 0; const names = new Set();
  await new Promise((resolve, reject) => {
    const error = e => { zip.close(); reject(e); }; zip.on('error', error); zip.on('end', resolve);
    zip.on('entry', async entry => {
      try {
        if (++count > 10001 || names.has(entry.fileName) || !(entry.fileName === 'board.json' || /^media\/[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(entry.fileName))) throw fail(400, 'This is not a valid Openboard backup.');
        names.add(entry.fileName); total += entry.uncompressedSize;
        if (total > 10 * 1024 ** 3 || (entry.fileName === 'board.json' && entry.uncompressedSize > 25 * 1024 ** 2)) throw fail(413, 'Backup contents exceed the restore limit.');
        const stream = await new Promise((r, j) => zip.openReadStream(entry, (e, s) => e ? j(e) : r(s)));
        let actual = 0;
        await pipeline(stream, new Transform({ transform(chunk, _, cb) { actual += chunk.length; cb(actual > entry.uncompressedSize ? fail(400, 'Invalid backup size.') : null, chunk); } }), fs.createWriteStream(path.join(target, entry.fileName), { flags: 'wx' }));
        zip.readEntry();
      } catch (e) { error(e); }
    }); zip.readEntry();
  });
}
owner.post('/api/restore', async (req, res) => {
  const file = await receiveFile(req), stage = path.join(TEMP, randomUUID());
  await fsp.mkdir(path.join(stage, 'media'), { recursive: true });
  try {
    await extractBackup(file.temp, stage);
    const manifest = JSON.parse(await fsp.readFile(path.join(stage, 'board.json'), 'utf8'));
    if (manifest.format !== 'openboard' || ![1,2].includes(manifest.version) || !Array.isArray(manifest.media)) throw fail(400, 'Unsupported backup format.');
    const inputs=manifest.version===2?manifest.boards:[manifest.board];
    if(!Array.isArray(inputs)||!inputs.length||inputs.length>100||new Set(inputs.map(b=>b.id)).size!==inputs.length)throw fail(400,'Invalid nested board backup.');
    const boards=inputs.map(b=>({...validateBoard(b,false),id:b.id})),required=[...new Set(boards.flatMap(allItems).filter(i=>i.asset).map(i=>i.asset))];
    const mapping=new Map(boards.map(b=>[b.id,randomUUID()]));
    for(const board of boards){for(const item of allItems(board))if(item.type==='board'){if(!mapping.has(item.boardId))throw fail(400,'A nested board is missing from this backup.');item.boardId=mapping.get(item.boardId);}if(mapping.has(board.parentId))board.parentId=mapping.get(board.parentId);else delete board.parentId;}
    for (const id of required) {
      const meta = manifest.media.find(m => m.id === id), input = path.join(stage, 'media', id);
      if (!meta || !fs.existsSync(input) || await hashFile(input) !== id.split('.')[0]) throw fail(400, 'A media file is missing or damaged. The original board was not changed.');
    }
    for (const id of required) { const meta = manifest.media.find(m => m.id === id); const stored = await storeAsset(path.join(stage, 'media', id), id); if (stored.id !== id) throw fail(400, 'Media type mismatch.'); db.prepare('UPDATE assets SET name=? WHERE id=?').run(String(meta.name || id).slice(0,300), id); }
    boards[0].title=`${boards[0].title} (restored)`.slice(0,120);
    const updated=now();db.exec('BEGIN IMMEDIATE');try{for(const b of boards){const id=mapping.get(b.id);delete b.id;db.prepare('INSERT INTO boards VALUES(?,?,?,?,?)').run(id,b.title,JSON.stringify(validateBoard(b)),1,updated);}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
    res.status(201).json(getBoard([...mapping.values()][0]));
  } finally { await fsp.rm(stage, { recursive: true, force: true }); await fsp.rm(file.temp, { force: true }); }
});
function describeSnapshot(boards){return boards.map(b=>({id:b.id,title:b.title,revision:b.revision,cardCount:b.items.length,mediaCount:b.items.filter(i=>['image','video','audio'].includes(i.type)).length}));}
function publicShare(share) { return { id: share.id, boardId: share.board.id, title: share.board.title, remote: share.remote, url: `${share.remote ? tunnelURL : `http://127.0.0.1:${VIEW_PORT}`}/s/${share.id}`, expires: share.expires, capturedAt:share.capturedAt, snapshots:describeSnapshot([...share.boards.values()]) }; }
owner.get('/api/boards/:id/share-preview',(req,res)=>res.json({snapshots:describeSnapshot(collectBoards(req.params.id))}));
async function stopShare(id) {
  const share = shares.get(id); if (!share) return;
  shares.delete(id); for (const res of share.streams) res.destroy();
  for (const [key, session] of sessions) if (session.share === id) sessions.delete(key);
  if (tunnel && ![...shares.values()].some(s => s.remote)) { const old = tunnel; tunnel = null; tunnelURL = null; await old.close(); }
}
owner.get('/api/shares', (req, res) => res.json([...shares.values()].map(publicShare)));
owner.post('/api/shares', async (req, res) => {
  if (shareBusy) throw fail(409, 'Sharing is already starting. Please wait.');
  if (typeof req.body.password !== 'string' || req.body.password.length < 10 || req.body.password.length > 128) throw fail(400, 'Use a share password between 10 and 128 characters.');
  const boards = collectBoards(req.body.boardId), board=boards[0],capturedAt=Date.now();
  if (shares.size >= 20) throw fail(400, 'Stop an existing share before starting another.');
  shareBusy = true;
  try {
    if (req.body.remote && !tunnel) {
      if (req.body.acceptService !== true) throw fail(400, 'Read and accept the connection service requirements first.');
      const authtoken = await resolveToken(req.body.token, tokenStore);
      if (!authtoken) throw fail(400, 'An ngrok account token is required for internet sharing. Local preview works without it.');
      try { const ngrok = await import('@ngrok/ngrok'); tunnel = await ngrok.forward({ addr: `127.0.0.1:${VIEW_PORT}`, authtoken }); tunnelURL = tunnel.url(); }
      catch { throw fail(502, 'The ngrok connection could not start. Check your account token, plan limits, and internet connection. No board was published.'); }
    }
    const salt = randomBytes(16), id = randomBytes(24).toString('hex');
    const share = { id, board, capturedAt, boards: new Map(boards.map(b=>[b.id,b])), remote: !!req.body.remote, salt, password: scryptSync(req.body.password, salt, 32), expires: Date.now() + 24 * 3600000, failures: 0, retryAt: 0, streams: new Set(), assets: new Set(boards.flatMap(b=>b.items).filter(i => i.asset).map(i => i.asset)) };
    shares.set(id, share); res.status(201).json(publicShare(share));
  } finally { shareBusy = false; }
});
owner.delete('/api/shares/:id', async (req, res) => { await stopShare(req.params.id); res.json({ stopped: true }); });
function shareGuard(req, res, next) {
  const share = shares.get(req.params.id);
  if (!share || share.expires < Date.now()) return res.status(410).json({ error: 'Sharing has stopped or this link has expired.' });
  // A local preview must never become accessible through an unrelated internet share.
  if (!share.remote && ![`127.0.0.1:${VIEW_PORT}`, `localhost:${VIEW_PORT}`].includes(req.headers.host)) return res.status(404).json({ error: 'Board not found.' });
  req.share = share; next();
}
function sessionGuard(req, res, next) {
  const cookie = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('openboard_view='))?.slice(15);
  const session = sessions.get(cookie);
  if (!session || session.share !== req.share.id || session.expires < Date.now()) return res.status(401).json({ error: 'Enter the board password to continue.' });
  next();
}
viewer.post('/s/:id/unlock', shareGuard, (req, res) => {
  const share = req.share;
  if (share.retryAt > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in one minute.' });
  const password = String(req.body.password || '').slice(0, 128), valid = timingSafeEqual(scryptSync(password, share.salt, 32), share.password);
  if (!valid) { share.failures++; if (share.failures >= 10) { share.retryAt = Date.now() + 60000; share.failures = 0; } return res.status(401).json({ error: 'That password did not match.' }); }
  if (sessions.size >= 1000) return res.status(429).json({ error: 'Viewer capacity reached.' });
  const token = randomBytes(32).toString('hex'); sessions.set(token, { share: share.id, expires: share.expires });
  const local = [`127.0.0.1:${VIEW_PORT}`, `localhost:${VIEW_PORT}`].includes(req.headers.host);
  res.set('Set-Cookie', `openboard_view=${token}; Path=/s/${share.id}; HttpOnly; SameSite=Strict; Max-Age=86400${local ? '' : '; Secure'}`); res.json({ unlocked: true });
});
viewer.get('/s/:id/board', shareGuard, sessionGuard, (req, res) => res.json(req.share.board));
viewer.get('/s/:id/boards/:boardId',shareGuard,sessionGuard,(req,res)=>{const board=req.share.boards.get(req.params.boardId);if(!board)throw fail(404,'This board is not part of the shared snapshot.');res.json(board);});
viewer.get('/s/:id/media/:asset', shareGuard, sessionGuard, (req, res) => { if (!req.share.assets.has(req.params.asset)) throw fail(404, 'Media not found.'); return sendAsset(req, res, req.params.asset, req.share); });
viewer.get('/s/:id', (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
viewer.use('/static', express.static(path.join(ROOT, 'public'), { index: false, dotfiles: 'deny', etag: false }));
owner.use('/static', express.static(path.join(ROOT, 'public'), { index: false, dotfiles: 'deny', etag: false }));
owner.get('/', (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
owner.post('/api/shutdown', (req, res) => { res.json({ stopped: true }); setTimeout(shutdown, 100); });
for (const app of [owner, viewer]) {
  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((error, req, res, next) => { if (res.headersSent) return res.end(); res.status(error.status || 500).json({ ...(error.state && { state: error.state }), error: error.status ? error.message : 'The operation could not finish. Your saved boards are unchanged. Check disk space and try again.' }); if (!error.status) console.error(error.code || error.name, error.message); });
}
async function listen(app, port) { return new Promise((resolve, reject) => { const server = app.listen(port, '127.0.0.1', () => resolve(server)); server.on('error', reject); }); }
async function shutdown() {
  if (stopping) return; stopping = true;
  speech.stop();
  // Revoke access first; tunnel shutdown can be delayed by a network outage.
  const closingTunnel=tunnel;tunnel=null;tunnelURL=null;
  for (const id of [...shares.keys()]) await stopShare(id);
  ownerServer?.closeAllConnections(); viewerServer?.closeAllConnections(); ownerServer?.close(); viewerServer?.close();
  // Quitting must still work when the library's drive is disconnected.
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } catch {}
  if(closingTunnel){try{await Promise.race([Promise.resolve().then(()=>closingTunnel.close()),new Promise(r=>setTimeout(r,3000))]);}catch{}}
  process.exit(0);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
setInterval(() => { for (const [id, share] of shares) if (share.expires < Date.now()) stopShare(id).catch(() => {}); }, 30000).unref();
try { viewerServer = await listen(viewer, VIEW_PORT); ownerServer = await listen(owner, PORT); console.log(`Openboard ready: http://127.0.0.1:${PORT} | data: ${DATA}`); }
catch (error) { console.error('Openboard could not start:', error.message); viewerServer?.close(); db.close(); process.exit(1); }
