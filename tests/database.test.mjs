import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openDatabase} from '../database.mjs';

const pragmas='PRAGMA journal_mode=WAL; PRAGMA busy_timeout=50;';
/** Opens a library whose open connection can be made unusable, as when its drive drops out. */
function library(t,errcode=10){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'openboard-db-')),file=path.join(folder,'boards.sqlite');
  const open=[];
  class Drive extends DatabaseSync{
    constructor(file){super(file);open.push(this);}
    check(){if(this.dead)throw Object.assign(Error('disk I/O error'),{code:'ERR_SQLITE_ERROR',errcode});}
    exec(sql){this.check();return super.exec(sql);}
    prepare(sql){
      this.check();const statement=super.prepare(sql);
      return Object.fromEntries(['get','all','run'].map(name=>[name,(...values)=>{this.check();return statement[name](...values);}]));
    }
  }
  const db=openDatabase(file,pragmas,Drive);
  db.exec('CREATE TABLE notes(id INTEGER PRIMARY KEY,text TEXT)');
  t.after(()=>{db.close();fs.rmSync(folder,{recursive:true,force:true});});
  return {db,file,open,drop:()=>{open.at(-1).dead=true;}};
}
for(const [name,errcode] of [['I/O error',10|(1<<8)],['busy',5],['lock protocol',15]])test(`reads and writes carry on after the drive drops out (${name})`,t=>{
  const {db,open,drop}=library(t,errcode),read=db.prepare('SELECT text FROM notes ORDER BY id');
  db.prepare('INSERT INTO notes(text) VALUES(?)').run('before');
  drop();
  assert.deepEqual(read.all().map(row=>row.text),['before']);
  drop();
  db.prepare('INSERT INTO notes(text) VALUES(?)').run('after');
  assert.deepEqual(read.all().map(row=>row.text),['before','after']);
  assert.equal(open.length,3);
});
test('a transaction starts normally after a drop and is undone by a drop halfway',t=>{
  const {db,drop}=library(t),add=db.prepare('INSERT INTO notes(text) VALUES(?)'),count=db.prepare('SELECT count(*) AS n FROM notes');
  drop();
  db.exec('BEGIN IMMEDIATE');add.run('kept');db.exec('COMMIT');
  db.exec('BEGIN IMMEDIATE');add.run('lost');drop();
  assert.throws(()=>add.run('lost too'),/disk I\/O error/);
  db.exec('ROLLBACK');
  assert.equal(count.get().n,1);
  db.exec('BEGIN IMMEDIATE');add.run('second');db.exec('COMMIT');
  assert.equal(count.get().n,2);
});
test('a missing library is reported and never replaced by an empty one',t=>{
  const {db,file,open,drop}=library(t),count=db.prepare('SELECT count(*) AS n FROM notes');
  db.prepare('INSERT INTO notes(text) VALUES(?)').run('safe');
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  open.at(-1).close();const away=file+'.away';fs.renameSync(file,away);drop();
  assert.throws(()=>count.get(),{status:503});
  assert.throws(()=>count.get(),{status:503});
  assert.equal(fs.existsSync(file),false);
  fs.renameSync(away,file);
  assert.equal(count.get().n,1);
});
test('ordinary errors are passed on without reopening the library',t=>{
  const {db,open}=library(t);
  db.prepare('INSERT INTO notes VALUES(?,?)').run(1,'one');
  assert.throws(()=>db.prepare('INSERT INTO notes VALUES(?,?)').run(1,'again'),/UNIQUE/);
  assert.throws(()=>db.prepare('SELECT missing FROM notes').all(),/no such column/);
  assert.equal(open.length,1);
});
