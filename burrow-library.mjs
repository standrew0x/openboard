import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = (status, message, state) => Object.assign(Error(message), { status, state });
export const REFERENCE_KEY = /^([a-f\d]{64})-([1-9]\d{0,15})$/;
const PAGE = 60;
const UNREACHABLE = 'Openboard can’t reach your Burrow library. Check that its drive is connected, then try again.';

/** A plain local folder or file. Network paths would make this computer sign in to another one. */
const localPath = value => typeof value === 'string' && value.length <= 1000 && !value.includes('\0') && path.isAbsolute(value) && !/^[\\/]{2}/.test(value);

const sizeOf = file => { try { return fs.statSync(file).size; } catch { return -1; } };

/**
 * Runs read-only queries against Burrow's database and closes it straight away.
 *
 * SQLite opens it read-only, so nothing here can change Burrow's library. While
 * Burrow is closed there is no write-ahead log, and an ordinary read-only
 * connection would leave two helper files behind in Burrow's folder. The
 * database is then opened as immutable instead, and read again if Burrow
 * started writing in the meantime.
 */
export function readDatabase(root, work) {
  const file = path.join(root, 'burrow.db'), log = file + '-wal';
  if (sizeOf(file) < 0) throw fail(503, UNREACHABLE, 'missing');
  for (let attempt = 0; ; attempt++) {
    const quiet = attempt < 2 && sizeOf(log) <= 0, before = quiet && fs.statSync(file).mtimeMs;
    let db, result, problem;
    try {
      const target = pathToFileURL(file);
      if (quiet) target.searchParams.set('immutable', '1');
      db = new DatabaseSync(target, { readOnly: true, timeout: 2000 });
      result = work(db);
    } catch (error) { problem = error; } finally { try { db?.close(); } catch {} }
    let changed = true;
    try { changed = quiet && (sizeOf(log) > 0 || fs.statSync(file).mtimeMs !== before); } catch {}
    if (changed && attempt < 2) continue;
    if (!problem) return result;
    if (problem.status) throw problem;
    // 1 is a missing table or column, 26 is not a database.
    if (problem.code === 'ERR_SQLITE_ERROR' && [1, 26].includes(problem.errcode & 0xff)) throw fail(409, 'This Burrow library was made by a version Openboard doesn’t know. Update both apps, then try again.', 'outdated');
    if (problem.code === 'ERR_SQLITE_ERROR' && [5, 6].includes(problem.errcode & 0xff)) throw fail(503, 'Burrow is busy. Try again in a moment.', 'missing');
    throw fail(503, UNREACHABLE, 'missing');
  }
}

const hostname = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const like = word => `%${word.replace(/[\\%_]/g, '\\$&')}%`;

