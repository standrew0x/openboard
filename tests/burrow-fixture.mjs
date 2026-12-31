// A made-up Burrow library with the same tables, columns and folders as the real one.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
export const identity='b1'.repeat(32);
export const hashOf=name=>createHash('sha256').update(name).digest('hex');
/** Returns the open writer connection, as if Burrow were running; close it to act as Burrow closed. */
export async function burrowLibrary(root,{refs,boards=[],thumb}){
 await fs.mkdir(path.join(root,'thumbs'),{recursive:true});
 const db=new DatabaseSync(path.join(root,'burrow.db'));
 db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS assets(id INTEGER PRIMARY KEY,hash TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,duration_ms INTEGER,ext TEXT NOT NULL,mime TEXT NOT NULL,width INTEGER NOT NULL,height INTEGER NOT NULL,bytes INTEGER NOT NULL,original_name TEXT,source_url TEXT,imported_at INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'local',remote_url TEXT,note TEXT,clip_start_ms INTEGER,clip_end_ms INTEGER,local_path TEXT);
  CREATE TABLE IF NOT EXISTS boards(id INTEGER PRIMARY KEY,name TEXT NOT NULL,created_at INTEGER NOT NULL DEFAULT 0,position INTEGER);
  CREATE TABLE IF NOT EXISTS board_items(board_id INTEGER NOT NULL,asset_id INTEGER NOT NULL,added_at INTEGER NOT NULL,PRIMARY KEY(board_id,asset_id));
  PRAGMA user_version=18;`);
 const add=db.prepare('INSERT INTO assets(id,hash,kind,duration_ms,ext,mime,width,height,bytes,original_name,source_url,imported_at,state,remote_url,note,clip_start_ms,clip_end_ms,local_path) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 db.exec('BEGIN');
 for(const r of refs){
  const hash=hashOf('ref'+r.id),kind=r.kind||'image',ext=r.ext||(kind==='video'?'mp4':'png');
  add.run(r.id,hash,kind,r.duration??null,ext,kind+'/'+ext,r.width||320,r.height||180,1,r.name??null,r.source??null,r.at??r.id,r.state||'local',r.remote??null,r.note??null,r.clip?.[0]??null,r.clip?.[1]??null,r.path??null);
  const image=r.thumb||thumb;if(image){const dir=path.join(root,'thumbs',hash.slice(0,2),hash.slice(2,4));await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,hash+'.webp'),image);}
  if(r.blob){const dir=path.join(root,'blobs',hash.slice(0,2),hash.slice(2,4));await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,hash+'.'+ext),r.blob);}
 }
 for(const [i,b] of boards.entries()){db.prepare('INSERT INTO boards(id,name,position) VALUES(?,?,?)').run(b.id,b.name,i);for(const id of b.items)db.prepare('INSERT INTO board_items VALUES(?,?,?)').run(b.id,id,id);}
 db.exec('COMMIT');return db;
}
