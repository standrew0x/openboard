import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

// Results SQLite can give once its open file has gone bad: busy, read-only, I/O,
// corrupt, cannot open, lock protocol and not a database. On Windows, a lock on
// a dead handle is reported as busy rather than as an I/O error.
const SUSPECT = new Set([5, 8, 10, 11, 14, 15, 26]);
const suspect = error => error?.code === 'ERR_SQLITE_ERROR' && SUSPECT.has(error.errcode & 0xff);

/**
 * A DatabaseSync that survives its drive dropping out. An external drive can
 * disconnect for a moment when the computer wakes. The drive comes back, but
 * every file opened before then stays unusable, so the library is opened again
 * and the statement is retried once.
 */
export function openDatabase(file, pragmas, Database = DatabaseSync) {
  let db = null, generation = 0, transaction = false, lost = false;
  function connect() {
    // Never let SQLite create an empty library in place of a missing one.
    if (generation && !fs.existsSync(file)) throw Object.assign(new Error('Openboard can’t reach your library folder. Check that its drive is connected, then try again.'), { status: 503 });
    const next = new Database(file);
    try { next.exec(pragmas); } catch (error) { next.close(); throw error; }
    db = next; generation++;
  }
  function disconnect() {
    // SQLite shares lock state between connections to one file, so the dead
    // connection has to go before a new one can work.
    try { db?.close(); } catch {}
    db = null; transaction = false; lost = false;
  }
  function attempt(work) {
    if (!db) connect();
    try { return work(); }
    catch (error) {
      if (!suspect(error)) throw error;
      // Half a transaction cannot be replayed. Its caller rolls back and reports it.
      if (transaction) { lost = true; throw error; }
      disconnect(); connect();
      return work();
    }
  }
  connect();
  return {
    exec(sql) {
      const verb = /^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.exec(sql)?.[1].toUpperCase();
      // Closing the lost connection has already undone its transaction.
      if (verb === 'ROLLBACK' && lost) return disconnect();
      attempt(() => db.exec(sql));
      if (verb) transaction = verb === 'BEGIN';
    },
    prepare(sql) {
      let statement, prepared = 0;
      const run = method => (...values) => attempt(() => {
        if (prepared !== generation) { statement = db.prepare(sql); prepared = generation; }
        return statement[method](...values);
      });
      return { get: run('get'), all: run('all'), run: run('run') };
    },
    close() { db?.close(); db = null; },
  };
}