/** The paired Burrow library, as Burrow itself described it. Openboard only ever reads it. */
export function createBurrowLibrary(db) {
  db.exec('CREATE TABLE IF NOT EXISTS burrow_libraries(connection_id TEXT PRIMARY KEY,root TEXT NOT NULL,identity TEXT NOT NULL,exe TEXT NOT NULL,updated TEXT NOT NULL)');
  function announce(connection, input) {
    const { root, identity, exe = '' } = input || {};
    if (!localPath(root) || !/^[a-f\d]{64}$/.test(identity || '')) throw fail(400, 'Burrow sent an invalid library location.');
    if (exe && (!localPath(exe) || path.basename(exe).toLowerCase() !== 'burrow.exe')) throw fail(400, 'Burrow sent an invalid program location.');
    if (sizeOf(path.join(root, 'burrow.db')) < 0) throw fail(400, 'Openboard can’t reach that Burrow library.');
    db.prepare('INSERT OR REPLACE INTO burrow_libraries VALUES(?,?,?,?,?)').run(connection, path.normalize(root), identity, exe && path.normalize(exe), new Date().toISOString());
  }
  // Disconnecting removes the connection, which ends this access with it.
  const linked = () => db.prepare('SELECT l.root,l.identity,l.exe FROM burrow_libraries l JOIN burrow_connections c ON c.id=l.connection_id ORDER BY l.updated DESC LIMIT 1').get();
  function current() {
    const library = linked();
    if (library) return library;
    if (db.prepare('SELECT 1 FROM burrow_connections LIMIT 1').get()) throw fail(409, 'Open Burrow 0.16 or newer once so it can finish linking to Openboard.', 'waiting');
    throw fail(409, 'Connect Burrow to Openboard first.', 'unpaired');
  }
  function status() {
    try {
      const { root } = current();
      return readDatabase(root, burrow => {
        const { count, last } = burrow.prepare('SELECT count(*) AS count,coalesce(max(id),0) AS last FROM assets').get();
        const boards = burrow.prepare('SELECT b.id,b.name,(SELECT count(*) FROM board_items i WHERE i.board_id=b.id) AS count FROM boards b ORDER BY b.position IS NULL,b.position,b.name COLLATE NOCASE').all();
        return { state: 'ready', count, stamp: `${count}-${last}-${boards.map(b => `${b.id}:${b.count}`).join()}`, boards };
      });
    } catch (error) {
      if (!error.state) throw error;
      return { state: error.state, detail: error.message };
    }
  }
  function references({ query = '', board, offset = 0 }) {
    const { root, identity } = current();
    // Every word has to appear somewhere: name, note, source address or board name.
    const words = String(query).trim().slice(0, 200).split(/\s+/).filter(Boolean).slice(0, 10), values = [], where = [];
    for (const word of words) {
      where.push(`(coalesce(a.original_name,'') LIKE ? ESCAPE '\\' OR coalesce(a.note,'') LIKE ? ESCAPE '\\' OR coalesce(a.source_url,a.remote_url,'') LIKE ? ESCAPE '\\'
        OR EXISTS(SELECT 1 FROM board_items i JOIN boards b ON b.id=i.board_id WHERE i.asset_id=a.id AND b.name LIKE ? ESCAPE '\\'))`);
      values.push(...Array(4).fill(like(word)));
    }
    let from = 'assets a', order = 'a.imported_at DESC,a.id DESC';
    if (board) { from = 'board_items m JOIN assets a ON a.id=m.asset_id'; where.unshift('m.board_id=?'); values.unshift(board); order = 'm.added_at DESC,a.id DESC'; }
    const filter = where.length ? ' WHERE ' + where.join(' AND ') : '';
    return readDatabase(root, burrow => {
      const total = burrow.prepare(`SELECT count(*) AS n FROM ${from}${filter}`).get(...values).n;
      const rows = burrow.prepare(`SELECT a.id,a.hash,a.kind,a.state,a.duration_ms,a.width,a.height,a.original_name,a.note,coalesce(a.source_url,a.remote_url) AS url,a.clip_start_ms,a.clip_end_ms FROM ${from}${filter} ORDER BY ${order} LIMIT ${PAGE} OFFSET ?`).all(...values, offset);
      return {
        total, next: offset + rows.length < total && rows.length ? offset + rows.length : null,
        items: rows.map(row => ({
          id: row.id, key: `${identity}-${row.id}`, name: String(row.original_name || 'Untitled reference').slice(0, 160), note: String(row.note || '').slice(0, 300),
          kind: row.kind === 'video' ? 'video' : 'image', online: row.state === 'linked', source: hostname(row.url), width: row.width, height: row.height,
          duration: row.clip_end_ms > row.clip_start_ms && row.clip_start_ms !== null ? row.clip_end_ms - row.clip_start_ms : row.duration_ms, clip: row.clip_start_ms !== null,
          thumb: /^[a-f\d]{64}$/.test(row.hash) ? row.hash : null,
        })),
      };
    });
  }
  /** Only files inside Burrow's thumbnail folder, found by content hash. */
  async function thumbnail(hash) {
    const { root } = current();
    if (!/^[a-f\d]{64}$/.test(hash)) throw fail(404, 'Thumbnail not found.');
    try {
      const folder = await fsp.realpath(path.join(root, 'thumbs')), file = await fsp.realpath(path.join(folder, hash.slice(0, 2), hash.slice(2, 4), hash + '.webp'));
      if (!file.startsWith(folder + path.sep)) throw Error('outside');
      const info = await fsp.stat(file);
      if (!info.isFile() || info.size > 8 * 1024 ** 2) throw Error('unexpected file');
      const bytes = await fsp.readFile(file);
      if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') throw Error('not a thumbnail');
      return bytes;
    } catch { throw fail(404, 'Thumbnail not found.'); }
  }
  /** The same details Burrow puts together when it sends references itself. */
  function resolve(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw fail(400, 'Choose between 1 and 100 references.');
    const { root, identity } = current();
    return readDatabase(root, burrow => [...new Set(ids)].map(id => {
      const row = burrow.prepare('SELECT id,hash,ext,kind,state,width,height,original_name,note,source_url,remote_url,local_path,clip_start_ms,clip_end_ms FROM assets WHERE id=?').get(id);
      if (!row) throw fail(404, 'This reference is no longer in Burrow.');
      const raw = { key: `${identity}-${id}`, title: row.original_name, note: row.note };
      if (row.state !== 'linked') {
        if (!row.local_path && !(/^[a-f\d]{64}$/.test(row.hash) && /^[a-z\d]{1,8}$/i.test(row.ext))) throw fail(404, 'This reference’s file could not be found.');
        raw.path = row.local_path || path.join(root, 'blobs', row.hash.slice(0, 2), row.hash.slice(2, 4), `${row.hash}.${row.ext}`);
      } else {
        raw.url = row.source_url || row.remote_url;
        if (row.clip_start_ms !== null && row.clip_end_ms !== null) raw.range = { start: row.clip_start_ms, end: row.clip_end_ms };
      }
      return { raw, width: row.width, height: row.height };
    }));
  }
  /** Where to start Burrow, and the one reference it should show. */
  function launch(key) {
    if (key === undefined) {
      const library = linked();
      return { exe: library?.exe && sizeOf(library.exe) >= 0 ? library.exe : null, args: [] };
    }
    const [, identity, id] = REFERENCE_KEY.exec(typeof key === 'string' ? key : '') || [];
    if (!identity) throw fail(400, 'This card has no Burrow reference to show.');
    const library = current();
    if (identity !== library.identity) throw fail(409, 'This card came from a different Burrow library, so it can’t be shown in the one that is connected now.');
    if (!readDatabase(library.root, burrow => burrow.prepare('SELECT 1 FROM assets WHERE id=?').get(Number(id)))) throw fail(404, 'This reference was deleted from Burrow. Your card stays on the board.');
    if (!library.exe || sizeOf(library.exe) < 0) throw fail(404, 'Openboard couldn’t find Burrow on this computer. Open Burrow yourself, then try again.');
    return { exe: library.exe, args: [`--show-reference=${key}`] };
  }
  const forget = connection => db.prepare('DELETE FROM burrow_libraries WHERE connection_id=?').run(connection);
  return { announce, status, references, thumbnail, resolve, launch, forget };
}
